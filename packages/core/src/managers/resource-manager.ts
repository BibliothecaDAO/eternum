import { currentResourceWeight, DEEP_PAYOUT_MODELS, projectedDeepResourcePayout } from "../utils/deep";
import { nativeResearchConstants as research } from "../../../../contracts/l3/world-native/schema/balance.gen";
import { BOON_MODELS, readWorkerRates } from "../client/views/boons";
import { SCOPE_INPUT_MODELS } from "../sync/model-manifest";
import { productionOutput } from "../utils/production-output";
import { isModeRuleEnabled } from "../utils/mode-rules";
import {
  type BuildingType,
  FRONTIER_BUILDING_TYPES,
  STABLE_GOODS,
  ID,
  ResourcesIds,
  RESOURCE_PRECISION,
  StructureType,
  type Resource,
  RESOURCE_PRECISION_BIGINT,
  TROOP_TYPES,
  TroopTier,
  getTroopResourceId,
} from "@bibliothecadao/types";
import type { NativeFactStore } from "../client/native-fact-store";
import type { NativeRows } from "../../../../contracts/l3/world-native/schema/client.gen";
import { safeInteger } from "../utils/safe-integer";
import { divideByPrecision, gramToKg } from "../utils/utils";
import { outputResearchOf, researchLevel } from "../utils/realm-research";
import { getBuildingQuantity } from "../utils/buildings";
import { configManager } from "./config-manager";

export const RESOURCE_PRODUCTION_MODELS = [
  ...SCOPE_INPUT_MODELS,
  ...BOON_MODELS,
  ...DEEP_PAYOUT_MODELS,
  "ResourceBalance",
  "ResourceProduction",
  "ResourceWeight",
  "ResourceRule",
  "RealmResearch",
  "StructureBuildings",
  "StructureBuildingsMore",
  "Pet",
  "PetRules",
  "BoardRules",
  "SliceRules",
  "GameRegistry",
  "PlayerStock",
] as const;

type Production = Pick<
  NativeRows["ResourceProduction"],
  "building_count" | "production_rate" | "output_amount_left" | "last_settled_at"
>;
interface ResourceState {
  balance: bigint;
  production: Production;
}

export interface ResourceProductionData {
  productionPerSecond: number;
  isProducing: boolean;
  outputRemaining: number;
  timeRemainingSeconds: number;
}

/**
 * u128::MAX, the value the world writes for a budget that never runs out: a producer's output (FR8's unfunded board
 * buildings) or a store's capacity. It is a sentinel, not an amount, and is never formatted as a number or duration.
 */
const UNLIMITED_U128 = (1n << 128n) - 1n;
/** The contract's is_unlimited: the marker, or one settlements wore below it before they stopped wearing it. */
const isUnlimitedOutput = (outputAmountLeft: bigint) => outputAmountLeft >= UNLIMITED_U128 - (1n << 64n);

const TROOP_STORE_KINDS = TROOP_TYPES.map((troopType) => getTroopResourceId(troopType, TroopTier.T1));

export const storeHolds = (category: number) => (category === research.DONKEY_STABLE ? STABLE_GOODS : undefined);
const troopBuildings = FRONTIER_BUILDING_TYPES.filter(
  (category) => outputResearchOf(category) === research.CONSCRIPTION_RESEARCH,
);

export const hasCastleLimit = (resourceId: ResourcesIds): boolean =>
  STABLE_GOODS.includes(resourceId) || TROOP_STORE_KINDS.includes(resourceId);

export const sharingStore = (resourceId: ResourcesIds): readonly ResourcesIds[] =>
  TROOP_STORE_KINDS.includes(resourceId) ? TROOP_STORE_KINDS : [resourceId];

export class ResourceManager {
  readonly entityId: ID;
  private held: { revision: number; states: Map<ResourcesIds, ResourceState | undefined> } | null = null;

  constructor(
    private readonly store: NativeFactStore,
    entityId: ID,
    private readonly gameId = configManager.getActiveGameId(),
  ) {
    this.entityId = entityId;
  }

  private get storeId(): ID {
    const structure = this.store.get("Structure", { game_id: this.gameId, entity_id: this.entityId });
    if (!structure?.owner) return this.entityId;
    const stock = this.store.get("PlayerStock", { game_id: this.gameId, player: structure.owner });
    return stock ? safeInteger(stock.entity_id) : this.entityId;
  }

  public subscribe(onChange: () => void): () => void {
    return this.store.subscribe((changes) => {
      const relevant = changes.some((change) => {
        if (!RESOURCE_PRODUCTION_MODELS.some((model) => model === change.model)) return false;
        const row = change.current ?? change.previous;
        if (!row || !("game_id" in row) || row.game_id !== this.gameId) return false;
        if (DEEP_PAYOUT_MODELS.some((model) => model === change.model)) return true;
        if (change.model === "PlayerStock") return true;
        if ("entity_id" in row)
          return row.entity_id === BigInt(this.entityId) || row.entity_id === BigInt(this.storeId);
        if ("structure_id" in row) return row.structure_id === BigInt(this.entityId);
        if ("home" in row) return row.home === BigInt(this.entityId);
        return true;
      });
      if (changes.length === 0 || relevant) onChange();
    });
  }

  public hasResources(): boolean {
    return this.weight() !== undefined;
  }

  /** Sparse balances and production are zero only while the entity's resource owner exists. */
  public current(resourceId: ResourcesIds): ResourceState | undefined {
    if (!Number.isInteger(resourceId) || resourceId < 1 || resourceId > 58)
      throw new Error(`Invalid resource ${resourceId}`);
    const revision = this.store.getRevision();
    if (this.held?.revision !== revision) this.held = { revision, states: new Map() };
    const { states } = this.held;
    if (!states.has(resourceId)) states.set(resourceId, this.readCurrent(resourceId));
    return states.get(resourceId);
  }

  private readCurrent(resourceId: ResourcesIds): ResourceState | undefined {
    if (!this.hasResources()) return undefined;
    const keys = { game_id: this.gameId, entity_id: this.storeId, resource_type: resourceId };
    const production = this.store.requireOrAbsent("ResourceProduction", keys);
    const balance = this.store.requireOrAbsent("ResourceBalance", keys);
    if (!production.known || !balance.known) return undefined;
    const adjusted = this.productionForGameClock(production.known);
    return { balance: balance.known.balance, production: adjusted };
  }

  private productionForGameClock(production: Production): Production {
    if (production.building_count === 0) return production;
    const rules = this.store.require("SliceRules", { game_id: this.gameId });
    if (!isModeRuleEnabled(rules, "PRODUCTION_START")) return production;
    const game = this.store.require("GameRegistry", { game_id: this.gameId });
    return {
      ...production,
      last_settled_at: Math.max(production.last_settled_at, Number(game.start_main_at)),
    };
  }

  private weight() {
    const row = this.store.get("ResourceWeight", { game_id: this.gameId, entity_id: this.storeId });
    return row && currentResourceWeight(this.store, row);
  }

  /**
   * Every held resource; undefined when unknown, which is not empty: this client holds no resource owner for the
   * entity, or one resource's state is not known (while the acting account's scope is being selected, a resource
   * with no row is unknown, not zero). A resource the store says is absent is simply not held.
   */
  public balances(currentTick?: number): Resource[] | undefined {
    const held: Resource[] = [];
    for (let resourceId = 1; resourceId <= 58; resourceId++) {
      const balance =
        currentTick === undefined
          ? this.balance(resourceId)
          : this.balanceWithProduction(currentTick, resourceId)?.balance;
      if (balance === undefined) return undefined;
      if (balance > 0) held.push({ resourceId, amount: Number(balance) });
    }
    return held;
  }

  private static isContinuousProductionResource(resourceId: ResourcesIds): boolean {
    return resourceId === ResourcesIds.Wheat || resourceId === ResourcesIds.Fish;
  }

  public isFood(resourceId: ResourcesIds): boolean {
    return resourceId === ResourcesIds.Wheat || resourceId === ResourcesIds.Fish;
  }

  /**
   * Whether the resource is being produced at `timestamp`: a building at a rate, with output left once what it made
   * since its last settlement is counted. A finished batch is no longer production, whether or not a later transaction
   * has settled its row.
   */
  public isProducingAt(resourceId: ResourcesIds, timestamp: number): boolean {
    return this.productionData(resourceId, timestamp)?.isProducing === true;
  }

  /** Production that never runs out: continuous food, or a producer written with the unlimited output sentinel. */
  private static neverRunsOut(production: Production, resourceId: ResourcesIds): boolean {
    return (
      ResourceManager.isContinuousProductionResource(resourceId) || isUnlimitedOutput(production.output_amount_left)
    );
  }

  private static hasActiveProduction(production: Production | undefined, resourceId: ResourcesIds) {
    if (!production) return false;

    const isContinuousProductionResource = ResourceManager.isContinuousProductionResource(resourceId);
    if (isContinuousProductionResource) {
      return production.production_rate !== 0n;
    }
    return production.building_count > 0 && production.production_rate !== 0n && production.output_amount_left !== 0n;
  }

  /** The balance with production to `currentTick`; undefined when this client holds no resource owner for the entity. */
  public balanceWithProduction(
    currentTick: number,
    resourceId: ResourcesIds,
  ):
    | { balance: number; hasReachedMaxCapacity: boolean; amountProduced: bigint; amountProducedLimited: bigint }
    | undefined {
    const gain = this.gainSince(currentTick, resourceId);
    if (!gain) return undefined;
    const { balance, added } = gain;
    const limit = this.storeLimit(resourceId);
    const fitting = this._limitProductionByStoreCapacity(added, resourceId);
    if (limit === undefined) return heldAfter(balance, added, fitting, false);
    const others = sharingStore(resourceId).filter((other) => other !== resourceId);
    let held = balance;
    let total = added;
    for (const other of others) {
      const otherGain = this.gainSince(currentTick, other);
      if (!otherGain) return undefined;
      held += otherGain.balance;
      total += otherGain.added;
    }
    const room = limit > held ? limit - held : 0n;
    const share = total > room ? (added * room) / total : added;
    return heldAfter(balance, added, fitting < share ? fitting : share, total >= room);
  }

  private gainSince(currentTick: number, resourceId: ResourcesIds): { balance: bigint; added: bigint } | undefined {
    const resource = this.current(resourceId);
    if (!resource) return undefined;
    const { balance, production } = resource;
    const settled = this.productionAt(resourceId, production, currentTick);
    if (!settled) return undefined;
    const amountProduced = ResourceManager.neverRunsOut(production, resourceId)
      ? settled.amount
      : settled.amount < production.output_amount_left
        ? settled.amount
        : production.output_amount_left;
    const deepPayout = projectedDeepResourcePayout(
      this.store,
      this.gameId,
      BigInt(this.entityId),
      resourceId,
      currentTick,
    );
    return deepPayout === undefined ? undefined : { balance, added: amountProduced + deepPayout };
  }

  public storeLimit(resourceId: ResourcesIds): bigint | undefined {
    if (!hasCastleLimit(resourceId)) return undefined;
    const structure = this.store.get("Structure", { game_id: this.gameId, entity_id: this.entityId });
    if (structure?.base.category !== StructureType.Realm) return undefined;
    return this.storeLimitAt(structure.base.level, resourceId);
  }

  public demolitionRefund(
    building: Pick<NativeRows["Building"], "category" | "labor_paid">,
    currentTick: number,
  ): { back: bigint; storageFull: boolean } | undefined {
    const board = this.store.get("BoardRules", { game_id: this.gameId });
    const structure = this.store.get("Structure", { game_id: this.gameId, entity_id: this.entityId });
    const held = this.balanceWithProduction(currentTick, ResourcesIds.Labor);
    if (!board || !structure || !held) return undefined;
    const storesLost = building.category === research.DONKEY_STABLE ? 1 : 0;
    const limit = this.storeLimitAt(structure.base.level, ResourcesIds.Labor, storesLost);
    if (limit === undefined) return undefined;
    const labor = (building.labor_paid * BigInt(board.demolition_refund_bps)) / 10_000n;
    const left = limit - BigInt(held.balance);
    const room = left > 0n ? left : 0n;
    const storageFull = room < labor;
    return { back: storageFull ? room : labor, storageFull };
  }

  public storeLimitAt(level: number, resourceId: ResourcesIds, storesLost = 0): bigint | undefined {
    const board = this.store.get("BoardRules", { game_id: this.gameId });
    if (!board || !hasCastleLimit(resourceId)) return undefined;
    const goods = STABLE_GOODS.includes(resourceId);
    const copies = goods
      ? this.buildingCount(research.DONKEY_STABLE) - storesLost
      : troopBuildings.reduce((sum, category) => sum + this.buildingCount(category), 0);
    const base = castleStore(board, level);
    if (!copies) return base;
    const added = this.capacityPerBuilding(board, level, goods);
    return added === undefined ? undefined : base + BigInt(copies) * added;
  }

  public storageOfOneMore(building: number, level: number): bigint | undefined {
    const board = this.store.get("BoardRules", { game_id: this.gameId });
    const stable = building === research.DONKEY_STABLE;
    if (!board || (!stable && !troopBuildings.includes(building))) return undefined;
    return this.capacityPerBuilding(board, level, stable);
  }

  private capacityPerBuilding(board: NativeRows["BoardRules"], level: number, stable: boolean) {
    const row = stable ? research.PACK_LOAD_RESEARCH : research.TROOP_CAPACITY_RESEARCH;
    const learned = researchLevel(this.store, this.gameId, this.entityId, row);
    if (learned === undefined) return undefined;
    const steps = learned + (stable ? research.STABLE_STALLS : 0);
    return (castleStore(board, level) * BigInt(steps * board.storage_step_bps)) / 10_000n;
  }

  /**
   * What the realm's farms grow each hour at the rates running at `currentTick`, in whole units. Nothing produced
   * consumes wheat: only raising and marching armies spend it. Undefined where the entity holds no wheat.
   */
  public wheatPerHour(currentTick: number): number | undefined {
    const production = this.productionData(ResourcesIds.Wheat, currentTick);
    return production && production.productionPerSecond * 3600;
  }

  /** The store's capacity and use; undefined when this client holds no resource owner for the entity. */
  public getStoreCapacityKg(): { capacityKg: number; capacityUsedKg: number; quantity: number } | undefined {
    const weight = this.weight();
    if (!weight) return undefined;
    return {
      capacityKg: gramToKg(divideByPrecision(Number(weight.capacity))),
      capacityUsedKg: gramToKg(Math.max(0, divideByPrecision(Number(weight.weight)))),
      quantity: this.buildingCount(research.STOREROOM),
    };
  }

  private buildingCount(category: BuildingType): number {
    return getBuildingQuantity(this.entityId, category, this.store, this.gameId);
  }

  /** The stored balance; undefined when this client holds no resource owner for the entity (unknown, never zero). */
  public balance(resourceId: ResourcesIds): bigint | undefined {
    return this.current(resourceId)?.balance;
  }

  /**
   * What of `amountProduced` the store keeps, as the contract's settlement adds it: whole units into the room left, the
   * rest lost. Only reached for an entity whose resource owner is held, so its weight is known. Nothing produced asks
   * for no weight rule: a game need not rule on a resource it never makes.
   */
  private _limitProductionByStoreCapacity(amountProduced: bigint, resourceId: ResourcesIds): bigint {
    if (amountProduced === 0n) return 0n;
    const { capacity, weight } = this.store.require("ResourceWeight", {
      game_id: this.gameId,
      entity_id: this.storeId,
    });
    if (capacity === UNLIMITED_U128) return amountProduced;
    const unitWeight = this.store.require("ResourceRule", {
      game_id: this.gameId,
      resource_type: resourceId,
    }).unit_weight;
    if (unitWeight === 0n) return amountProduced;
    const room = capacity > weight ? capacity - weight : 0n;
    return amountProduced * unitWeight > room ? room / unitWeight : amountProduced;
  }

  private productionAt(resourceId: ResourcesIds, production: Production, timestamp: number) {
    if (production.building_count === 0 || !ResourceManager.hasActiveProduction(production, resourceId))
      return { amount: 0n, rate: 0n };
    const worker = readWorkerRates(
      this.store,
      this.gameId,
      this.entityId,
      resourceId,
      production.production_rate,
      Math.min(production.last_settled_at, timestamp),
      timestamp + 1,
    );
    if (!worker.known) return undefined;
    const { windows } = worker.known;
    const running = windows.find(({ start, end }) => start <= timestamp && timestamp < end);
    return {
      amount: productionOutput(production, timestamp, windows),
      rate: running?.rate ?? production.production_rate,
    };
  }

  public getActiveProductions(): Array<{
    resourceId: ResourcesIds;
    productionRate: bigint;
    buildingCount: number;
    outputAmountLeft: bigint;
    lastSettledAt: number;
  }> {
    if (!this.hasResources()) return [];
    const stock = BigInt(this.storeId);
    return [...this.store.inGame("ResourceProduction", this.gameId)].flatMap((row) => {
      if (row.entity_id !== stock) return [];
      const resourceId = row.resource_type as ResourcesIds;
      const production = this.productionForGameClock(row);
      if (!ResourceManager.hasActiveProduction(production, resourceId)) return [];
      return [
        {
          resourceId,
          productionRate: production.production_rate,
          buildingCount: production.building_count,
          outputAmountLeft: production.output_amount_left,
          lastSettledAt: production.last_settled_at,
        },
      ];
    });
  }

  /** Current output and rate from the same recorded intervals as balance settlement. */
  public productionData(resourceId: ResourcesIds, timestamp: number): ResourceProductionData | undefined {
    const resource = this.current(resourceId);
    if (!resource) return undefined;
    const { production } = resource;
    const settled = this.productionAt(resourceId, production, timestamp);
    if (!settled) return undefined;
    const productionPerSecond = Number(settled.rate) / RESOURCE_PRECISION;
    const isProducing = production.building_count > 0 && settled.rate !== 0n;
    if (ResourceManager.neverRunsOut(production, resourceId)) {
      return {
        productionPerSecond,
        isProducing,
        outputRemaining: Number.POSITIVE_INFINITY,
        timeRemainingSeconds: Number.POSITIVE_INFINITY,
      };
    }
    const remaining =
      production.output_amount_left > settled.amount ? production.output_amount_left - settled.amount : 0n;
    return {
      productionPerSecond,
      isProducing: isProducing && remaining > 0n,
      outputRemaining: Number(remaining) / RESOURCE_PRECISION,
      timeRemainingSeconds: secondsUntilPaid(remaining, settled.rate),
    };
  }
}

export const castleStore = (board: NativeRows["BoardRules"], level: number): bigint => {
  const cap = [
    board.settlement_resource_cap,
    board.city_resource_cap,
    board.kingdom_resource_cap,
    board.empire_resource_cap,
  ][level];
  if (cap === undefined) throw new Error(`Unknown castle level ${level}`);
  return BigInt(cap) * RESOURCE_PRECISION_BIGINT;
};

const heldAfter = (balance: bigint, amountProduced: bigint, amountProducedLimited: bigint, full: boolean) => ({
  balance: Number(balance + amountProducedLimited),
  hasReachedMaxCapacity: full || amountProducedLimited < amountProduced,
  amountProduced,
  amountProducedLimited,
});

const secondsUntilPaid = (remaining: bigint, rate: bigint): number =>
  remaining <= 0n || rate <= 0n ? 0 : Number((remaining + rate - 1n) / rate);
