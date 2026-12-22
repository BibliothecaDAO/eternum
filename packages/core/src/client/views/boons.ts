import { ResourcesIds, StructureType, castleLaborScale } from "@bibliothecadao/types";
import type { NativeRows } from "../../../../../contracts/l3/world-native/schema/client.gen";
import { dayOf } from "../../utils/days";
import type { RateWindow } from "../../utils/production-output";
import { doctrineBpsOf } from "../../utils/realm-research";
import type { NativeFactResult, NativeFactStore } from "../native-fact-store";
import { seasonCalendar } from "./season-calendar";
import { readOptionalSeasonRow } from "./season-rows";

export const BOON_MODELS = ["BoonRules", "HomeAspect", "BoonDay"] as const;

export type BoonDay = Pick<NativeRows["BoonDay"], "boon" | "banes">;
export type BoonKind = BoonDay["banes"][number]["kind"];

const NO_BOON: BoonDay = { boon: null, banes: [] };

const STEP = {
  Traveller: "traveller_percent",
  Hunter: "hunter_percent",
  Worker: "worker_percent",
  Warrior: "warrior_percent",
} as const satisfies Record<BoonKind, keyof NativeRows["BoonRules"]>;

export const BOON_KINDS = Object.keys(STEP) as readonly BoonKind[];

type BoonWindow = { percent: number; start: number; end: number };

export function boonsInForce({ boon, banes }: { boon: BoonKind | null; banes: readonly { kind: BoonKind }[] }) {
  const cursed = new Set(banes.map(({ kind }) => kind));
  return {
    boon: boon !== null && !cursed.has(boon) ? boon : null,
    banes: BOON_KINDS.filter((kind) => cursed.has(kind) && kind !== boon),
  };
}

export function boonPercent(rules: NativeRows["BoonRules"], day: BoonDay, kind: BoonKind): number {
  const { boon, banes } = boonsInForce(day);
  const blessed = boon === kind;
  if (!blessed && !banes.includes(kind)) return 100;
  const step = rules[STEP[kind]];
  return blessed === (kind !== "Warrior") ? 100 + step : 100 - step;
}

export const isBanePercent = (kind: BoonKind, percent: number): boolean =>
  kind === "Warrior" ? percent > 100 : percent < 100;

export const foesSent = (troops: bigint, warriorPercent: number, precision: bigint): bigint =>
  warriorPercent === 100 ? troops : ((troops * BigInt(warriorPercent)) / 100n / precision) * precision;

export function readBoonDay(
  store: NativeFactStore,
  gameId: number,
  aspect: number,
  day: number,
): NativeFactResult<{ day: BoonDay }> {
  const row = readOptionalSeasonRow(store, "BoonDay", { game_id: gameId, aspect, day });
  return row.known ? { known: { day: row.known.row ?? NO_BOON } } : row;
}

export function readBoonPercent(
  store: NativeFactStore,
  gameId: number,
  home: number | bigint,
  day: number,
  kind: BoonKind,
): NativeFactResult<{ percent: number }> {
  const rules = readOptionalSeasonRow(store, "BoonRules", { game_id: gameId });
  if (!rules.known) return rules;
  if (!rules.known.row) return { known: { percent: 100 } };
  const membership = store.get("HomeAspect", { game_id: gameId, home });
  if (!membership) return { unknown: "MISSING_HOME_ASPECT" };
  const read = readBoonDay(store, gameId, membership.aspect, day);
  return read.known ? { known: { percent: boonPercent(rules.known.row, read.known.day, kind) } } : read;
}

export function readBoonPercentAt(
  store: NativeFactStore,
  gameId: number,
  home: number | bigint,
  timestamp: number,
  kind: BoonKind,
): number | undefined {
  const read = readBoonWindows(store, gameId, home, kind, timestamp, timestamp + 1);
  return read.known ? (read.known.windows[0]?.percent ?? 100) : undefined;
}

export const underBane = (store: NativeFactStore, gameId: number, home: number | bigint, timestamp: number): boolean =>
  BOON_KINDS.some((kind) => isBanePercent(kind, readBoonPercentAt(store, gameId, home, timestamp, kind) ?? 100));

export function readBoonWindows(
  store: NativeFactStore,
  gameId: number,
  home: number | bigint,
  kind: BoonKind,
  from: number,
  until: number,
): NativeFactResult<{ windows: BoonWindow[] }> {
  const windows: BoonWindow[] = [];
  const rules = readOptionalSeasonRow(store, "BoonRules", { game_id: gameId });
  if (!rules.known) return rules;
  if (!rules.known.row) return { known: { windows } };
  const structure = store.get("Structure", { game_id: gameId, entity_id: home });
  if (!structure) return { unknown: "MISSING_PRODUCTION_STRUCTURE" };
  if (structure.base.category !== StructureType.Realm) return { known: { windows } };
  const calendar = seasonCalendar(store, gameId);
  const end = Math.min(until, calendar.endAt);
  let cursor = Math.max(from, calendar.startMainAt);
  while (cursor < end) {
    const day = dayOf(calendar, cursor);
    if (!day) throw new Error("Boon interval is outside the season");
    const read = readBoonPercent(store, gameId, home, day.index, kind);
    if (!read.known) return read;
    const { percent } = read.known;
    if (percent !== 100) windows.push({ percent, start: cursor, end: Math.min(end, day.end) });
    cursor = day.end;
  }
  return { known: { windows } };
}

export function readWorkerRates(
  store: NativeFactStore,
  gameId: number,
  home: number | bigint,
  resource: ResourcesIds,
  runningRate: bigint,
  from: number,
  until: number,
): NativeFactResult<{ windows: RateWindow[] }> {
  const read = readBoonWindows(store, gameId, home, "Worker", from, until);
  if (!read.known) return read;
  if (read.known.windows.length === 0) return { known: { windows: [] } };
  const doctrine = doctrineBpsOf(store, gameId, home, resource);
  if (doctrine === undefined) return { unknown: "MISSING_REALM_RESEARCH" };
  const castle = resource === ResourcesIds.Labor ? castleLaborRate(store, gameId, home) : 0n;
  const scale = BigInt(store.require("GameRegistry", { game_id: gameId }).clock_scale);
  const rateAt = workerRate(runningRate / scale, castle, doctrine);
  return {
    known: {
      windows: read.known.windows.map(({ percent, start, end }) => ({ rate: rateAt(percent) * scale, start, end })),
    },
  };
}

const castleLaborRate = (store: NativeFactStore, gameId: number, home: number | bigint): bigint => {
  const { base } = store.require("Structure", { game_id: gameId, entity_id: home });
  const rule = store.require("ResourceRule", { game_id: gameId, resource_type: ResourcesIds.Labor });
  return rule.realm_rate * BigInt(castleLaborScale(base.level));
};

function workerRate(running: bigint, castle: bigint, doctrineBps: number): (percent: number) => bigint {
  const own = castle < running ? castle : running;
  const whole = 10_000n + BigInt(doctrineBps);
  const buildings = ((running - own) * 10_000n + whole - 1n) / whole;
  return (percent) => own + (buildings * BigInt(doctrineBps + percent * 100)) / 10_000n;
}
