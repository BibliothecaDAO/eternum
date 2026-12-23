import {
  type ActionPath,
  ActionPaths,
  ActionType,
  armyAtItsSpire,
  armyRealmSpire,
  biomeTypeOf,
  buildableRadius,
  canPayTroopRaise,
  configManager,
  DEEP_DEPTH,
  doctrineTroopCode,
  entityMapPosition,
  FELT_CENTER,
  forecastAttack,
  type GameClient,
  getBlockTimestamp,
  getBuildingCosts,
  getExplorerOwner,
  getTileAt,
  heldOaths,
  holdsOath,
  liveHomeArmies,
  nextResearchLevel,
  oathCards,
  projectedFightOf,
  readDailyQuest,
  readExpeditionRules,
  readResearchRow,
  readTroopRaiseCost,
  RESEARCH_ROWS,
  researchLevel,
  ResourceManager,
  structureEntryPosition,
} from "@bibliothecadao/eternum";
import {
  homeAspect,
  isBesideDeepSite,
  isWayDownOpen,
  nativeResearchConstants,
  nativeRuleConstants,
  readDeepMap,
  type NativeRows,
} from "@bibliothecadao/eternum/game-client";
import { isStandingStructure } from "@bibliothecadao/eternum/game-sync";
import { freeTroopSlot, oathsHeldElsewhere, troopSlots } from "@bibliothecadao/eternum/troop-stamina";
import {
  type BiomeType,
  BUILDINGS_CENTER,
  buildingOpensAtLevel,
  BuildingType,
  getLayeredAttackDistance,
  getLayerNeighborHexes,
  getNeighborHexes,
  getTroopResourceId,
  type HexEntityInfo,
  type HexPosition,
  RESOURCE_PRECISION,
  ResourcesIds,
  StructureType,
  TROOP_TYPES,
  TroopTier,
} from "@bibliothecadao/types";
import type { Account } from "starknet";
import { isClearOf, isLevelFree, placesOfPeople } from "./fair-play";

export interface Order {
  kind: string;
  target?: string;
  send: () => Promise<unknown>;
}

export type Stance = "play" | "gather" | "fight";

export interface Seat {
  client: GameClient;
  account: Account;
  home: number;
  loadPlayers: ReadonlySet<bigint>;
  refused: ReadonlySet<string>;
}

type Army = NativeRows["ExplorerTroops"];

const SMALLEST_ARMY = 500;
const BUILDINGS_A_CASTLE_LEVEL = 3;
const PRODUCERS = [
  BuildingType.ResourceWheat,
  BuildingType.ResourceLabor,
  BuildingType.ResourceKnightT1,
  BuildingType.ResourceArcherT1,
  BuildingType.ScoutsLodge,
];

export function nextOrder(seat: Seat, stance: Stance): Order | undefined {
  for (const order of ordersInTurn(seat, stance)) if (!seat.refused.has(orderKey(order))) return order;
  return undefined;
}

export const orderKey = ({ kind, target }: Pick<Order, "kind" | "target">): string => `${kind}:${target ?? ""}`;

function* ordersInTurn(seat: Seat, stance: Stance): Generator<Order> {
  const armies = liveHomeArmies(seat.client.setup.store, seat.home, seat.client.gameId);
  for (const army of armies) yield* oathOrder(seat, army);
  if (stance !== "fight") {
    yield* questOrder(seat);
    yield* musterOrder(seat);
  }
  for (const army of armies) yield* armyOrders(seat, army, stance);
  if (stance === "play") {
    yield* buildingOrders(seat);
    yield* castleOrder(seat);
    yield* researchOrders(seat);
  }
}

function* oathOrder({ client, account }: Seat, army: Army): Generator<Order> {
  const { store, systemCalls } = client.setup;
  const progress = store.get("ArmyProgress", { game_id: client.gameId, explorer_id: army.explorer_id });
  if (!progress?.oath_pick) return;
  const taken = progress.oaths | oathsHeldElsewhere(store, army);
  const oath = oathCards(progress.oath_pick).find((card) => !holdsOath(taken, card)) ?? null;
  const held = heldOaths(progress.oaths);
  yield {
    kind: "ChooseOath",
    target: `${army.explorer_id}:${progress.oath_pick}`,
    send: () =>
      systemCalls.choose_oath({
        signer: account,
        explorerId: Number(army.explorer_id),
        expectedPick: progress.oath_pick,
        oath,
        replace: oath !== null && held.length === progress.oath_slots ? held[0]! : null,
      }),
  };
}

function* questOrder({ client, account, home }: Seat): Generator<Order> {
  const { store, systemCalls } = client.setup;
  const quest = readDailyQuest(store, client.gameId, home, chainNow());
  if (quest?.reading.known?.state === "done")
    yield {
      kind: "ClaimDailyQuest",
      target: `${quest.day}`,
      send: () => systemCalls.claim_daily_quest({ signer: account, home, day: quest.day }),
    };
}

function* musterOrder({ client, home, loadPlayers }: Seat): Generator<Order> {
  const { store } = client.setup;
  const structure = castle(client, home);
  const at = structureEntryPosition(store, structure);
  const people = placesOfPeople(client, loadPlayers, false);
  const spawn =
    at &&
    getNeighborHexes(at.x, at.y).find(
      (hex) => !getTileAt(store, false, hex.col, hex.row)?.occupier_id && isClearOf(people, false, hex),
    );
  const largest = TROOP_TYPES.map((troopType) => {
    const resource = getTroopResourceId(troopType, TroopTier.T1);
    return { troopType, resource, held: held(client, home, resource) };
  }).sort((left, right) => right.held - left.held)[0]!;
  const slots = troopSlots(store, structure, largest.troopType);
  const slot = slots && freeTroopSlot(slots);
  if (!spawn || !slots || !slot) return;
  const share = largest.held / slots.filter(({ explorerId }) => explorerId === 0n).length;
  const troopCount = Math.floor(Math.min(configManager.getMaxArmySize(structure.base.level, TroopTier.T1), share));
  if (troopCount < SMALLEST_ARMY) return;
  const cost = readTroopRaiseCost(store, client.gameId, home, largest.resource, troopCount, chainTick());
  if (!canPayTroopRaise(cost)) return;
  yield {
    kind: "CreateExplorer",
    target: `${slot.slot}:${troopCount}`,
    send: () =>
      client.actions.createExplorerArmy({
        slot: slot.slot,
        structureId: home,
        troopType: largest.troopType,
        troopTier: TroopTier.T1,
        troopCount,
        spawnDirection: spawn.direction,
      }),
  };
}

function* armyOrders(seat: Seat, army: Army, stance: Stance): Generator<Order> {
  const { client, account } = seat;
  const { store, systemCalls } = client.setup;
  const explorerId = Number(army.explorer_id);
  const at = entityMapPosition(store, client.gameId, explorerId);
  const map = indexMap(client, at.alt);
  const people = placesOfPeople(client, seat.loadPlayers, at.alt);
  const isClear = (hex: HexPosition) => isClearOf(people, at.alt, hex);
  const paths = [
    ...client.actions
      .armyPaths({ explorerId, ...map, currentDefaultTick: chainTick(), playerAddress: BigInt(account.address) })
      .values(),
  ].filter((path) => isClear(endOf(path)));
  const endingIn = (type: ActionType) => paths.filter((path) => ActionPaths.getActionType(path) === type);

  if (stance !== "gather")
    for (const path of endingIn(ActionType.Attack)) {
      const target = entityAt(map.structureHexes, endOf(path)) ?? entityAt(map.armyHexes, endOf(path));
      if (target !== undefined && worthFighting(seat, explorerId, target))
        yield attackOrder(seat, explorerId, target, entityAt(map.structureHexes, endOf(path)) !== undefined);
    }
  if (stance === "fight") return;

  yield* garrisonOrders(seat, army, at, isClear);
  for (const path of endingIn(ActionType.UseSite)) {
    const { col, row } = endOf(path);
    yield {
      kind: "InteractSite",
      target: `${col},${row}`,
      send: () =>
        systemCalls.interact_site({ signer: account, explorer_id: explorerId, coord: { alt: at.alt, x: col, y: row } }),
    };
  }
  const spire = armyAtItsSpire(store, client.gameId, explorerId, chainNow());
  if (spire && spireOpen(client, army, spire) && isFreeOfPeople(seat, spire.targetDepth))
    yield {
      kind: "EnterDepth",
      target: `${explorerId}:${spire.targetDepth}`,
      send: () => systemCalls.enter_depth({ signer: account, explorerId, depth: spire.targetDepth }),
    };

  const targets = targetsOf(seat, explorerId, at.alt, stance).filter(isClear);
  if (stance === "gather" && targets.some((target) => isBeside({ col: at.x, row: at.y }, target, at.alt))) return;
  const wayDown = armyRealmSpire(store, client.gameId, explorerId, chainNow());
  const goals = wayDown && spireOpen(client, army, wayDown) && isClear(wayDown) ? [...targets, wayDown] : targets;
  const approach = nearestTo(endingIn(ActionType.Move), goals, at.alt);
  if (approach && isBeside(endOf(approach.path), approach.goal, at.alt))
    yield moveOrder(client, explorerId, approach.path);
  const reveal = endingIn(ActionType.Explore)[explorerId % Math.max(1, endingIn(ActionType.Explore).length)];
  if (reveal) yield moveOrder(client, explorerId, reveal);
  const edge = endingIn(ActionType.Move)
    .sort((left, right) => left.length - right.length)
    .find((path) =>
      getLayerNeighborHexes(endOf(path).col, endOf(path).row, at.alt).some(
        ({ col, row }) => !getTileAt(store, at.alt, col, row),
      ),
    );
  if (approach) yield moveOrder(client, explorerId, approach.path);
  if (edge && endingIn(ActionType.Explore).length === 0) yield moveOrder(client, explorerId, edge);
}

function attackOrder({ client, account }: Seat, explorerId: number, target: number, onStructure: boolean): Order {
  const { systemCalls } = client.setup;
  return {
    kind: onStructure ? "BattleGuard" : "Battle",
    target: `${explorerId}:${target}`,
    send: () =>
      onStructure
        ? systemCalls.attack_explorer_vs_guard({ signer: account, explorer_id: explorerId, structure_id: target })
        : systemCalls.attack_explorer_vs_explorer({
            signer: account,
            aggressor_id: explorerId,
            defender_id: target,
            steal_resources: [],
          }),
  };
}

const moveOrder = (client: GameClient, explorerId: number, path: ActionPath[]): Order => ({
  kind: ActionPaths.getActionType(path) === ActionType.Explore ? "Explore" : "Move",
  target: `${explorerId}:${endOf(path).col},${endOf(path).row}`,
  send: () => client.actions.moveArmy({ explorerId, path }),
});

function* garrisonOrders(
  { client, account }: Seat,
  army: Army,
  at: { x: number; y: number; alt: boolean },
  isClear: (hex: HexPosition) => boolean,
): Generator<Order> {
  const { store, systemCalls } = client.setup;
  const deep = readDeepMap(store, chainNow(), client.gameId);
  if (deep.status !== "ready") return;
  const aspect = homeAspect(store, client.gameId, army.owner);
  for (const site of deep.sites) {
    if (!isBesideDeepSite({ col: at.x, row: at.y, alt: at.alt }, site) || site.aspect !== aspect) continue;
    if (!isClear({ col: site.position.x, row: site.position.y })) continue;
    const taken = new Set(site.garrisons.map(({ slot }) => slot));
    const slot = Array.from({ length: nativeRuleConstants.DEEP_GUARD_SLOTS }, (_, index) => index).find(
      (index) => !taken.has(index),
    );
    if (slot === undefined || site.garrisons.some(({ home }) => home === army.owner)) continue;
    const troops = Math.floor((Number(army.troops.count) / RESOURCE_PRECISION) * 0.9);
    yield {
      kind: "GuardDeepSite",
      target: `${army.explorer_id}:${site.id}`,
      send: () =>
        systemCalls.explorer_guard_swap({
          signer: account,
          from_explorer_id: Number(army.explorer_id),
          to_structure_id: Number(site.id),
          to_structure_direction: 0,
          to_guard_slot: slot,
          count: troops * RESOURCE_PRECISION,
          expected_source_ends: false,
          expected_target_empty: true,
          expected_loadout: "0",
        }),
    };
  }
}

function* castleOrder({ client, account, home }: Seat): Generator<Order> {
  const { store, systemCalls } = client.setup;
  const level = castle(client, home).base.level + 1;
  const recipe = store.get("UpgradeRecipe", { game_id: client.gameId, level });
  if (recipe?.costs.every(({ resource_type, amount }) => holds(client, home, resource_type, amount)))
    yield {
      kind: "LevelUp",
      target: String(level),
      send: () => systemCalls.upgrade_realm({ signer: account, realm_entity_id: home }),
    };
}

function* researchOrders({ client, account, home }: Seat): Generator<Order> {
  const { store, systemCalls } = client.setup;
  const level = castle(client, home).base.level;
  const open = RESEARCH_ROWS.flatMap((row) => {
    const rules = readResearchRow(store, client.gameId, row);
    const known = researchLevel(store, client.gameId, home, row);
    const next = rules && known !== undefined ? nextResearchLevel(rules, known) : undefined;
    return rules &&
      next !== undefined &&
      rules.opensAt(next) <= level &&
      holds(client, home, ResourcesIds.Essence, rules.essence(next))
      ? [{ row, next, price: row === nativeResearchConstants.LORE_RESEARCH ? 0n : rules.essence(next) }]
      : [];
  }).sort((left, right) => Number(left.price - right.price));
  for (const { row, next } of open)
    yield {
      kind: "Research",
      target: `${row}:${next}`,
      send: () =>
        systemCalls.research({
          signer: account,
          structureId: home,
          row,
          troop: doctrineTroopCode(row === nativeResearchConstants.DOCTRINE_RESEARCH ? TROOP_TYPES[0]! : null),
        }),
    };
}

function* buildingOrders({ client, home }: Seat): Generator<Order> {
  const level = castle(client, home).base.level;
  const board = client.views.buildingTiles(home);
  const standing = [...client.setup.store.inGame("Building", client.gameId)].filter(
    (building) => building.structure_id === BigInt(home) && PRODUCERS.includes(building.category),
  );
  if (standing.length >= BUILDINGS_A_CASTLE_LEVEL * (level + 1)) return;
  const spot = plotsWithin(buildableRadius(level)).find((plot) => !board.isHexOccupied(plot));
  const copies = (category: BuildingType) => standing.filter((building) => building.category === category).length;
  const [buildingType] = PRODUCERS.filter((category) => buildingOpensAtLevel(category) <= level).sort(
    (left, right) => copies(left) - copies(right),
  );
  if (!spot || buildingType === undefined) return;
  const costs = getBuildingCosts(home, client.setup.store, buildingType);
  if (costs?.every(({ resource, amount }) => held(client, home, resource) >= amount))
    yield {
      kind: "CreateBuilding",
      target: `${spot.col},${spot.row}`,
      send: () => client.actions.placeBuildings({ structureId: home, buildingType, hexes: [spot] }),
    };
}

const chainNow = () => getBlockTimestamp().currentBlockTimestamp;
const chainTick = () => getBlockTimestamp().currentDefaultTick;
const endOf = (path: ActionPath[]): HexPosition => path.at(-1)!.hex;

const castle = (client: GameClient, home: number) =>
  client.setup.store.require("Structure", { game_id: client.gameId, entity_id: home });

const held = (client: GameClient, home: number, resource: ResourcesIds): number =>
  (new ResourceManager(client.setup.store, home, client.gameId).balanceWithProduction(chainTick(), resource)?.balance ??
    0) / RESOURCE_PRECISION;

const holds = (client: GameClient, home: number, resource: ResourcesIds, amount: bigint): boolean =>
  held(client, home, resource) >= Number(amount) / RESOURCE_PRECISION;

function plotsWithin(radius: number): HexPosition[] {
  const [col, row] = BUILDINGS_CENTER as [number, number];
  const plots = new Map([[`${col},${row}`, { col, row }]]);
  for (let ring = 0; ring < radius; ring++)
    for (const plot of [...plots.values()])
      for (const next of getNeighborHexes(plot.col, plot.row)) {
        const key = `${next.col},${next.row}`;
        if (!plots.has(key)) plots.set(key, { col: next.col, row: next.row });
      }
  plots.delete(`${col},${row}`);
  return [...plots.values()];
}

type HexIndex<Value> = Map<number, Map<number, Value>>;

function indexMap(client: GameClient, alt: boolean) {
  const { projection } = client;
  const { store } = client.setup;
  const structureHexes: HexIndex<HexEntityInfo> = new Map();
  const armyHexes: HexIndex<HexEntityInfo> = new Map();
  const exploredHexes: HexIndex<BiomeType> = new Map();
  for (const structure of projection.getStructures(alt)) {
    if (!isStandingStructure(structure)) continue;
    const { owner } = store.require("Structure", { game_id: client.gameId, entity_id: structure.entityId });
    place(structureHexes, structure.hexCoords, { id: structure.entityId, owner });
  }
  for (const army of projection.getArmies(alt)) {
    const explorer = store.require("ExplorerTroops", { game_id: client.gameId, explorer_id: army.entityId });
    place(armyHexes, army.hexCoords, { id: army.entityId, owner: getExplorerOwner(store, explorer) });
  }
  for (const tile of projection.getTiles(alt)) place(exploredHexes, tile.hexCoords, biomeTypeOf(tile.biome));
  return { structureHexes, armyHexes, exploredHexes };
}

function place<Value>(index: HexIndex<Value>, { col, row }: HexPosition, value: Value): void {
  const column = index.get(col - FELT_CENTER()) ?? new Map<number, Value>();
  column.set(row - FELT_CENTER(), value);
  index.set(col - FELT_CENTER(), column);
}

const entityAt = (index: HexIndex<HexEntityInfo>, { col, row }: HexPosition): number | undefined =>
  index.get(col - FELT_CENTER())?.get(row - FELT_CENTER())?.id;

const SHARED_FIGHTS = new Set<number>([StructureType.VeilBoss, StructureType.DeepShadow]);

function worthFighting(
  { client }: Seat,
  explorerId: number,
  target: number,
  { besideTarget = false, rested = false } = {},
): boolean {
  const game_id = client.gameId;
  const forecast = forecastAttack(
    client.setup.store,
    { game_id, entity_id: explorerId },
    { game_id, entity_id: target },
    chainNow(),
    { besideTarget },
  );
  if (forecast?.outcome === "claims") return true;
  const fight = rested || forecast?.outcome === "fights" ? projectedFightOf(forecast) : undefined;
  if (!fight) return false;
  const category = client.setup.store.get("Structure", { game_id, entity_id: target })?.base.category;
  return !fight.certainLoss || (category !== undefined && SHARED_FIGHTS.has(category));
}

type Spire = NonNullable<ReturnType<typeof armyRealmSpire>>;

const isFreeOfPeople = ({ client, loadPlayers }: Seat, depth: number): boolean => {
  const rules = readExpeditionRules(client.setup.store, client.gameId);
  return rules !== null && isLevelFree(placesOfPeople(client, loadPlayers, false), rules, depth);
};

const spireOpen = (client: GameClient, army: Army, { targetDepth, deepest }: Spire): boolean =>
  targetDepth <= deepest &&
  (targetDepth !== DEEP_DEPTH || isWayDownOpen(client.setup.store, client.gameId, army.owner, chainNow()));

const targetsOf = (seat: Seat, explorerId: number, alt: boolean, stance: Stance): HexPosition[] =>
  seat.client.projection
    .getStructures(alt)
    .filter(
      (site) =>
        isStandingStructure(site) &&
        worthFighting(seat, explorerId, site.entityId, { besideTarget: true, rested: stance === "gather" }),
    )
    .map(({ hexCoords }) => hexCoords);

function nearestTo(paths: ActionPath[][], goals: HexPosition[], alt: boolean) {
  const ranked = goals.flatMap((goal) =>
    paths.map((path) => ({ path, goal, distance: hexDistance(endOf(path), goal, alt), steps: path.length })),
  );
  return ranked.sort((left, right) => left.distance - right.distance || left.steps - right.steps)[0];
}

const hexDistance = (from: HexPosition, to: HexPosition, alt: boolean): number =>
  getLayeredAttackDistance({ ...from, alt }, { ...to, alt });

const isBeside = (from: HexPosition, to: HexPosition, alt: boolean): boolean => hexDistance(from, to, alt) <= 1;
