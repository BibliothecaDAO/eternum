import { holdsOath, oathDeepLossPerTick } from "./oaths";
import {
  antidoteTroopsPerTick,
  deepLossForArmy,
  troopsAfterDeepTicks,
  antidoteRankAtTick,
  type ArmyRelicEffect,
} from "./army-relics";
import { deepCenter, deepMapRadius, deepMapSize, deepRingAt, isDeepTile, isOnDeepMap } from "./deep-geometry";
import { armyVenom, isPoisoned, powerEffects, venomLoss } from "./boss-powers";
import { dayAtIndex } from "./days";
import { readExpeditionRules } from "./expeditions";
import { getBlockTimestamp } from "./timestamp";
import {
  nativeReleaseConstants,
  nativeTilePackingConstants,
  type NativeRows,
} from "../../../../contracts/l3/world-native/schema/client.gen";
import { gameReleaseReached } from "./game-release";
import {
  nativeOathConstants as oathRules,
  nativeRuleConstants,
} from "../../../../contracts/l3/world-native/schema/balance.gen";
import { BiomeTypeToId, BiomeType, deepSites, type DeepSiteFamily, ResourcesIds } from "@bibliothecadao/types";
import type { NativeFactStore, ReadKeys } from "../client/native-fact-store";

export const DEEP_PAYOUT_MODELS = [
  "DeepRules",
  "DeepRing",
  "DeepDay",
  "DeepSite",
  "DeepTick",
  "GarrisonSlot",
  "Guard",
  "PowerEffects",
  "RaceResult",
  "GameRegistry",
  "SliceRules",
  "SettlementRules",
] as const;

export const deepAlliesGarrison = (store: Pick<NativeFactStore, "get">, gameId: number, kind: number): boolean =>
  gameReleaseReached(store, gameId, nativeReleaseConstants.ALLIED_GARRISONS_RELEASE) === true ||
  ["foundation", "altar"].includes(deepSiteFamily(kind));

export function deepSiteFamily(kind: number): DeepSiteFamily {
  const site = deepSites.find(({ id }) => id === kind);
  if (!site) throw new Error(`Unknown site kind ${kind}`);
  return site.family;
}

export interface DeepRates {
  guard: bigint;
  poison: bigint;
  pay: bigint;
}

export type ArmyFacts = Pick<NativeFactStore, "get" | "entityOccupancy">;

export function deepSiteRates(
  store: Pick<NativeFactStore, "get">,
  site: Pick<NativeRows["DeepSite"], "game_id" | "kind" | "ring" | "day">,
): DeepRates {
  const rules = requireDeepRules(store, site.game_id);
  if (rules.loss_per_tick > 0n) return flatRates(rules, site.kind);
  return deepRing(store, site.game_id, site.day, site.ring);
}

function flatRates(rules: NativeRows["DeepRules"], kind: number): DeepRates {
  const beast = rules.beasts[kind];
  if (!beast) throw new Error(`Site kind ${kind} is outside its preset rules`);
  const pay = { core: rules.core_per_tick, mine: rules.mine_per_tick, foundation: 0n, altar: 0n };
  return { guard: beast.count, poison: rules.loss_per_tick, pay: pay[deepSiteFamily(kind)] };
}

function deepRing(store: Pick<NativeFactStore, "get">, game_id: number, day: bigint, ring: number) {
  const size = deepSizeOn(store, game_id, day);
  const row = store.get("DeepRing", { game_id, size, ring });
  if (!row) throw new Error(`No ring ${ring} at size ${size} of the shared board`);
  return row;
}

function deepSizeOn(store: Pick<NativeFactStore, "get">, game_id: number, day: bigint): number {
  const record = store.get("DeepDay", { game_id, day });
  if (!record) throw new Error(`Day ${day} has no shared board`);
  return record.size;
}

function requireDeepRules(store: Pick<NativeFactStore, "get">, game_id: number): NativeRows["DeepRules"] {
  const rules = store.get("DeepRules", { game_id });
  if (!rules) throw new Error("The Deep requires its rules");
  return rules;
}

export function deepOuterPoison(store: Pick<NativeFactStore, "get">, game_id: number): bigint {
  const rules = requireDeepRules(store, game_id);
  if (rules.loss_per_tick > 0n) return rules.loss_per_tick;
  const outer = store.get("DeepRing", { game_id, size: 1, ring: 2 });
  if (!outer) throw new Error("The Deep has no outer ring");
  return outer.poison;
}

export function deepArmyPoison(store: ArmyFacts, { game_id, explorer_id }: ReadKeys<"ExplorerTroops">): bigint {
  const rules = requireDeepRules(store, game_id);
  if (rules.loss_per_tick > 0n) return rules.loss_per_tick;
  const tile = store.entityOccupancy(game_id, explorer_id);
  const birth = store.get("ArmyDay", { game_id, explorer_id });
  const settlement = store.get("SettlementRules", { game_id });
  if (!tile || !birth || !settlement) throw new Error("Deep poison requires the army's tile and day");
  const day = BigInt(birth.day);
  const ring = deepRingAt(settlement.spacing, rules, deepSizeOn(store, game_id, day), tile);
  return deepRing(store, game_id, day, ring).poison;
}

/** Fixed terrain is a view of the native Deep rules, without a reveal or a second tile store. */
export function deepTerrain(
  store: Pick<NativeFactStore, "get">,
  key: Pick<NativeRows["TileOpt"], "game_id" | "alt" | "col" | "row">,
): Pick<NativeRows["TileOpt"], "data"> | undefined {
  const rules = store.get("DeepRules", { game_id: key.game_id });
  if (!rules) return undefined;
  const settlement = store.get("SettlementRules", { game_id: key.game_id });
  if (!settlement) throw new Error("Deep terrain requires settlement rules");
  if (!isDeepTile(settlement.spacing, rules, key)) return undefined;
  return { data: BigInt(BiomeTypeToId[BiomeType.Underground]) * BigInt(nativeTilePackingConstants.BIOME_SCALE) };
}

export function* deepTiles(
  store: Pick<NativeFactStore, "entries" | "get" | "inGame">,
): Generator<Pick<NativeRows["TileOpt"], "game_id" | "alt" | "col" | "row">> {
  for (const [, rules] of store.entries("DeepRules")) {
    const settlement = store.get("SettlementRules", { game_id: rules.game_id });
    if (!settlement) throw new Error("Deep terrain requires settlement rules");
    const size = deepMapSize(store, rules.game_id);
    if (size === undefined) continue;
    const center = deepCenter(settlement.spacing);
    const radius = deepMapRadius(rules, size);
    for (let col = center.col - radius; col <= center.col + radius; col++) {
      for (let row = center.row - radius; row <= center.row + radius; row++) {
        const tile = { game_id: rules.game_id, alt: false, col, row };
        if (isOnDeepMap(settlement.spacing, rules, size, tile)) yield tile;
      }
    }
  }
}

/** Derived count only: persisted troops and the last charged tick remain the sole native facts. */
export function currentArmy(
  store: ArmyFacts,
  army: NativeRows["ExplorerTroops"],
  timestamp?: number,
): NativeRows["ExplorerTroops"] {
  const key = { game_id: army.game_id, explorer_id: army.explorer_id };
  const deep = store.get("DeepArmy", key);
  const venom = armyVenom(store, key);
  const lastTick = deep?.last_tick ?? venom?.venom_tick;
  if (lastTick === undefined) return army;
  const slice = store.get("SliceRules", { game_id: army.game_id });
  const birth = store.get("ArmyDay", key);
  const source = store.get("ExplorerTroops", key);
  if (!slice || !birth || !source) throw new Error("Deep attrition requires its rules and army facts");
  const calendar = readExpeditionRules(store, army.game_id);
  if (!calendar) throw new Error("Deep attrition requires expedition days");
  const end = dayAtIndex(calendar, Number(birth.day)).end;
  const interval = Number(slice.tick_config.armies_tick_in_seconds);
  if (interval <= 0) throw new Error("Invalid Deep tick rules");
  const now = timestamp ?? getBlockTimestamp().currentDefaultTick;
  const tick = BigInt(Math.floor(Math.min(now, end) / interval));
  const progress = store.get("ArmyProgress", key);
  if (!progress) throw new Error("Deep attrition requires its rules and army progress");
  const active = store.get("ArmyRelicEffect", {
    game_id: key.game_id,
    explorer_id: key.explorer_id,
    kind: "Antidote",
  });
  const count = troopsAfterDeepTicks(
    source.troops.count,
    progress.oaths,
    armyPoison(store, key),
    active,
    lastTick,
    tick,
    BigInt(interval),
  );
  return { ...source, troops: { ...source.troops, count } };
}

function armyPoison(store: ArmyFacts, key: ReadKeys<"ExplorerTroops">): bigint {
  const deep = store.get("DeepArmy", key) ? deepArmyPoison(store, key) : 0n;
  return deep + venomLoss(armyVenom(store, key)?.venom ?? 0);
}

/** The same lost troops remove their carrying capacity when the native command settles them. */
export function currentResourceWeight(
  store: ArmyFacts,
  weight: NativeRows["ResourceWeight"],
  timestamp?: number,
): NativeRows["ResourceWeight"] {
  const key = { game_id: weight.game_id, explorer_id: weight.entity_id };
  if (!isPoisoned(store, key)) return weight;
  const source = store.get("ResourceWeight", { game_id: weight.game_id, entity_id: weight.entity_id });
  const army = store.get("ExplorerTroops", key);
  const rules = store.get("SliceRules", { game_id: weight.game_id });
  if (!source || !army || !rules) throw new Error("Deep capacity requires its army and rules");
  const loss =
    (army.troops.count - currentArmy(store, army, timestamp).troops.count) *
    BigInt(rules.capacity_config.troop_capacity);
  if (loss > source.capacity) throw new Error("Deep loss exceeds troop capacity");
  return { ...source, capacity: source.capacity - loss };
}

export interface DeepPoisonBreakdown {
  baseLossPerTick: bigint;
  vitriolActive: boolean;
  afterVitriolPerTick: bigint;
  antidoteRank: number;
  antidoteReductionTroops: number;
  antidoteExpiresAt: number;
  lossPerTick: bigint;
}

export function armyDeepPoisonBreakdown(
  store: ArmyFacts,
  key: Pick<NativeRows["ArmyProgress"], "game_id" | "explorer_id">,
  timestamp?: number,
): DeepPoisonBreakdown {
  const progress = store.get("ArmyProgress", key);
  if (!progress) throw new Error("Deep attrition requires its army progress");
  const baseLossPerTick = armyPoison(store, key);
  const vitriolActive = holdsOath(progress.oaths, oathRules.VITRIOL);
  const afterVitriolPerTick = oathDeepLossPerTick(progress.oaths, baseLossPerTick);
  const now = Math.floor(timestamp ?? getBlockTimestamp().currentDefaultTick);
  const effect = store.get("ArmyRelicEffect", {
    game_id: key.game_id,
    explorer_id: key.explorer_id,
    kind: "Antidote",
  });
  const activeRank = effect && effect.rank > 0 && BigInt(now) < effect.expires_at ? effect.rank : 0;
  const antidoteReductionTroops = antidoteTroopsPerTick(activeRank);
  const lossPerTick = deepLossForArmy(progress.oaths, baseLossPerTick, activeRank);
  return {
    baseLossPerTick,
    vitriolActive,
    afterVitriolPerTick,
    antidoteRank: activeRank,
    antidoteReductionTroops,
    antidoteExpiresAt: activeRank > 0 ? Number(effect!.expires_at) : 0,
    lossPerTick,
  };
}

type DeepShare = { home: bigint; troops: bigint };
type GarrisonShare = DeepShare & { oaths: number; baseLoss: bigint; antidote?: ArmyRelicEffect };

type DeepPayoutContext = {
  calendar: NonNullable<ReturnType<typeof readExpeditionRules>>;
  interval: bigint;
  cursor: bigint;
  last: bigint;
  endTick: bigint;
  active: boolean;
};

type ActiveDeepSite = {
  day: number;
  rates: Pick<DeepRates, "poison">;
  garrisons: readonly {
    slot: number;
    home: bigint;
    oaths: number;
    troops: { count: bigint };
    antidote?: ArmyRelicEffect;
    venom: number;
  }[];
};

export function activeDeepSitePayPerMinute(
  store: Pick<NativeFactStore, "get">,
  gameId: number,
  site: ActiveDeepSite,
  home: bigint,
  amountPerTick: bigint,
  timestamp: number,
): bigint {
  if (amountPerTick <= 0n || site.garrisons.length === 0) return 0n;
  if (!store.get("DeepRules", { game_id: gameId })) return 0n;
  const context = readDeepPayoutContext(store, gameId, timestamp);
  if (!context || !context.active) return 0n;
  const nextTick = BigInt(Math.floor(timestamp)) / context.interval + 1n;
  if (nextTick > context.endTick || nextTick > siteDayEndTick(context, BigInt(site.day))) return 0n;
  const sorted = [...site.garrisons]
    .sort((left, right) => left.slot - right.slot)
    .map(({ home, troops, oaths, antidote, venom }) => ({
      home,
      troops: troops.count,
      oaths,
      baseLoss: site.rates.poison + venomLoss(venom),
      antidote,
    }));
  const surviving = drainGarrisonStep(sorted, nextTick, context.interval);
  if (!surviving.some((share) => share.home === home)) return 0n;
  const perTick = homeShareOfTick(amountPerTick, surviving, home);
  return (perTick * 60n) / context.interval;
}

export function projectedDeepResourcePayout(
  store: Pick<NativeFactStore, "get" | "inGame">,
  gameId: number,
  home: bigint,
  resourceId: ResourcesIds,
  timestamp: number,
): bigint | undefined {
  const family = deepResourceSiteFamily(resourceId);
  if (family === undefined) return 0n;
  if (!store.get("DeepRules", { game_id: gameId })) return 0n;
  const slots = [...store.inGame("GarrisonSlot", gameId)];
  const heldSites = heldSitesOfFamily(store, gameId, home, family, slots);
  if (heldSites === undefined) return undefined;
  if (heldSites.length === 0) return 0n;
  const context = readDeepPayoutContext(store, gameId, timestamp);
  if (context === undefined) return undefined;
  if (context.last <= context.cursor) return 0n;
  let total = 0n;
  for (const site of heldSites) {
    const rates = deepSiteRates(store, site);
    const garrisons = readSiteGarrisons(store, gameId, site.entity_id, slots, rates.poison);
    if (garrisons === undefined) return undefined;
    total += projectSitePayout(site, garrisons, home, rates.pay, context);
  }
  return total;
}

function deepResourceSiteFamily(resourceId: ResourcesIds): DeepSiteFamily | undefined {
  if (resourceId === ResourcesIds.Essence) return "core";
  if (resourceId === ResourcesIds.Labor) return "mine";
  return undefined;
}

function heldSitesOfFamily(
  store: Pick<NativeFactStore, "get">,
  gameId: number,
  home: bigint,
  family: DeepSiteFamily,
  slots: readonly NativeRows["GarrisonSlot"][],
): NativeRows["DeepSite"][] | undefined {
  const seen = new Set<bigint>();
  const matched: NativeRows["DeepSite"][] = [];
  for (const slot of slots) {
    if (slot.home !== home || seen.has(slot.structure_id)) continue;
    seen.add(slot.structure_id);
    const site = store.get("DeepSite", { game_id: gameId, entity_id: slot.structure_id });
    if (!site) return undefined;
    if (deepSiteFamily(site.kind) === family) matched.push(site);
  }
  return matched;
}

function readDeepPayoutContext(
  store: Pick<NativeFactStore, "get">,
  gameId: number,
  timestamp: number,
): DeepPayoutContext | undefined {
  const game = store.get("GameRegistry", { game_id: gameId });
  const slice = store.get("SliceRules", { game_id: gameId });
  const settlement = store.get("SettlementRules", { game_id: gameId });
  const deepTick = store.get("DeepTick", { game_id: gameId });
  if (!game || !slice || !settlement || !deepTick) return undefined;
  const calendar = readExpeditionRules(store, gameId);
  if (!calendar) return undefined;
  const interval = BigInt(slice.tick_config.armies_tick_in_seconds);
  if (interval <= 0n) throw new Error("Invalid Deep tick rules");
  const now = BigInt(Math.floor(timestamp));
  if (now < game.start_main_at) {
    return {
      calendar,
      interval,
      cursor: deepTick.paid_tick,
      last: deepTick.paid_tick,
      endTick: game.end_at / interval,
      active: false,
    };
  }
  const raceResult = store.get("RaceResult", { game_id: gameId });
  const endAt = raceResult ? raceResult.ended_at : game.end_at;
  const capped = now < endAt ? now : endAt;
  return {
    calendar,
    interval,
    cursor: deepTick.paid_tick,
    last: capped / interval,
    endTick: endAt / interval,
    active: !raceResult,
  };
}

function readSiteGarrisons(
  store: Pick<NativeFactStore, "get">,
  gameId: number,
  siteId: bigint,
  slots: readonly NativeRows["GarrisonSlot"][],
  baseLossPerTick: bigint,
): GarrisonShare[] | undefined {
  const siteSlots = slots.filter((row) => row.structure_id === siteId).sort((left, right) => left.slot - right.slot);
  const garrisons: GarrisonShare[] = [];
  for (const { slot, home } of siteSlots) {
    if (slot < 0 || slot >= nativeRuleConstants.DEEP_GUARD_SLOTS) throw new Error("Invalid Deep garrison slot");
    const guard = store.get("Guard", { game_id: gameId, structure_id: siteId, slot });
    if (!guard) return undefined;
    if (guard.troops.count > 0n) {
      garrisons.push({
        home,
        troops: guard.troops.count,
        oaths: guard.oaths,
        baseLoss: baseLossPerTick + venomLoss(powerEffects(store, gameId, { id: siteId, slot })?.venom ?? 0),
        antidote: guard.antidote,
      });
    }
  }
  return garrisons;
}

function siteDayEndTick(context: DeepPayoutContext, siteDay: bigint): bigint {
  return BigInt(dayAtIndex(context.calendar, Number(siteDay)).end) / context.interval;
}

function projectSitePayout(
  site: NativeRows["DeepSite"],
  garrisons: readonly GarrisonShare[],
  home: bigint,
  amountPerTick: bigint,
  context: DeepPayoutContext,
): bigint {
  if (garrisons.length === 0 || amountPerTick === 0n) return 0n;
  const dayEndTick = siteDayEndTick(context, site.day);
  const siteLast = context.last < dayEndTick ? context.last : dayEndTick;
  if (siteLast <= context.cursor) return 0n;
  let alive = garrisons;
  let owed = 0n;
  for (let tick = context.cursor + 1n; tick <= siteLast; tick++) {
    alive = drainGarrisonStep(alive, tick, context.interval);
    if (!alive.some((share) => share.home === home)) break;
    owed += homeShareOfTick(amountPerTick, alive, home);
  }
  return owed;
}

function drainGarrisonStep(garrisons: readonly GarrisonShare[], tick: bigint, interval: bigint): GarrisonShare[] {
  const alive: GarrisonShare[] = [];
  for (const garrison of garrisons) {
    const { troops, oaths, baseLoss, antidote } = garrison;
    const loss = deepLossForArmy(oaths, baseLoss, antidoteRankAtTick(antidote, tick, interval));
    if (troops > loss) alive.push({ ...garrison, troops: troops - loss });
  }
  return alive;
}

function homeShareOfTick(amount: bigint, shares: readonly DeepShare[], home: bigint): bigint {
  const payments = splitDeepPayment(amount, shares);
  let total = 0n;
  for (let index = 0; index < shares.length; index++) {
    if (shares[index]!.home === home) total += payments[index]!;
  }
  return total;
}

function splitDeepPayment(amount: bigint, shares: readonly DeepShare[]): bigint[] {
  let total = 0n;
  for (const share of shares) total += share.troops;
  let allocated = 0n;
  const bases: bigint[] = [];
  const remainders: bigint[] = [];
  for (const share of shares) {
    const weighted = amount * share.troops;
    const base = weighted / total;
    allocated += base;
    bases.push(base);
    remainders.push(weighted % total);
  }
  const remaining = amount - allocated;
  return shares.map((share, index) => {
    const remainder = remainders[index]!;
    let ahead = 0n;
    for (let other = 0; other < shares.length; other++) {
      const otherRemainder = remainders[other]!;
      const otherHome = shares[other]!.home;
      const winsTie = otherHome < share.home || (otherHome === share.home && other < index);
      if (otherRemainder > remainder || (otherRemainder === remainder && winsTie)) ahead += 1n;
    }
    return bases[index]! + (ahead < remaining ? 1n : 0n);
  });
}
