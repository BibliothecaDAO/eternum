import { inlineTroops } from "../../managers/troop-stamina";
import { deepSites, layerName, TroopType } from "@bibliothecadao/types";
import { type NativeRows } from "../../../../../contracts/l3/world-native/schema/client.gen";
import { nativeRuleConstants } from "../../../../../contracts/l3/world-native/schema/balance.gen";
import type { NativeFactStore } from "../native-fact-store";
import { configManager } from "../../managers/config-manager";
import { dayAtIndex } from "../../utils/days";
import { dayOf, readExpeditionRules } from "../../utils/expeditions";
import { entityMapPosition } from "../../utils/tile";
import { deepSiteCount, latestDeepDay } from "../../utils/deep-geometry";
import { journeyDistance } from "../../utils/travel";

export interface DeepSiteView {
  gameId: number;
  id: bigint;
  kind: (typeof deepSites)[number]["id"];
  name: (typeof deepSites)[number]["name"];
  position: { x: number; y: number; alt: boolean };
  ring: number;
  settled: boolean;
  buildingPay: number;
  day: number;
  beastTroops: bigint;
  beastCategory: NativeRows["Guard"]["troops"]["category"];
  guard: NativeRows["Guard"] | undefined;
  holder: bigint;
  aspect: number;
  /** Defensive order: the highest live slot is faced next. */
  garrisons: DeepGarrison[];
}

export interface DeepGarrison {
  slot: number;
  home: bigint;
  oaths: number;
  troops: NativeRows["Guard"]["troops"];
}

const noDeep = `no ${layerName(3)} in this game` as const;

export type DeepMap =
  | { status: "none"; reason: typeof noDeep | "outside the season" }
  | { status: "syncing"; reason: string }
  | { status: "unopened"; day: number; latest: NativeRows["DeepDay"]; sites: DeepSiteView[] }
  | { status: "settling"; day: NativeRows["DeepDay"]; sites: DeepSiteView[] }
  | { status: "ready"; day: NativeRows["DeepDay"]; sites: DeepSiteView[] };

export function readDeepMap(
  store: NativeFactStore,
  now: number | undefined,
  gameId = configManager.getActiveGameId(),
): DeepMap {
  if (now === undefined) return { status: "syncing", reason: "UNKNOWN_CLOCK" };
  const scope = store.absenceKnown("DeepRules", { game_id: gameId });
  if (!scope.known) return { status: "syncing", reason: scope.unknown };
  const today = readDeepDay(store, now, gameId);
  if (!today) {
    const reason = store.get("DeepRules", { game_id: gameId }) ? "outside the season" : noDeep;
    return { status: "none", reason };
  }
  const day = store.get("DeepDay", { game_id: gameId, day: BigInt(today.index) });
  const rows = [...store.inGame("DeepSite", gameId)];
  if (rows.length < deepSiteCount(1)) throw new Error("Fewer than thirteen Deep sites on a complete snapshot");
  const latest = latestDeepDay(store, gameId);
  if (!latest) throw new Error("Missing Deep day");
  if (latest.day > BigInt(today.index)) return { status: "syncing", reason: "DEEP_DAY_AHEAD_OF_CLOCK" };
  const current = rows.filter((row) => row.day === BigInt(today.index)).length;
  if ((!day && current) || (day && current > deepSiteCount(day.size)))
    throw new Error("Deep sites disagree with the day");
  const sites = rows
    .sort((left, right) => left.ring - right.ring || Number(left.entity_id - right.entity_id))
    .map((site) => deepSiteView(store, today, site, now));
  if (!day) return { status: "unopened", day: today.index, latest, sites };
  return { status: current === deepSiteCount(day.size) ? "ready" : "settling", day, sites };
}

export function readDeepSite(
  store: NativeFactStore,
  timestamp: number,
  siteId: bigint,
  gameId = configManager.getActiveGameId(),
): DeepSiteView | undefined {
  const reading = readSiteAtClock(store, timestamp, siteId, gameId);
  return reading && deepSiteView(store, reading.today, reading.site, timestamp);
}

export function readDeepBeastTroops(
  store: NativeFactStore,
  timestamp: number,
  siteId: bigint,
  gameId = configManager.getActiveGameId(),
): bigint | undefined {
  const reading = readSiteAtClock(store, timestamp, siteId, gameId);
  return reading && todaysBeast(store, reading.today, reading.site).troops;
}

function readSiteAtClock(store: NativeFactStore, timestamp: number, siteId: bigint, gameId: number) {
  if (!store.absenceKnown("DeepRules", { game_id: gameId }).known) return undefined;
  const today = readDeepDay(store, timestamp, gameId);
  if (!today) return undefined;
  const site = store.get("DeepSite", { game_id: gameId, entity_id: siteId });
  return site && site.day <= BigInt(today.index) ? { today, site } : undefined;
}

interface DeepDay {
  rules: NativeRows["DeepRules"];
  index: number;
}

function readDeepDay(store: NativeFactStore, timestamp: number, gameId: number): DeepDay | undefined {
  const rules = store.get("DeepRules", { game_id: gameId });
  if (!rules) {
    if ([...store.inGame("DeepSite", gameId)].length) throw new Error("Deep sites are missing their preset rules");
    return undefined;
  }
  const calendar = readExpeditionRules(store, gameId);
  if (!calendar) throw new Error("Deep sites require expedition rules");
  const day = dayOf(calendar, timestamp);
  return day ? { rules, index: day.index } : undefined;
}

function deepSiteView(
  store: NativeFactStore,
  today: DeepDay,
  site: NativeRows["DeepSite"],
  timestamp: number,
): DeepSiteView {
  const kind = deepSites.find((candidate) => candidate.id === site.kind);
  if (!kind) throw new Error(`Unknown site kind ${site.kind}`);
  const gameId = site.game_id;
  const { current, guard, troops, category } = todaysBeast(store, today, site);
  return {
    gameId,
    id: site.entity_id,
    kind: kind.id,
    name: kind.name,
    position: entityMapPosition(store, gameId, site.entity_id),
    ring: site.ring,
    settled: current,
    buildingPay: sitePay(today.rules.building_pay, site.ring),
    day: today.index,
    beastTroops: troops,
    beastCategory: category,
    guard,
    holder:
      current && site.aspect !== 0
        ? (store.get("Structure", { game_id: gameId, entity_id: site.entity_id })?.owner ?? 0n)
        : 0n,
    aspect: current ? site.aspect : 0,
    garrisons: current ? readGarrisons(store, today, site, timestamp) : [],
  };
}

export function sitePay(pay: NativeRows["DeepRules"]["building_pay"], ring: number): number {
  return ring === 0 ? pay.center : pay.ring;
}

function todaysBeast(store: NativeFactStore, today: DeepDay, site: NativeRows["DeepSite"]) {
  if (site.day > BigInt(today.index)) throw new Error("Deep site is ahead of the game clock");
  const current = site.day === BigInt(today.index);
  const beast = today.rules.beasts[site.kind];
  if (!beast) throw new Error(`Site ${site.entity_id} is outside its preset rules`);
  const category = beast.bow ? TroopType.Crossbowman : TroopType.Knight;
  if (!current) return { current, guard: undefined, troops: beast.count, category };
  const key = { game_id: site.game_id, structure_id: site.entity_id, slot: 0 };
  if (site.aspect !== 0) return { current, guard: store.get("Guard", key), troops: 0n, category };
  const guard = store.get("Guard", key);
  if (!guard && !store.absenceKnown("Guard", key).known) throw new Error("Deep beast is unknown");
  return { current, guard, troops: guard?.troops.count ?? 0n, category: guard?.troops.category ?? category };
}

export { homeAspect } from "../../utils/army-opponents";

export function isBesideDeepSite(tile: { col: number; row: number; alt: boolean }, site: DeepSiteView): boolean {
  return tile.alt === site.position.alt && journeyDistance({ x: tile.col, y: tile.row }, site.position) === 1;
}

export function readDeepSiteDefender(store: NativeFactStore, site: DeepSiteView) {
  const garrison = site.garrisons[0];
  const troops = garrison?.troops ?? (site.beastTroops > 0n ? site.guard?.troops : undefined);
  if (!troops) return undefined;
  const rules = store.require("SliceRules", { game_id: site.gameId });
  return { troops: inlineTroops(troops, rules), oaths: garrison?.oaths ?? 0, guarding: garrison !== undefined };
}

function readGarrisons(
  store: NativeFactStore,
  today: DeepDay,
  site: NativeRows["DeepSite"],
  timestamp: number,
): DeepGarrison[] {
  const gameId = site.game_id;
  const slots = [...store.inGame("GarrisonSlot", gameId)].filter((row) => row.structure_id === site.entity_id);
  if (!slots.length) return [];
  const loss = garrisonLoss(store, today, gameId, timestamp);
  return slots
    .sort((left, right) => right.slot - left.slot)
    .map(({ slot, home }) => {
      if (slot >= nativeRuleConstants.DEEP_GUARD_SLOTS) throw new Error("Invalid Deep garrison slot");
      const { troops, oaths } = store.require("Guard", { game_id: gameId, structure_id: site.entity_id, slot });
      return { slot, home, oaths, troops: { ...troops, count: troops.count > loss ? troops.count - loss : 0n } };
    })
    .filter(({ troops }) => troops.count > 0n);
}

function garrisonLoss(store: NativeFactStore, today: DeepDay, gameId: number, timestamp: number): bigint {
  const paid = store.require("DeepTick", { game_id: gameId }).paid_tick;
  const interval = Number(store.require("SliceRules", { game_id: gameId }).tick_config.armies_tick_in_seconds);
  const calendar = readExpeditionRules(store, gameId);
  if (!calendar || interval <= 0) throw new Error("Deep garrisons require the tick and the calendar");
  const tick = BigInt(Math.floor(Math.min(timestamp, dayAtIndex(calendar, today.index).end) / interval));
  return tick > paid ? (tick - paid) * today.rules.loss_per_tick : 0n;
}
