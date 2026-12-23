export { exploreStaminaCost, revealsAtScoutCost } from "../utils/explore-stamina";
import { readStaminaEffects } from "../client/views/stamina";
import { expeditionDepth, liveHomeArmies, readExpeditionRules } from "../utils/expeditions";
import { nativeGameModeOfFamily } from "../../../../config/source/common/native-preset-modes";
import { safeInteger } from "../utils/safe-integer";
export { SLOT_MODELS, STAMINA_MODELS } from "../client/views/stamina";
import { isPoisoned } from "../utils/boss-powers";
import { currentArmy } from "../utils/deep";
import { entityMapOccupancy } from "../utils/tile";
import {
  BuildingType,
  getProducedResource,
  StructureType,
  troopOfResource,
  troopTierIndex,
  troopTypeIndex,
  TROOP_TYPES,
  TroopTier,
  TroopType,
  type Troops,
  type StaminaEffects,
} from "@bibliothecadao/types";
import { getBuildingCount } from "../utils/packed-data";
import type { NativeFactStore } from "../client/native-fact-store";
import { armyRelicBonus, staminaRegenBoost } from "../utils/army-relics";
import { nativeFragmentConstants, nativeRuleConstants } from "../../../../contracts/l3/world-native/schema/balance.gen";
import { oathStaminaBonus } from "../utils/oaths";
import type { NativeRows } from "../../../../contracts/l3/world-native/schema/client.gen";

type TroopStaminaConfig = NativeRows["SliceRules"]["troop_stamina_config"];
export type TroopStaminaRules = TroopStaminaConfig &
  Partial<Pick<NativeRows["StaminaTierRules"], "t2_max_bonus" | "t3_max_bonus">>;

export const readTroopStaminaRules = (
  store: Pick<NativeFactStore, "require" | "get">,
  gameId: number,
): TroopStaminaRules => {
  const config = store.require("SliceRules", { game_id: gameId }).troop_stamina_config;
  const tiers = store.get("StaminaTierRules", { game_id: gameId });
  return tiers ? { ...config, t2_max_bonus: tiers.t2_max_bonus, t3_max_bonus: tiers.t3_max_bonus } : config;
};

const firstTierStaminaMax = (rules: TroopStaminaConfig, troopType: TroopType): number => {
  const maxima: Record<TroopType, TroopStaminaConfig["stamina_knight_max"]> = {
    [TroopType.Knight]: rules.stamina_knight_max,
    [TroopType.Archer]: rules.stamina_archer_max,
    [TroopType.Paladin]: rules.stamina_paladin_max,
  };
  const maximum = maxima[troopType];
  if (maximum === undefined) throw new Error("Unknown troop category");
  return Number(maximum);
};

export const troopStaminaLimits = (rules: TroopStaminaRules, troopType: TroopType, troopTier: TroopTier) => {
  const tierBonus = [0, rules.t2_max_bonus, rules.t3_max_bonus][troopTierIndex(troopTier)];
  if (tierBonus === undefined) throw new Error(`Native StaminaTierRules has no ${troopTier} bonus`);
  return {
    staminaInitial: Number(rules.stamina_initial),
    staminaMax: firstTierStaminaMax(rules, troopType) + Number(tierBonus),
  };
};

export const armyStaminaMax = (
  rules: TroopStaminaRules,
  troop: { category: TroopType; tier: TroopTier },
  { staminaLevel, oaths }: { staminaLevel: number; oaths: number },
): number => {
  const base = troopStaminaLimits(rules, troop.category, troop.tier).staminaMax;
  return base + researchStamina(staminaLevel) + oathStaminaBonus(oaths);
};

export const researchStamina = (level: number): number => nativeRuleConstants.RESEARCH_STEP_STAMINA * level;

export const armyStaminaLevel = (
  store: Pick<NativeFactStore, "requireOrAbsent">,
  gameId: number,
  explorerId: number | bigint,
): number | undefined =>
  store.requireOrAbsent("ArmyStamina", { game_id: gameId, explorer_id: explorerId }).known?.level;

export function staminaAt(troops: Troops, timestamp: number, rules: TroopStaminaRules, tickSeconds: number) {
  const staminaInitial = Number(rules.stamina_initial);
  const maximum = BigInt(troops.staminaMax ?? troopStaminaLimits(rules, troops.category, troops.tier).staminaMax);
  const bonusPerHour = troops.staminaEffects?.bonusPerHour ?? 0;
  const until = Math.max(
    troops.stamina.settled_at,
    Math.min(Math.floor(timestamp), troops.staminaEffects?.until ?? Infinity),
  );
  let bar = { ...troops.stamina, boostSecondsLeft: troops.boosts.incr_stamina_regen_seconds_left };
  const settle = (end: number, rateBps: number) => {
    bar = refillStamina(
      bar,
      troops.boosts.incr_stamina_regen_percent_num,
      Math.max(bar.settled_at, end),
      maximum,
      staminaInitial,
      rules.stamina_gain_per_tick,
      tickSeconds,
      rateBps,
      bonusPerHour,
    );
  };
  if (bar.settled_at !== 0) {
    for (const window of troops.staminaEffects?.windows ?? []) {
      const start = Math.max(bar.settled_at, window.start);
      const end = Math.min(until, window.end);
      if (start >= end) continue;
      settle(start, 10_000);
      settle(end, window.rateBps);
    }
  }
  settle(until, 10_000);
  return bar;
}

function gcd(a: bigint, b: bigint): bigint {
  while (b !== 0n) {
    const remainder = a % b;
    a = b;
    b = remainder;
  }
  return a;
}

function refillStamina(
  bar: Troops["stamina"] & { boostSecondsLeft: number },
  boostBps: number,
  now: number,
  maximum: bigint,
  initial: number,
  gain: number,
  tickSeconds: number,
  rateBps: number,
  bonusPerHour: number,
) {
  const elapsed = bar.settled_at === 0 ? 0 : now - bar.settled_at;
  const boosted = Math.min(elapsed, bar.boostSecondsLeft);
  const tick = BigInt(tickSeconds);
  const divisor = gcd(tick, 3600n);
  const tickScale = 3600n / divisor;
  const hourScale = tick / divisor;
  const denominator = tick * tickScale * 10_000n;
  const gainPerPeriod = BigInt(gain) * tickScale + BigInt(bonusPerHour) * hourScale;
  const rate = BigInt(rateBps);
  const boostedRate = (rate * BigInt(10_000 + boostBps)) / 10_000n;
  const numerator =
    BigInt(bar.remainder) + gainPerPeriod * (BigInt(elapsed - boosted) * rate + BigInt(boosted) * boostedRate);
  const total = bar.settled_at === 0 ? BigInt(initial) : bar.amount + numerator / denominator;
  return {
    amount: total >= maximum ? maximum : total,
    settled_at: now,
    remainder: total >= maximum || bar.settled_at === 0 ? 0 : Number(numerator % denominator),
    boostSecondsLeft: bar.boostSecondsLeft - boosted,
  };
}

export function affordableAt(
  troops: Troops,
  timestamp: number,
  rules: TroopStaminaRules,
  tickSeconds: number,
  cost: number,
): number | null {
  const maximum = troops.staminaMax ?? troopStaminaLimits(rules, troops.category, troops.tier).staminaMax;
  const now = Math.floor(timestamp);
  if (troops.staminaEffects && now >= troops.staminaEffects.until) return null;
  const canAfford = (second: number) => staminaAt(troops, second, rules, tickSeconds).amount >= BigInt(cost);
  if (canAfford(now)) return now;
  const gain = Number(rules.stamina_gain_per_tick);
  const bonusPerHour = troops.staminaEffects?.bonusPerHour ?? 0;
  if (cost > maximum || (gain <= 0 && bonusPerHour <= 0)) return null;
  let low = now;
  const uncappedSpan =
    gain > 0 ? Math.ceil((cost * tickSeconds) / gain) + 1 : Math.ceil((cost * 3600) / bonusPerHour) + 1;
  const lastWindowEnd = (troops.staminaEffects?.windows ?? []).reduce((end, window) => Math.max(end, window.end), 0);
  let high =
    troops.staminaEffects && Number.isFinite(troops.staminaEffects.until)
      ? troops.staminaEffects.until - 1
      : Math.max(now, troops.stamina.settled_at, lastWindowEnd) + uncappedSpan;
  if (!canAfford(high)) return null;
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (canAfford(middle)) high = middle;
    else low = middle;
  }
  return high;
}

const withoutDayLimit = (troops: Troops): Troops =>
  troops.staminaEffects ? { ...troops, staminaEffects: { ...troops.staminaEffects, until: Infinity } } : troops;

export type StaminaWaitStatus =
  | { kind: "ready"; readyAt: number; waitSeconds: number }
  | { kind: "day-ends-first"; waitSeconds: number }
  | { kind: "unreachable" };

export function staminaWaitStatus(
  troops: Troops,
  timestamp: number,
  rules: TroopStaminaRules,
  tickSeconds: number,
  cost: number,
): StaminaWaitStatus {
  const now = Math.floor(timestamp);
  const readyAt = affordableAt(troops, now, rules, tickSeconds, cost);
  if (readyAt !== null) {
    return { kind: "ready", readyAt, waitSeconds: Math.max(0, readyAt - now) };
  }
  const until = troops.staminaEffects?.until;
  if (until !== undefined && Number.isFinite(until) && until > now) {
    const unconstrained = affordableAt(withoutDayLimit(troops), now, rules, tickSeconds, cost);
    if (unconstrained !== null) {
      return {
        kind: "day-ends-first",
        waitSeconds: Math.max(0, unconstrained - now),
      };
    }
  }
  return { kind: "unreachable" };
}

export function projectedFullAt(
  troops: Troops,
  timestamp: number,
  rules: TroopStaminaRules,
  tickSeconds: number,
  maximum?: number,
): number | null {
  const target = maximum ?? troops.staminaMax ?? troopStaminaLimits(rules, troops.category, troops.tier).staminaMax;
  const now = Math.floor(timestamp);
  const effects = troops.staminaEffects;
  if (!effects || !Number.isFinite(effects.until)) {
    return affordableAt(troops, now, rules, tickSeconds, target);
  }
  if (now < effects.until) {
    return affordableAt(withoutDayLimit(troops), now, rules, tickSeconds, target);
  }
  const frozen = staminaAt(troops, now, rules, tickSeconds);
  if (frozen.amount >= BigInt(target)) return now;
  const projected: Troops = {
    ...troops,
    stamina: { amount: frozen.amount, settled_at: Math.max(now, frozen.settled_at), remainder: frozen.remainder },
    boosts: { ...troops.boosts, incr_stamina_regen_seconds_left: frozen.boostSecondsLeft },
    staminaEffects: {
      until: Infinity,
      windows: [],
      ...(effects.bonusPerHour ? { bonusPerHour: effects.bonusPerHour } : {}),
    },
  };
  return affordableAt(projected, now, rules, tickSeconds, target);
}

/** Guard and non-expedition arithmetic accepts only the inline variant. */
export function inlineTroops(troops: NativeRows["ExplorerTroops"]["troops"], rules?: NativeRows["SliceRules"]): Troops {
  if (!("Inline" in troops.stamina)) throw new Error("Army slot requires its home and current epoch");
  return {
    ...troops,
    stamina: troops.stamina.Inline,
    ...(rules && rules.day_unit_seconds !== 0
      ? {
          staminaMax: firstTierStaminaMax(rules.troop_stamina_config, troops.category),
        }
      : {}),
  };
}

/** Combat reads the same slot and skill state, plus active effects at the execution second. */
export function resolveExplorerCombatTroops(
  store: NativeFactStore,
  explorer: NativeRows["ExplorerTroops"],
  timestamp: number,
): Troops | undefined {
  const troops = resolveExplorerTroops(store, explorer, timestamp);
  if (!troops) return undefined;
  const blade = armyRelicBonus(store, explorer, "Blade", timestamp);
  const ward = armyRelicBonus(store, explorer, "Ward", timestamp);
  if (blade === undefined || ward === undefined) return undefined;
  return {
    ...troops,
    boosts: {
      ...troops.boosts,
      incr_damage_dealt_percent_num: troops.boosts.incr_damage_dealt_percent_num + blade,
      decr_damage_gotten_percent_num: troops.boosts.decr_damage_gotten_percent_num + ward,
    },
  };
}

/** The sole explorer bar resolver; an occupied slot must be present and name this explorer. */
export function resolveExplorerTroops(
  store: NativeFactStore,
  explorer: NativeRows["ExplorerTroops"],
  timestamp?: number,
): Troops | undefined {
  explorer = currentArmy(store, explorer, timestamp);
  const source = explorer.troops.stamina;
  if ("Inline" in source) return inlineTroops(explorer.troops);
  const day = store.get("ArmyDay", { game_id: explorer.game_id, explorer_id: explorer.explorer_id });
  const castle = leadsByCastle(store, explorer.game_id);
  if (!day || castle === undefined) return undefined;
  const epoch = day.day;
  const home = { game_id: explorer.game_id, entity_id: explorer.owner };
  const result = castle
    ? realmSlotRow(store, home, source.Slot)
    : slotRow(store, home, explorer.troops.category, epoch, source.Slot);
  if (result.unknown) return undefined;
  if (!result.known) throw new Error("Missing occupied army slot: unused");
  if (result.known.explorer_id !== explorer.explorer_id) throw new Error("Army slot occupant mismatch");
  const progress = store.get("ArmyProgress", { game_id: explorer.game_id, explorer_id: explorer.explorer_id });
  const rules = store.get("SliceRules", { game_id: explorer.game_id });
  const staminaLevel = armyStaminaLevel(store, explorer.game_id, explorer.explorer_id);
  if (!progress || !rules || staminaLevel === undefined) return undefined;
  const calendar = readExpeditionRules(store, explorer.game_id);
  const position = entityMapOccupancy(store, explorer.game_id, explorer.explorer_id);
  if (calendar && !position) return undefined;
  const effects = readStaminaEffects(
    store,
    explorer.game_id,
    explorer.owner,
    epoch,
    result.known.stamina.settled_at,
    calendar && position ? expeditionDepth(calendar, { y: position.row }) : 0,
    progress.oaths,
  );
  if (!effects.known) return undefined;
  const regen = staminaRegenBoost(store, explorer, result.known.stamina.settled_at);
  if (!regen) return undefined;
  return {
    ...explorer.troops,
    boosts:
      regen.incr_stamina_regen_seconds_left > 0 ? { ...explorer.troops.boosts, ...regen } : explorer.troops.boosts,
    stamina: result.known.stamina,
    staminaMax: armyStaminaMax(readTroopStaminaRules(store, explorer.game_id), explorer.troops, {
      staminaLevel,
      oaths: progress.oaths,
    }),
    staminaEffects: effects.known,
    ...("refills" in result.known ? { refillsToday: result.known.refills } : {}),
  };
}

function staminaRefillGain(maximum: number, usedToday: number): number {
  const used = BigInt(usedToday);
  const kept = BigInt(100 - nativeFragmentConstants.STAMINA_REFILL_DECAY_PERCENT);
  return Number((BigInt(maximum) * kept ** used) / 100n ** used);
}

export const nextStaminaRefill = (bar: { current: number; max: number }, usedToday: number): number =>
  Math.min(staminaRefillGain(bar.max, usedToday), bar.max - bar.current);

/**
 * An army's number among its realm's armies, the same wherever the army is shown (its dock card, its map plate): its
 * army slot, counted from one. Undefined for an army that keeps its own bar, in a game without slots.
 */
export const armyNumber = (explorer: NativeRows["ExplorerTroops"]): number | undefined =>
  "Slot" in explorer.troops.stamina ? explorer.troops.stamina.Slot + 1 : undefined;

export const realmSlotKey = (army: { game_id: number; owner: number | bigint }, slot: number) => ({
  game_id: army.game_id,
  structure_id: army.owner,
  slot,
});

export interface TroopSlot {
  slot: number;
  explorerId: bigint;
  bar: Troops["stamina"] | "full" | null;
  oaths?: number;
  effects?: StaminaEffects;
}

type Home = { game_id: number; entity_id: number | bigint };

interface ArmyCap {
  most: number;
  inUse: number;
}

export function armyCap(store: NativeFactStore, home: Home, floorSeconds?: number): ArmyCap | undefined {
  const castle = leadsByCastle(store, home.game_id);
  if (castle === undefined) return undefined;
  const most = castle ? castleCap(store, home) : totalSlots(store, home);
  if (most === undefined) return undefined;
  const inUse = liveHomeArmies(store, safeInteger(home.entity_id), home.game_id, floorSeconds).length;
  return { most, inUse };
}

const leadsByCastle = (store: NativeFactStore, gameId: number): boolean | undefined => {
  const game = store.get("GameRegistry", { game_id: gameId });
  return game && nativeGameModeOfFamily(game.family) === "frontier";
};

const homeStructure = (store: NativeFactStore, home: Home) =>
  store.get("Structure", { game_id: home.game_id, entity_id: BigInt(home.entity_id) });

const castleCap = (store: NativeFactStore, home: Home): number | undefined => {
  const structure = homeStructure(store, home);
  if (!structure) return undefined;
  if (structure.base.category !== StructureType.Realm) return 0;
  return castleArmies(store, home.game_id, structure.base.level);
};

export const castleArmies = (store: NativeFactStore, gameId: number, level: number): number | undefined => {
  const limits = store.get("SliceRules", { game_id: gameId })?.troop_limit_config;
  if (!limits) return undefined;
  const armies = [limits.settlement_armies, limits.city_armies, limits.kingdom_armies, limits.empire_armies][level];
  if (armies === undefined) throw new Error(`No army cap for castle level ${level}`);
  return Number(armies);
};

const totalSlots = (store: NativeFactStore, home: Home): number | undefined => {
  const kinds = TROOP_TYPES.map((category) => buildingSlots(store, home, category));
  return kinds.includes(undefined) ? undefined : kinds.reduce<number>((total, slots) => total + slots!, 0);
};

const buildingSlots = (store: NativeFactStore, home: Home, category: TroopType): number | undefined => {
  const structure = homeStructure(store, home);
  const limits = store.get("ArmySlotRules", { game_id: home.game_id });
  if (!structure) return undefined;
  if (structure.base.category !== StructureType.Realm) return 0;
  const result = store.requireOrAbsent("StructureBuildings", {
    game_id: home.game_id,
    entity_id: BigInt(home.entity_id),
  });
  if (!limits || !result.known) return undefined;
  const buildings = result.known;
  const counts = [buildings.packed_counts_1, buildings.packed_counts_2, buildings.packed_counts_3];
  const built = troopBuildings(category).reduce((total, building) => total + getBuildingCount(building, counts), 0);
  return Math.min(limits.most, limits.first + built);
};

export function troopSlots(
  store: NativeFactStore,
  home: Home,
  category: TroopType,
  floorSeconds?: number,
): TroopSlot[] | undefined {
  const castle = leadsByCastle(store, home.game_id);
  if (castle === undefined) return undefined;
  return castle ? realmSlots(store, home, floorSeconds) : troopSlotsOf(store, home, category, floorSeconds);
}

function realmSlots(store: NativeFactStore, home: Home, floorSeconds?: number): TroopSlot[] | undefined {
  const allowed = castleCap(store, home);
  const day = slotDay(store, home.game_id);
  if (allowed === undefined || day === undefined) return undefined;
  const slots: TroopSlot[] = [];
  for (let slot = 0; slot < allowed; slot += 1) {
    const read = realmSlotToday(store, home, slot, day, floorSeconds);
    if (!read) return undefined;
    slots.push(read);
  }
  return slots;
}

function realmSlotToday(
  store: NativeFactStore,
  home: Home,
  slot: number,
  day: bigint,
  floorSeconds?: number,
): TroopSlot | undefined {
  const result = realmSlotRow(store, home, slot);
  if (result.unknown) return undefined;
  const row = result.known;
  if (!row || row.day !== day) return { slot, explorerId: 0n, bar: "full", oaths: 0 };
  if (row.explorer_id === 0n) return emptiedSlot(store, home, slot, day, row.stamina, row.oaths);
  const dead = isDeadOfPoison(store, home.game_id, row.explorer_id, floorSeconds);
  if (dead === undefined) return undefined;
  if (!dead) return { slot, explorerId: row.explorer_id, bar: row.stamina };
  const { oaths } = store.require("ArmyProgress", { game_id: home.game_id, explorer_id: row.explorer_id });
  return emptiedSlot(store, home, slot, day, { ...row.stamina, amount: 0n, remainder: 0 }, oaths);
}

export function oathsHeldElsewhere(
  store: NativeFactStore,
  key: Pick<NativeRows["ExplorerTroops"], "game_id" | "explorer_id">,
): number {
  const army = store.get("ExplorerTroops", key);
  if (!army) return 0;
  const home = { game_id: army.game_id, entity_id: army.owner };
  const day = leadsByCastle(store, home.game_id) ? slotDay(store, home.game_id) : undefined;
  if (day === undefined) return 0;
  const placed = [...store.inGame("RealmSlot", home.game_id)]
    .filter((row) => row.structure_id === home.entity_id && row.day === day && row.explorer_id !== army.explorer_id)
    .map((row) => placeOaths(store, row));
  return [...placed, ...guardOaths(store, home, day)].reduce((held, oaths) => held | oaths, 0);
}

const placeOaths = (store: NativeFactStore, row: NativeRows["RealmSlot"]): number =>
  row.explorer_id === 0n
    ? row.oaths
    : store.require("ArmyProgress", { game_id: row.game_id, explorer_id: row.explorer_id }).oaths;

const guardOaths = (store: NativeFactStore, home: { game_id: number; entity_id: bigint }, day: bigint): number[] =>
  [...store.inGame("GarrisonSlot", home.game_id)]
    .filter(
      ({ home: holder, structure_id }) =>
        holder === home.entity_id &&
        store.get("DeepSite", { game_id: home.game_id, entity_id: structure_id })?.day === day,
    )
    .map(({ game_id, structure_id, slot }) => store.require("Guard", { game_id, structure_id, slot }).oaths);

function emptiedSlot(
  store: NativeFactStore,
  home: Home,
  slot: number,
  day: bigint,
  bar: Troops["stamina"],
  oaths: number,
): TroopSlot | undefined {
  const effects = readStaminaEffects(store, home.game_id, home.entity_id, day, bar.settled_at, 0, oaths);
  return effects.known && { slot, explorerId: 0n, bar, oaths, effects: effects.known };
}

const realmSlotRow = (store: NativeFactStore, home: Home, slot: number) =>
  store.requireOrAbsent("RealmSlot", realmSlotKey({ game_id: home.game_id, owner: BigInt(home.entity_id) }, slot));

function troopSlotsOf(
  store: NativeFactStore,
  home: Home,
  category: TroopType,
  floorSeconds?: number,
): TroopSlot[] | undefined {
  const allowed = buildingSlots(store, home, category);
  const day = slotDay(store, home.game_id);
  if (allowed === undefined || day === undefined) return undefined;
  const slots: TroopSlot[] = [];
  for (let slot = 0; slot < allowed; slot += 1) {
    const result = slotRow(store, home, category, day, slot);
    if (result.unknown) return undefined;
    if (!result.known) {
      slots.push({ slot, explorerId: 0n, bar: null });
      continue;
    }
    const dead =
      result.known.explorer_id !== 0n && isDeadOfPoison(store, home.game_id, result.known.explorer_id, floorSeconds);
    if (dead === undefined) return undefined;
    if (result.known.explorer_id !== 0n && !dead) {
      slots.push({ slot, explorerId: result.known.explorer_id, bar: result.known.stamina });
      continue;
    }
    const bar = dead ? { ...result.known.stamina, amount: 0n, remainder: 0 } : result.known.stamina;
    const effects = readStaminaEffects(store, home.game_id, home.entity_id, day, bar.settled_at, 0, 0);
    if (!effects.known) return undefined;
    slots.push({ slot, explorerId: 0n, bar, effects: effects.known });
  }
  return slots;
}

type SlotRow = Pick<NativeRows["TroopSlot"], "explorer_id" | "stamina">;

const slotRow = (
  store: NativeFactStore,
  home: { game_id: number; entity_id: number | bigint },
  category: TroopType,
  day: bigint,
  slot: number,
): { unknown: true } | { unknown?: undefined; known: SlotRow | null } => {
  const typed = store.requireOrAbsent("TroopSlot", {
    game_id: home.game_id,
    structure_id: BigInt(home.entity_id),
    category: troopTypeIndex(category),
    slot,
  });
  if (typed.unknown) return { unknown: true };
  if (typed.known) return { known: typed.known };
  const held = store.requireOrAbsent("ArmySlot", {
    game_id: home.game_id,
    structure_id: BigInt(home.entity_id),
    epoch: day,
    slot,
  });
  if (held.unknown) return { unknown: true };
  if (!held.known || held.known.explorer_id === 0n) return { known: null };
  const army = store.requireOrAbsent("ExplorerTroops", { game_id: home.game_id, explorer_id: held.known.explorer_id });
  if (army.unknown) return { unknown: true };
  return { known: army.known?.troops.category === category ? held.known : null };
};

export const freeTroopSlot = (slots: TroopSlot[]): TroopSlot | undefined =>
  slots.find((slot) => slot.explorerId === 0n);

const troopBuildings = (category: TroopType): BuildingType[] =>
  Object.values(BuildingType)
    .filter((building): building is BuildingType => typeof building === "number")
    .filter((building) => {
      const made = getProducedResource(building);
      return made !== undefined && troopOfResource(made)?.troopType === category;
    });

const slotDay = (store: NativeFactStore, gameId: number): bigint | undefined => {
  if (!readExpeditionRules(store, gameId)) return 0n;
  const scope = store.subscriptionScope();
  if (!scope.known?.expedition || scope.known.expedition.day < 0) return undefined;
  return BigInt(scope.known.expedition.day);
};

function isDeadOfPoison(
  store: NativeFactStore,
  gameId: number,
  explorerId: bigint,
  floorSeconds?: number,
): boolean | undefined {
  const key = { game_id: gameId, explorer_id: explorerId };
  if (!isPoisoned(store, key)) return false;
  const army = store.get("ExplorerTroops", key);
  if (
    !army ||
    (store.get("DeepArmy", key) && !store.get("DeepRules", { game_id: gameId })) ||
    !store.get("SliceRules", { game_id: gameId }) ||
    !store.get("ArmyDay", key) ||
    !store.get("ArmyProgress", key)
  ) {
    return undefined;
  }
  return currentArmy(store, army, floorSeconds).troops.count === 0n;
}

export function musterStamina(
  slot: TroopSlot,
  troop: { category: TroopType; tier: TroopTier },
  timestamp: number,
  rules: TroopStaminaRules,
  staminaLevel: number,
  tickSeconds: number,
): { amount: number; max: number } {
  const base = troopStaminaLimits(rules, troop.category, troop.tier);
  const staminaMax = base.staminaMax + researchStamina(staminaLevel) + oathStaminaBonus(slot.oaths ?? 0);
  if (slot.bar === "full") return { amount: staminaMax, max: staminaMax };
  if (!slot.bar) return { amount: Math.min(base.staminaInitial, staminaMax), max: staminaMax };
  const newArmy: Troops = {
    ...troop,
    count: 0n,
    stamina: { ...slot.bar, amount: BigInt(Math.min(Number(slot.bar.amount), staminaMax)) },
    staminaMax,
    ...(slot.effects ? { staminaEffects: slot.effects } : {}),
    boosts: NO_BOOSTS,
    battle_cooldown_end: 0,
  };
  const bar = staminaAt(newArmy, timestamp, rules, tickSeconds);
  return { amount: Number(bar.amount), max: staminaMax };
}

/** A newly mustered army carries no relic boosts yet. */
const NO_BOOSTS: Troops["boosts"] = {
  incr_damage_dealt_percent_num: 0,
  incr_damage_dealt_end_at: 0,
  decr_damage_gotten_percent_num: 0,
  decr_damage_gotten_end_at: 0,
  incr_stamina_regen_percent_num: 0,
  incr_stamina_regen_seconds_left: 0,
  incr_explore_reward_percent_num: 0,
  incr_explore_reward_end_at: 0,
};
