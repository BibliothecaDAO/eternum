import {
  armyOaths,
  isInTheDark,
  dayOf,
  entityHomeNamespace,
  expeditionRealmSite,
  getExplorerInfoFromTileOccupier,
  readExpeditionRules,
  readTroopRaiseCost,
  oathSlotsAt,
  researchLevel,
} from "@bibliothecadao/eternum";
import {
  BiomeType,
  type BuildingType,
  BUILDINGS_CENTER,
  getNeighborOffsets,
  ResourcesIds,
  TileOccupier,
  TROOP_TYPES,
  TROOP_TIERS,
  RESOURCE_PRECISION_BIGINT,
  getTroopResourceId,
} from "@bibliothecadao/types";

import { exploreStaminaCost, musterStamina, troopSlots } from "@bibliothecadao/eternum/troop-stamina";
import {
  nativeResearchConstants as research,
  safeInteger,
  type NativeFactStore,
  type NativeRows,
} from "@bibliothecadao/eternum/game-client";

import { standTheArmyAtTheEdge } from "./explore-scenario";
import { wire, type LabCommand, type LabFact, type LabScenario } from "@/testing/frontier/facts";
import { laterBuildingCounts, packedCounts, realmScenario } from "./realm-scenario";
import { armySpent, balancesPaid, revealedTile } from "./spire-scenario";
import { armyStaminaFact } from "@/ui/features/frontier/research/research-fixture";

type Hex = { col: number; row: number };

const REVEAL_PAY = 91n * RESOURCE_PRECISION_BIGINT;
export type Answer = (command: LabCommand, chain: NativeFactStore, now: number) => LabFact[];

/**
 * The game the click-latency steps play (/lab/game?scenario=actions): realm 7 a full Settlement with the labor to be
 * raised, its army at the edge of the land it has seen. The chain answers each command a player's click sends as the
 * contract writes its facts: Move and Explore (movement.cairo: the army on its last tile, its stamina paid, an explored
 * tile revealed), CreateBuilding (construction.cairo: the building on its plot), CreateExplorer (troops.cairo: a new
 * army beside the realm's site, its troops and their raise paid), LevelUp and EnterDepth as the realm and spire games
 * do.
 */
export const actionsScenario = (): LabScenario => {
  const realm = realmScenario();
  standTheArmyAtTheEdge(realm.store);
  const answers: Record<string, Answer> = {
    Move: moveArmy,
    Explore: exploreTile,
    CreateBuilding: placeBuilding,
    CreateExplorer: deployArmy,
  };
  return {
    ...realm,
    answer: (command, chain, now) => (answers[command.kind] ?? realm.answer)(command, chain, now),
  };
};

/** A command's span after its variant, as felts: fields and spans in ABI order. */
export const spanOf = (command: LabCommand): bigint[] => command.span.slice(1).map((felt) => BigInt(felt));

/** Where `directions` lead from `from`, one neighbour per step. */
const walk = (from: Hex, directions: number[]): Hex =>
  directions.reduce((hex, direction) => {
    const offset = getNeighborOffsets(hex.row)[direction];
    return { col: hex.col + offset.i, row: hex.row + offset.j };
  }, from);

const tileClosed = (chain: NativeFactStore, { col, row }: Hex): LabFact => {
  const tile = { game_id: 1, alt: false, col, row };
  return { model: "TileOpt", key: chain.wireKeyOf("TileOpt", tile)!, value: wire({ ...tile, data: 0n }) };
};

/** The army's occupancy moved to `to`: its old row gone, the same row on its new tile. */
const occupancyMoved = (chain: NativeFactStore, explorerId: bigint, to: Hex): LabFact[] => {
  const [key, occupancy] = [...chain.entries("TileOccupancy")].find(([, row]) => row.entity_id === explorerId)!;
  const rules = readExpeditionRules(chain, 1);
  const close = rules && !occupancy.alt && isInTheDark(rules, occupancy);
  return [
    { model: "TileOccupancy", key, value: null },
    ...(close ? [tileClosed(chain, occupancy)] : []),
    { model: "TileOccupancy", key: `0x1ad${to.col}${to.row}`, value: wire({ ...occupancy, ...to }) },
  ];
};

const staminaRules = (chain: NativeFactStore) => chain.require("SliceRules", { game_id: 1 }).troop_stamina_config;

/** Move: the army walks its path and pays travel stamina for each step. */
export const moveArmy: Answer = (command, chain, now) => {
  const [explorerId, length, ...directions] = spanOf(command);
  const steps = directions.slice(0, Number(length)).map(Number);
  const from = chain.entityOccupancy(1, Number(explorerId))!;
  return [
    ...occupancyMoved(chain, explorerId, walk(from, steps)),
    armySpent(chain, explorerId, staminaRules(chain).stamina_travel_stamina_cost * steps.length, now),
  ];
};

/** Explore: the tile beyond the army revealed, the army on it, explore stamina paid. */
export const exploreTile: Answer = (command, chain, now) => {
  const explorerId = BigInt(command.fields.explorer_id);
  const from = chain.entityOccupancy(1, Number(explorerId))!;
  const to = walk(from, [Number(command.fields.direction)]);
  const home = BigInt(chain.require("ExplorerTroops", { game_id: 1, explorer_id: explorerId }).owner);
  return [
    revealedTile(`0x1ae${to.col}${to.row}`, to, BiomeType.Grassland),
    ...occupancyMoved(chain, explorerId, to),
    ...revealPaid(chain, explorerId, home, to, now),
    armySpent(
      chain,
      explorerId,
      exploreStaminaCost(
        chain.require("SliceRules", { game_id: 1 }),
        chain.require("ExplorerTroops", { game_id: 1, explorer_id: explorerId }).troops.category,
        armyOaths(chain, { game_id: 1, explorer_id: explorerId }),
      ),
      now,
    ),
  ];
};

const revealPaid = (chain: NativeFactStore, explorerId: bigint, home: bigint, to: Hex, now: number): LabFact[] => {
  const [key, held] = [...chain.entries("ResourceBalance")].find(
    ([, row]) => row.entity_id === home && row.resource_type === ResourcesIds.Labor,
  )!;
  const owner = chain.require("Structure", { game_id: 1, entity_id: home }).owner;
  return [
    { model: "ResourceBalance", key, value: wire({ ...held, balance: held.balance + REVEAL_PAY }) },
    {
      model: "StoryEvent",
      key: `reveal-${to.col}-${to.row}`,
      value: wire({
        version: 1,
        game_id: 1,
        owner,
        entity_id: home,
        tx_hash: "0x0",
        story: {
          ExplorationReward: {
            explorer_id: explorerId,
            receiver: home,
            coord: { alt: false, x: to.col, y: to.row },
            resource_type: ResourcesIds.Labor,
            amount: REVEAL_PAY,
          },
        },
        timestamp: now,
      }),
    },
  ];
};

/** CreateBuilding: the building on the plot its path leads to from the castle. */
export const placeBuilding: Answer = (command, chain) => {
  const [structureId, length, ...rest] = spanOf(command);
  const directions = rest.slice(0, Number(length)).map(Number);
  const [category, , facing] = rest.slice(Number(length)).map(Number);
  const plot = walk({ col: BUILDINGS_CENTER[0], row: BUILDINGS_CENTER[1] }, directions);
  const standing = [...chain.inGame("Building", 1)].filter((building) => building.structure_id === structureId);
  return [
    {
      model: "Building",
      key: `0x1af${plot.col}${plot.row}`,
      value: {
        game_id: 1,
        structure_id: structureId.toString(),
        inner_col: plot.col,
        inner_row: plot.row,
        category,
        paused: false,
        labor_paid: "0",
      },
    },
    {
      model: "BuildingFacing",
      key: `0x1aff${plot.col}${plot.row}`,
      value: {
        game_id: 1,
        structure_id: structureId.toString(),
        inner_col: plot.col,
        inner_row: plot.row,
        facing,
      },
    },
    ...buildingsCounted(chain, structureId, [
      ...standing.map((building) => building.category),
      category as BuildingType,
    ]),
  ];
};

export const buildingsCounted = (
  chain: NativeFactStore,
  structureId: bigint,
  standing: readonly BuildingType[],
): LabFact[] => {
  const realm = { game_id: 1, entity_id: structureId };
  const laterKey = chain.wireKeyOf("StructureBuildingsMore", realm) ?? "0x1af0";
  return [
    {
      model: "StructureBuildings",
      key: chain.wireKeyOf("StructureBuildings", realm)!,
      value: wire({ ...chain.require("StructureBuildings", realm), ...packedCounts(standing) }),
    },
    laterBuildingCounts(laterKey, Number(structureId), standing),
  ];
};

/**
 * CreateExplorer: a new army of the realm's, its stamina full, on the tile beside the realm's site the command names;
 * the troops leave home and their raise (the wheat) is paid. The lab's realm deploys the same troops as its first army,
 * so the new army stands as that one's kind does.
 */
const deployArmy: Answer = (command, chain, now) => {
  const structureId = BigInt(command.fields.structure_id);
  const [, first] = [...chain.entries("ExplorerTroops")].find(([, row]) => row.owner === structureId)!;
  return deployLike(first)(command, chain, now);
};

export const deployLike =
  (first: NativeRows["ExplorerTroops"]): Answer =>
  (command, chain, now) => {
    const structureId = BigInt(command.fields.structure_id);
    const category = TROOP_TYPES[Number(command.fields.category)];
    const tier = TROOP_TIERS[Number(command.fields.tier)];
    if (!category || !tier) throw new Error("Invalid deployment troop type or tier");
    const amount = BigInt(command.fields.amount);
    const explorerId =
      1n +
      [...chain.entries("ExplorerTroops")].reduce(
        (most, [, row]) => (row.explorer_id > most ? row.explorer_id : most),
        first.explorer_id,
      );
    const site = expeditionRealmSite(readExpeditionRules(chain, 1)!, entityHomeNamespace(structureId), now)!;
    const to = walk(site, [Number(command.fields.direction)]);
    const occupier = Object.values(TileOccupier).find((value) => {
      const troop = typeof value === "number" ? getExplorerInfoFromTileOccupier(value) : undefined;
      return troop?.troopType === category && troop?.troopTier === tier;
    });
    if (typeof occupier !== "number") throw new Error(`Missing occupancy for ${category} ${tier}`);
    const troops = getTroopResourceId(category, tier);
    const whole = Number(amount / RESOURCE_PRECISION_BIGINT);
    const raise = readTroopRaiseCost(chain, 1, Number(structureId), troops, whole, now);
    if (!raise) throw new Error(`The lab's realm ${structureId} holds an unknown balance its raise needs`);
    const slot = troopSlots(chain, { game_id: 1, entity_id: structureId }, category, now)?.find(
      (slot) => slot.slot === Number(command.fields.slot) && slot.explorerId === 0n,
    );
    if (!slot) throw new Error("The lab deployment requires an open army slot");
    const progress = deploymentProgress(chain, structureId, explorerId, slot.oaths ?? 0);
    const staminaLevel = researched(chain, structureId, research.STAMINA_RESEARCH);
    const rules = chain.require("SliceRules", { game_id: 1 });
    const maximum = musterStamina(
      { ...slot, bar: "full" },
      { category, tier },
      now,
      rules.troop_stamina_config,
      staminaLevel,
      safeInteger(rules.tick_config.armies_tick_in_seconds),
    ).max;
    const used = slot.bar !== null && slot.bar !== "full" ? slot.bar : undefined;
    const stamina = used
      ? { ...used, amount: BigInt(Math.min(Number(used.amount), maximum)) }
      : { amount: BigInt(maximum), settled_at: BigInt(now), remainder: 0 };
    const { index: day } = dayOf(readExpeditionRules(chain, 1)!, now)!;
    const place = { game_id: 1, structure_id: structureId, slot: slot.slot };
    const refills = used ? chain.require("RealmSlot", place).refills : 0;
    return [
      { model: "ArmyProgress", key: `0xaf${explorerId}`, value: wire(progress) },
      ...(staminaLevel > 0 ? [armyStaminaFact(explorerId, staminaLevel)] : []),
      {
        model: "ArmyCombat",
        key: `0xac${explorerId}`,
        value: wire({
          game_id: 1,
          explorer_id: explorerId,
          last_target: 0,
        }),
      },
      {
        model: "RealmSlot",
        key: chain.wireKeyOf("RealmSlot", place) ?? `0xae${explorerId}`,
        value: wire({ ...place, explorer_id: explorerId, stamina, day, refills, oaths: 0 }),
      },
      {
        model: "ArmyDay",
        key: `0xad${explorerId}`,
        value: wire({ game_id: 1, explorer_id: explorerId, day }),
      },
      {
        model: "ExplorerTroops",
        key: `0x1b0${explorerId}`,
        value: wire({
          ...first,
          explorer_id: explorerId,
          troops: {
            ...first.troops,
            category,
            tier,
            count: amount,
            stamina: { Slot: slot.slot },
          },
        }),
      },
      {
        model: "TileOccupancy",
        key: `0x1b1${explorerId}`,
        value: wire({ game_id: 1, alt: false, ...to, entity_id: explorerId, category: occupier, is_structure: false }),
      },
      ...balancesPaid(chain, structureId, [{ resource: troops, amount }, ...raise]),
    ];
  };

const researched = (chain: NativeFactStore, home: bigint, row: number): number => {
  const level = researchLevel(chain, 1, home, row);
  if (level === undefined) throw new Error(`The lab's realm ${home} has unknown research`);
  return level;
};

const deploymentProgress = (chain: NativeFactStore, home: bigint, explorerId: bigint, oaths: number) => ({
  game_id: 1,
  explorer_id: explorerId,
  logistics: 0,
  oath_slots: oathSlotsAt(researched(chain, home, research.OATH_SLOTS_RESEARCH)),
  oaths,
  oath_pick: 0,
});
