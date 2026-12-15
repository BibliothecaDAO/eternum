import {
  ActionPaths,
  ActionType,
  blitzMapBounds,
  buildableRadius,
  buildArmyPathIndexes,
  buildingLine,
  castleForBuilding,
  configManager,
  divideByPrecision,
  entityMapOccupancy,
  entityMapPosition,
  forecastAttack,
  getBalance,
  getBlockTimestamp,
  getBuildingCosts,
  getBuildingQuantity,
  getExplorerOwner,
  getGuardSlotCooldownRemaining,
  getGuardsByStructure,
  getTileAt,
  insideBlitzMap,
  journeyDistance,
  liveHomeArmies,
  multiplyByPrecision,
  projectedFightOf,
  raisedBuilding,
  readTroopRaiseCost,
  ResourceManager,
  spawnRing,
  structureMapPosition,
  type ActionPath,
  type AttackForecast,
  type GameActions,
  type GameClient,
} from "@bibliothecadao/eternum";
import { generateBuildablePositions } from "@bibliothecadao/eternum/automation";
import { safeInteger, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";
import {
  BLITZ_MINE_TROOPS,
  buildingName,
  BuildingType,
  BUILDINGS_CENTER,
  ContractAddress,
  getBuildingFromResource,
  getDirectionBetweenAdjacentHexes,
  getNeighborHexes,
  getProducedResource,
  getTroopResourceId,
  type HexPosition,
  type ID,
  RealmLevels,
  type ResourcesIds,
  StructureType,
  structureName,
  resourceName,
  TROOP_TIERS,
  TroopTier,
  TroopType,
} from "@bibliothecadao/types";
import type { Account } from "starknet";
import type { BlitzBot, Campaigns } from "./blitz-bots";

type Site = NativeRows["Structure"];
type Army = NativeRows["ExplorerTroops"];
type Coord = { x: number; y: number };
type Cost = { resource: ResourcesIds; amount: number };
type Stock = { troop: TroopType; tier: TroopTier; count: number };

export interface BlitzOrder {
  kind: string;
  by: bigint;
  target: string;
  send: () => Promise<unknown>;
  aftermath?: () => string;
}

interface Target {
  id: bigint;
  owner: bigint;
  at: Coord;
  name: string;
  intruder: boolean;
  isHyperstructure: boolean;
}

export interface BlitzPlayer {
  bot: BlitzBot;
  account: Account;
  client: GameClient;
  actions: GameActions;
  campaigns: Campaigns;
  goals: Map<bigint, Target>;
}

interface Turn extends BlitzPlayer {
  gameId: number;
  second: number;
  realms: Site[];
  prizes: Site[];
  armies: Army[];
  siege: Army | undefined;
}

const THREAT_TILES = 4;
const CHASE_TILES = 5;
const SCOUT_GOAL_TILES = 10;
const STRIDE_TILES = 3;
const SMALLEST_BAND = 0.1;
const HOME_GUARD = 0.25;

export function* blitzOrders(player: BlitzPlayer): Generator<BlitzOrder> {
  const turn = readTurn(player);
  chooseGoals(turn);
  yield* strikeFromTheCastle(turn);
  yield* attackGoals(turn);
  yield* holdPrizes(turn);
  yield* guardRealms(turn);
  yield* raiseLines(turn);
  yield* growBases(turn);
  yield* musterArmies(turn);
  yield* orderTroops(turn);
  yield* marchArmies(turn);
}

export const ownedSites = ({ client, account }: Pick<BlitzPlayer, "client" | "account">): Site[] => [
  ...client.setup.store.structuresOwnedBy(client.gameId, BigInt(account.address)),
];

export const ownArmies = (player: Pick<BlitzPlayer, "client" | "account">): Army[] =>
  ownedSites(player).flatMap((site) =>
    liveHomeArmies(player.client.setup.store, safeInteger(site.entity_id), player.client.gameId),
  );

function readTurn(player: BlitzPlayer): Turn {
  const sites = ownedSites(player);
  const realms = sites.filter(({ base }) => base.category === StructureType.Realm);
  const armies = ownArmies(player).toSorted((left, right) => Number(right.troops.count - left.troops.count));
  return {
    ...player,
    gameId: player.client.gameId,
    second: getBlockTimestamp().currentBlockTimestamp,
    realms,
    prizes: sites.filter(({ base }) => base.category !== StructureType.Realm),
    armies,
    siege: siegeArmy(armies, realms),
  };
}

export const siegeArmy = <Each extends Pick<Army, "owner">>(
  strongestFirst: readonly Each[],
  realms: readonly { entity_id: bigint; base: Pick<Site["base"], "level"> }[],
): Each | undefined =>
  strongestFirst.find(({ owner }) =>
    realms.some(({ entity_id, base }) => entity_id === owner && base.level >= RealmLevels.Kingdom),
  );

function chooseGoals(turn: Turn) {
  const { bot, campaigns, goals } = turn;
  const targets = rivalTargets(turn);
  const chosen = new Map<bigint, Target>();
  for (const army of turn.armies) {
    const aims =
      army === turn.siege ? targets.filter(({ intruder, isHyperstructure }) => intruder || isHyperstructure) : targets;
    const goal = keptGoal(turn, army, aims) ?? nearestGoal(turn, army, aims, [...chosen.values()]);
    if (goal) chosen.set(army.explorer_id, goal);
  }
  goals.clear();
  chosen.forEach((goal, army) => goals.set(army, goal));
  campaigns.record(
    bot.name,
    [...chosen.values()].filter(({ intruder, owner }) => !intruder && owner !== 0n).map(({ owner }) => owner),
  );
}

function keptGoal(turn: Turn, army: Army, targets: Target[]): Target | undefined {
  const goal = targets.find(({ id }) => id === turn.goals.get(army.explorer_id)?.id);
  if (!goal || !isInReach(turn, army, goal)) return undefined;
  const price = fightPrice(forecastBeside(turn, army, goal));
  return price === undefined || price <= turn.bot.boldness ? goal : undefined;
}

function nearestGoal(turn: Turn, army: Army, targets: Target[], taken: Target[]): Target | undefined {
  const from = armyAt(turn, army);
  return targets
    .filter((target) => !taken.some(({ id }) => id === target.id) && isInReach(turn, army, target))
    .filter(({ intruder, owner }) => intruder || owner === 0n || turn.campaigns.mayTarget(turn.bot.name, owner))
    .toSorted(
      (left, right) =>
        Number(right.intruder) - Number(left.intruder) ||
        journeyDistance(from, left.at) - journeyDistance(from, right.at),
    )
    .find((target) => (fightPrice(forecastBeside(turn, army, target)) ?? Infinity) <= turn.bot.boldness);
}

const isInReach = (turn: Turn, army: Army, { at, id, isHyperstructure }: Target): boolean => {
  if (isHyperstructure) return true;
  const distance = journeyDistance(armyAt(turn, army), at);
  if (turn.client.setup.store.get("ExplorerTroops", { game_id: turn.gameId, explorer_id: id }))
    return distance <= CHASE_TILES;
  return army.troops.category !== TroopType.Paladin || distance <= SCOUT_GOAL_TILES;
};

function rivalTargets(turn: Turn): Target[] {
  const { gameId, client } = turn;
  const { store } = client.setup;
  const own = BigInt(turn.account.address);
  const sites = [...store.inGame("Structure", gameId)].flatMap((site) => {
    const at = placeOnMap(store, site);
    if (!at || site.owner === own) return [];
    const name = `${structureName(site.base.category)} ${site.entity_id}`;
    const isHyperstructure = site.base.category === StructureType.Hyperstructure;
    return [{ id: site.entity_id, owner: site.owner, at, name, intruder: false, isHyperstructure }];
  });
  const armies = [...store.inGame("ExplorerTroops", gameId)].flatMap((army) => {
    const owner = getExplorerOwner(store, army);
    if (owner === own || army.troops.count === 0n) return [];
    const at = armyAt(turn, army);
    const name = `army ${army.explorer_id}`;
    return [{ id: army.explorer_id, owner, at, name, intruder: isNearRealm(turn, at), isHyperstructure: false }];
  });
  return [...sites, ...armies];
}

export const placeOnMap = (store: Pick<NativeFactStore, "get" | "require" | "entityOccupancy">, site: Site) =>
  entityMapOccupancy(store, site.game_id, site.entity_id)
    ? (structureMapPosition(store, site) ?? undefined)
    : undefined;

const isNearRealm = (turn: Turn, at: Coord): boolean =>
  turn.realms.some((realm) => journeyDistance(siteAt(turn, realm), at) <= THREAT_TILES);

function fightPrice(forecast: AttackForecast | undefined): number | undefined {
  if (!forecast) return undefined;
  if (forecast.outcome === "claims") return 0;
  const sides = forecast.sides;
  const isTiredClaim =
    forecast.outcome === "refused" && forecast.refusal === "insufficient-stamina" && sides && !sides.defender;
  if (isTiredClaim) return 0;
  const fight = projectedFightOf(forecast)?.fight;
  if (!fight || !sides?.defender) return undefined;
  if (fight.defenderLoss === 0n) return Infinity;
  const defenders = Number(sides.defender.troops.count);
  const waiting = sides.queued.reduce((sum, { troops }) => sum + Number(troops.count), 0);
  const lost = Number(fight.attackerLoss) / Number(sides.attacker.troops.count);
  return lost * ((defenders + waiting) / Number(fight.defenderLoss));
}

const describeArmy = (turn: Turn, army: Army): string => {
  const left = turn.client.setup.store.get("ExplorerTroops", { game_id: turn.gameId, explorer_id: army.explorer_id });
  return `${wholeTroops(army.troops.count)} ${army.troops.category} ${army.troops.tier} became ${left ? wholeTroops(left.troops.count) : 0}`;
};

function describeTarget(turn: Turn, target: Target): string {
  const { store } = turn.client.setup;
  const army = store.get("ExplorerTroops", { game_id: turn.gameId, explorer_id: target.id });
  const site = store.get("Structure", { game_id: turn.gameId, entity_id: target.id });
  if (site?.owner === BigInt(turn.account.address)) return `${target.name} taken`;
  const guards = site ? (getGuardsByStructure(site, store) ?? []).map(({ troops }) => troops.count) : [];
  const left = army ? army.troops.count : guards.reduce((sum, count) => sum + count, 0n);
  return `${target.name} has ${wholeTroops(left)} troops left`;
}

const isReady = (forecast: AttackForecast | undefined): boolean =>
  forecast?.outcome === "fights" || forecast?.outcome === "claims";

const forecastBeside = (turn: Turn, army: Army, target: Target) =>
  forecastAttack(
    turn.client.setup.store,
    { game_id: turn.gameId, entity_id: army.explorer_id },
    { game_id: turn.gameId, entity_id: target.id },
    turn.second,
    { besideTarget: true },
  );

function* strikeFromTheCastle(turn: Turn): Generator<BlitzOrder> {
  const { client, account, second, gameId } = turn;
  for (const realm of turn.realms)
    for (const intruder of rivalTargets(turn).filter((target) => target.intruder)) {
      const forecast = forecastAttack(
        client.setup.store,
        { game_id: gameId, entity_id: realm.entity_id },
        { game_id: gameId, entity_id: intruder.id },
        second,
      );
      const price = fightPrice(forecast);
      const slot = forecast?.sides?.attacker.guardSlot;
      if (!isReady(forecast) || slot === undefined || price === undefined || price > turn.bot.boldness) continue;
      yield {
        kind: "strike from the castle",
        by: realm.entity_id,
        target: intruder.name,
        aftermath: () => describeTarget(turn, intruder),
        send: () =>
          client.setup.systemCalls.attack_guard_vs_explorer({
            signer: account,
            structure_id: safeInteger(realm.entity_id),
            structure_guard_slot: slot,
            explorer_id: safeInteger(intruder.id),
          }),
      };
    }
}

function* attackGoals(turn: Turn): Generator<BlitzOrder> {
  const { systemCalls, store } = turn.client.setup;
  for (const army of turn.armies) {
    const goal = turn.goals.get(army.explorer_id);
    if (!goal || journeyDistance(armyAt(turn, army), goal.at) !== 1) continue;
    if (!isReady(forecastBeside(turn, army, goal))) continue;
    const attacker = safeInteger(army.explorer_id);
    const isArmy = store.get("ExplorerTroops", { game_id: turn.gameId, explorer_id: goal.id }) !== undefined;
    yield {
      kind: "attack",
      by: army.explorer_id,
      target: goal.name,
      aftermath: () => `${describeArmy(turn, army)}; ${describeTarget(turn, goal)}`,
      send: () =>
        isArmy
          ? systemCalls.attack_explorer_vs_explorer({
              signer: turn.account,
              aggressor_id: attacker,
              defender_id: safeInteger(goal.id),
              steal_resources: [],
            })
          : systemCalls.attack_explorer_vs_guard({
              signer: turn.account,
              explorer_id: attacker,
              structure_id: safeInteger(goal.id),
            }),
    };
  }
}

function* holdPrizes(turn: Turn): Generator<BlitzOrder> {
  for (const prize of turn.prizes) {
    const at = siteAt(turn, prize);
    for (const army of turn.armies) {
      if (army === turn.siege && prize.base.category !== StructureType.Hyperstructure) continue;
      const from = armyAt(turn, army);
      const guard = guardSlotFor(turn, prize, army.troops.category as TroopType, army.troops.tier);
      const troops = wholeTroops(army.troops.count);
      const left = Math.min(Math.floor(troops / 2), guard ? guard.room : 0);
      if (!guard || journeyDistance(from, at) !== 1 || left < 1 || guard.count >= Math.floor(troops / 2)) continue;
      const direction = getDirectionBetweenAdjacentHexes(hexOf(from), hexOf(at));
      if (direction === null) continue;
      yield {
        kind: "leave a guard",
        by: army.explorer_id,
        target: `${left} troops in ${structureName(prize.base.category)} ${prize.entity_id}`,
        send: () =>
          turn.client.setup.systemCalls.explorer_guard_swap({
            signer: turn.account,
            from_explorer_id: safeInteger(army.explorer_id),
            to_structure_id: safeInteger(prize.entity_id),
            to_structure_direction: direction,
            to_guard_slot: guard.slot,
            count: multiplyByPrecision(left),
            expected_source_ends: false,
            expected_target_empty: guard.count === 0,
            expected_loadout: 0,
          }),
      };
    }
  }
}

function* guardRealms(turn: Turn): Generator<BlitzOrder> {
  const intruders = rivalTargets(turn).filter(({ intruder }) => intruder);
  for (const realm of turn.realms) {
    const structureId = safeInteger(realm.entity_id);
    const cap = armyCap(realm);
    const isThreatened = intruders.some(({ at }) => journeyDistance(at, siteAt(turn, realm)) <= THREAT_TILES);
    const stock = bestStock(turn, structureId, cap * SMALLEST_BAND, (troop, tier) =>
      Boolean(guardSlotFor(turn, realm, troop, tier)),
    );
    const guard = stock && guardSlotFor(turn, realm, stock.troop, stock.tier);
    if (!stock || !guard || guard.count >= cap * (isThreatened ? 1 : HOME_GUARD)) continue;
    const troops = payableTroops(turn, structureId, stock, Math.min(stock.count, guard.room));
    if (troops < cap * SMALLEST_BAND) continue;
    yield {
      kind: "guard the castle",
      by: realm.entity_id,
      target: describeStock({ ...stock, count: troops }),
      send: () =>
        turn.actions.addTroopsToGuard({
          structureId,
          troopType: stock.troop,
          troopTier: stock.tier,
          troopCount: troops,
          slot: guard.slot,
        }),
    };
  }
}

function* raiseLines(turn: Turn): Generator<BlitzOrder> {
  const own = troopLine(turn.bot.troop);
  const lines = [buildingLine(own.mine), buildingLine(own.camp)];
  for (const realm of turn.realms) {
    const structureId = safeInteger(realm.entity_id);
    const standing = turn.client.views.buildings(structureId);
    const raise = nextRaise(
      lines,
      realm.base.level,
      (type) => standing.filter(({ category }) => category === type).length,
    );
    const building = raise && standing.find(({ category }) => category === raise);
    if (!building || !canPay(turn, structureId, configManager.getBuildingCosts(raisedBuilding(raise)!))) continue;
    yield {
      kind: "raise a building",
      by: realm.entity_id,
      target: `${buildingName(raise, false)} to ${buildingName(raisedBuilding(raise)!, false)}`,
      send: () => turn.actions.raiseBuilding({ structureId, hex: { col: building.innerCol, row: building.innerRow } }),
    };
  }
}

export const nextRaise = (
  lines: readonly (readonly BuildingType[])[],
  castle: number,
  standing: (building: BuildingType) => number,
): BuildingType | undefined => {
  for (
    let level = 1;
    lines.every((line) => line[level] !== undefined && castle >= castleForBuilding(line[level]));
    level += 1
  ) {
    const raised = lines
      .filter((line, index) => isRaisable(lines.slice(0, index), line, level, standing))
      .toSorted((left, right) => standing(left[level]!) - standing(right[level]!))[0];
    if (raised) return raised[level - 1];
  }
  return undefined;
};

const isRaisable = (
  feeders: readonly (readonly BuildingType[])[],
  line: readonly BuildingType[],
  level: number,
  standing: (building: BuildingType) => number,
): boolean =>
  standing(line[level - 1]!) > standing(line[level]!) + 1 &&
  feeders.every((feeder) => standing(feeder[level]!) > standing(line[level]!));

function* growBases(turn: Turn): Generator<BlitzOrder> {
  for (const realm of turn.realms) {
    const structureId = safeInteger(realm.entity_id);
    const building = nextBuilding(turn, realm);
    const castle = castleCosts(realm);
    if (castle && (!building || totalOf(castle) <= totalOf(building.costs))) {
      if (!canPay(turn, structureId, castle)) continue;
      yield {
        kind: "raise the castle",
        by: realm.entity_id,
        target: `to level ${realm.base.level + 1}`,
        send: () =>
          turn.client.setup.systemCalls.upgrade_realm({ signer: turn.account, realm_entity_id: realm.entity_id }),
      };
    } else if (building && canPay(turn, structureId, building.costs)) {
      yield {
        kind: "build",
        by: realm.entity_id,
        target: buildingName(building.type, false),
        send: () =>
          turn.actions.placeBuildings({
            structureId,
            buildingType: building.type,
            hexes: [building.plot],
          }),
      };
    }
  }
}

const castleCosts = (realm: Site): Cost[] | undefined =>
  realm.base.level < configManager.getMaxLevel(StructureType.Realm)
    ? configManager.getRealmUpgradeCosts(realm.base.level + 1)
    : undefined;

function nextBuilding(turn: Turn, realm: Site) {
  const { store } = turn.client.setup;
  const structureId = safeInteger(realm.entity_id);
  const plot = openPlot(turn, realm);
  if (!plot) return undefined;
  const type = scarcestBuilding(buildingShares(turn.bot.troop, realm.base.level), (building) =>
    buildingLine(building).reduce((sum, level) => sum + getBuildingQuantity(structureId, level, store), 0),
  );
  const costs = getBuildingCosts(structureId, store, type);
  return costs && { type, plot, costs };
}

export const scarcestBuilding = (
  shares: ReadonlyMap<BuildingType, number>,
  standing: (building: BuildingType) => number,
): BuildingType =>
  [...shares]
    .map(([building, share]) => ({ building, filled: (standing(building) + 1) / share }))
    .reduce((scarcest, next) => (next.filled < scarcest.filled ? next : scarcest)).building;

function buildingShares(favourite: TroopType, level: number): ReadonlyMap<BuildingType, number> {
  const scouts = troopLine(TroopType.Paladin);
  const own = troopLine(favourite);
  const shares = new Map<BuildingType, number>([
    [BuildingType.ResourceLabor, 2],
    [scouts.mine, 1],
    [scouts.camp, 1],
    [BuildingType.ResourceWheat, 1],
    [BuildingType.ResourceFish, 1],
  ]);
  if (level === 0) return shares;
  for (const building of [own.mine, own.camp, own.camp]) shares.set(building, (shares.get(building) ?? 0) + 1);
  return shares;
}

function troopLine(troop: TroopType) {
  const resource = getTroopResourceId(troop, TroopTier.T1);
  const mine = Object.entries(BLITZ_MINE_TROOPS).find(([, trained]) => trained === resource);
  if (!mine) throw new Error(`No mine feeds ${troop}`);
  return { mine: Number(mine[0]) as BuildingType, camp: getBuildingFromResource(resource) };
}

function openPlot(turn: Turn, realm: Site): HexPosition | undefined {
  const tiles = turn.client.views.buildingTiles(safeInteger(realm.entity_id));
  const [castleCol, castleRow] = BUILDINGS_CENTER;
  return generateBuildablePositions(buildableRadius(realm.base.level)).find(
    (plot) => !(plot.col === castleCol && plot.row === castleRow) && !tiles.isHexOccupied(plot),
  );
}

function* orderTroops(turn: Turn): Generator<BlitzOrder> {
  const { store } = turn.client.setup;
  const camps = buildingLine(troopLine(turn.bot.troop).camp).slice(1);
  for (const realm of turn.realms.filter((each) => hasEveryArmy(turn, each))) {
    const structureId = safeInteger(realm.entity_id);
    for (const camp of camps) {
      const troop = getProducedResource(camp)!;
      const batches =
        getBuildingQuantity(structureId, camp, store) > 0 ? orderableBatches(turn, structureId, troop) : 0;
      const troops = batches * configManager.getRecipeOutput(troop, false)!;
      if (troops < armyCap(realm) * SMALLEST_BAND) continue;
      yield {
        kind: "order troops",
        by: realm.entity_id,
        target: `${troops} ${resourceName(troop, false)}`,
        send: () => turn.actions.orderTroops({ structureId, troop, batches }),
      };
    }
  }
}

function orderableBatches(turn: Turn, structureId: ID, troop: ResourcesIds): number {
  const running = new ResourceManager(turn.client.setup.store, structureId, turn.gameId).productionData(
    troop,
    turn.second,
  );
  if ((running?.outputRemaining ?? 0) > 0) return 0;
  const inputs = configManager.getRecipeInputs(troop, false)!;
  return Math.min(
    ...inputs.map(({ resource, amount }) => Math.floor(heldOf(turn, structureId, resource) / 2 / amount)),
  );
}

function* musterArmies(turn: Turn): Generator<BlitzOrder> {
  for (const realm of turn.realms) {
    const structureId = safeInteger(realm.entity_id);
    const armies = armiesOf(turn, realm);
    yield* reinforceArmies(turn, realm, armies);
    if (hasEveryArmy(turn, realm)) continue;
    const cap = armyCap(realm);
    const scouting = armies.some(({ troops }) => troops.category === TroopType.Paladin);
    const stock = bestStock(turn, structureId, cap * SMALLEST_BAND, (troop) =>
      isWanted(turn.bot.troop, troop, scouting),
    );
    const spawn = openSpawn(turn, realm);
    if (!stock || spawn === undefined) continue;
    const troops = payableTroops(turn, structureId, stock, Math.min(stock.count, cap));
    if (troops < cap * SMALLEST_BAND) continue;
    yield {
      kind: "field an army",
      by: realm.entity_id,
      target: describeStock({ ...stock, count: troops }),
      send: () =>
        turn.actions.createExplorerArmy({
          slot: 0,
          structureId,
          troopType: stock.troop,
          troopTier: stock.tier,
          troopCount: troops,
          spawnDirection: spawn,
        }),
    };
  }
}

const armiesOf = (turn: Turn, realm: Site): Army[] => turn.armies.filter(({ owner }) => owner === realm.entity_id);

const hasEveryArmy = (turn: Turn, realm: Site): boolean =>
  armiesOf(turn, realm).length >= realm.base.troop_max_explorer_count;

export const isWanted = (favourite: TroopType, troop: TroopType, scouting: boolean): boolean =>
  troop === favourite || troop !== TroopType.Paladin || !scouting;

function* reinforceArmies(turn: Turn, realm: Site, armies: Army[]): Generator<BlitzOrder> {
  for (const army of armies) {
    const troops = reinforcement(turn, realm, army);
    if (troops === 0 || journeyDistance(armyAt(turn, army), siteAt(turn, realm)) !== 1) continue;
    yield {
      kind: "reinforce an army",
      by: army.explorer_id,
      target: `${troops} ${army.troops.category} ${army.troops.tier}`,
      send: () =>
        turn.actions.addTroopsToExplorer({
          structureId: safeInteger(realm.entity_id),
          explorerId: safeInteger(army.explorer_id),
          troopCount: troops,
        }),
    };
  }
}

function reinforcement(turn: Turn, realm: Site, army: Army): number {
  const structureId = safeInteger(realm.entity_id);
  const held = wholeTroops(army.troops.count);
  const room = armyCap(realm) - held;
  const kind = { troop: army.troops.category as TroopType, tier: army.troops.tier };
  const stock = heldOf(turn, structureId, getTroopResourceId(kind.troop, kind.tier));
  const troops = payableTroops(turn, structureId, kind, Math.min(stock, room));
  return troops >= Math.max(armyCap(realm) * SMALLEST_BAND, held * HOME_GUARD) ? troops : 0;
}

const openSpawn = (turn: Turn, realm: Site) =>
  spawnRing(turn.client.setup.store, realm, ({ col, row }) => {
    const tile = getTileAt(turn.client.setup.store, false, col, row, turn.gameId);
    return tile?.biome ? Number(tile.occupier_id) : undefined;
  }).find(({ open }) => open)?.direction;

function* marchArmies(turn: Turn): Generator<BlitzOrder> {
  const indexes = buildArmyPathIndexes(turn.client);
  for (const army of turn.armies) {
    const explorerId = safeInteger(army.explorer_id);
    const paths = [
      ...turn.actions
        .armyPaths({
          explorerId,
          ...indexes,
          currentDefaultTick: turn.second,
          playerAddress: ContractAddress(turn.account.address),
        })
        .values(),
    ].filter(isStep);
    const march = resolveMarch(turn, army, paths);
    if (!march) continue;
    yield {
      kind: ActionPaths.getActionType(march.path) === ActionType.Move ? "march" : "explore",
      by: army.explorer_id,
      target: march.towards,
      send: () => turn.actions.moveArmy({ explorerId, path: march.path }),
    };
  }
}

const isStep = (path: ActionPath[]): boolean => {
  const action = ActionPaths.getActionType(path);
  return path.length > 1 && (action === ActionType.Move || action === ActionType.Explore);
};

function resolveMarch(turn: Turn, army: Army, paths: ActionPath[][]) {
  const goal = turn.goals.get(army.explorer_id);
  const realm = turn.realms.find(({ entity_id }) => entity_id === army.owner);
  if (realm && !goal?.intruder && reinforcement(turn, realm, army) >= wholeTroops(army.troops.count) * 0.5)
    return marchTowards(turn, army, paths, siteAt(turn, realm), "home");
  if (!goal && realm && army === turn.siege) return marchTowards(turn, army, paths, siteAt(turn, realm), "home");
  if (!goal) return marchIntoTheDark(turn, paths);
  if (journeyDistance(armyAt(turn, army), goal.at) === 1) return undefined;
  const isRested = paths.some((path) => path.length > STRIDE_TILES);
  return marchTowards(turn, army, paths, goal.at, goal.name) ?? (isRested ? marchIntoTheDark(turn, paths) : undefined);
}

function marchIntoTheDark(turn: Turn, paths: ActionPath[][]) {
  const path = pathIntoTheDark(turn, paths);
  return path && { path, towards: "the dark" };
}

function marchTowards(turn: Turn, army: Army, paths: ActionPath[][], to: Coord, towards: string) {
  const path = strideTowards(paths, armyAt(turn, army), to);
  return path && { path, towards };
}

export function strideTowards(paths: ActionPath[][], from: Coord, to: Coord): ActionPath[] | undefined {
  const distanceOf = (path: ActionPath[]) => journeyDistance(endOf(path), to);
  return paths
    .filter((path) => distanceOf(path) < journeyDistance(from, to))
    .filter(
      (path) =>
        distanceOf(path) === 1 || path.length > STRIDE_TILES || ActionPaths.getActionType(path) === ActionType.Explore,
    )
    .toSorted((left, right) => distanceOf(left) - distanceOf(right) || left.length - right.length)[0];
}

function pathIntoTheDark(turn: Turn, paths: ActionPath[][]): ActionPath[] | undefined {
  const dark = paths.filter((path) => ActionPaths.getActionType(path) === ActionType.Explore);
  if (dark.length > 0) return dark[Math.floor(Math.random() * dark.length)];
  return paths
    .toSorted((left, right) => left.length - right.length)
    .find((path) => getNeighborHexes(path.at(-1)!.hex.col, path.at(-1)!.hex.row).some((hex) => isDark(turn, hex)));
}

function isDark(turn: Turn, hex: HexPosition): boolean {
  const { store } = turn.client.setup;
  const map = blitzMapBounds(store, turn.gameId);
  return Boolean(map && insideBlitzMap(map, hex)) && !getTileAt(store, false, hex.col, hex.row, turn.gameId)?.biome;
}

function guardSlotFor(turn: Turn, site: Site, troop: TroopType, tier: TroopTier) {
  const guards = getGuardsByStructure(site, turn.client.setup.store);
  if (!guards) return undefined;
  const cap = armyCap(site);
  for (let slot = 0; slot < site.base.troop_max_guard_count; slot += 1) {
    const guard = guards.find((held) => held.slot === slot);
    const count = guard ? wholeTroops(guard.troops.count) : 0;
    if (guard && count === 0 && getGuardSlotCooldownRemaining(guard, turn.second) > 0) continue;
    if (guard && count > 0 && (guard.troops.category !== troop || guard.troops.tier !== tier)) continue;
    if (count < cap) return { slot, count, room: cap - count };
  }
  return undefined;
}

function bestStock(
  turn: Turn,
  structureId: ID,
  least: number,
  accepts: (troop: TroopType, tier: TroopTier) => boolean = () => true,
): Stock | undefined {
  return Object.values(TroopType)
    .flatMap((troop) => TROOP_TIERS.map((tier) => ({ troop, tier })))
    .filter(({ troop, tier }) => accepts(troop, tier))
    .map((kind) => ({ ...kind, count: heldOf(turn, structureId, getTroopResourceId(kind.troop, kind.tier)) }))
    .filter(({ count }) => count >= least)
    .toSorted(
      (left, right) => TROOP_TIERS.indexOf(right.tier) - TROOP_TIERS.indexOf(left.tier) || right.count - left.count,
    )[0];
}

const describeStock = ({ troop, tier, count }: Stock): string => `${count} ${troop} ${tier}`;

function payableTroops(turn: Turn, structureId: ID, { troop, tier }: Omit<Stock, "count">, wanted: number): number {
  if (wanted < 1) return 0;
  const resource = getTroopResourceId(troop, tier);
  const costs = readTroopRaiseCost(turn.client.setup.store, turn.gameId, structureId, resource, wanted, turn.second);
  if (!costs) return 0;
  const shares = costs.map(({ amount, held }) => (amount === 0n ? 1 : Number(held) / Number(amount)));
  return Math.floor(wanted * Math.min(1, ...shares));
}

const canPay = (turn: Turn, structureId: ID, costs: Cost[] | undefined): boolean =>
  costs !== undefined &&
  costs.length > 0 &&
  costs.every(({ resource, amount }) => heldOf(turn, structureId, resource) >= amount);

const heldOf = (turn: Turn, structureId: ID, resource: ResourcesIds): number =>
  wholeTroops(
    BigInt(getBalance(structureId, resource, turn.second, turn.client.setup.store, turn.gameId).balance ?? 0),
  );

const wholeTroops = (amount: bigint): number => Math.floor(divideByPrecision(Number(amount)));
const totalOf = (costs: Cost[]): number => costs.reduce((sum, { amount }) => sum + amount, 0);
const armyCap = (site: Site): number => configManager.getMaxArmySize(site.base.level, TroopTier.T1);
const endOf = (path: ActionPath[]): Coord => ({ x: path.at(-1)!.hex.col, y: path.at(-1)!.hex.row });
const hexOf = ({ x, y }: Coord): HexPosition => ({ col: x, row: y });
const armyAt = (turn: Turn, army: Army): Coord =>
  entityMapPosition(turn.client.setup.store, turn.gameId, army.explorer_id);

function siteAt(turn: Turn, site: Site): Coord {
  const at = structureMapPosition(turn.client.setup.store, site);
  if (!at) throw new Error(`Site ${site.entity_id} stands nowhere on the map`);
  return at;
}
