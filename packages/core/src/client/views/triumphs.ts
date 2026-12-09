import { nativeRaceConstants } from "../../../../../contracts/l3/world-native/schema/balance.gen";
import type { TriumphStage } from "../../sync/herald-http-types";
import type { NativeFactResult, NativeFactStore } from "../native-fact-store";
import type { ExpeditionRules } from "../../utils/expeditions";
import { dayAtIndex } from "../../utils/days";
import { readOptionalSeasonRow } from "./season-rows";

export const TRIUMPH_MODELS = ["RaceRules", "HomeAspect", "TriumphDay"] as const;

type TriumphPeriod = { start: number; end: number };

/** Recorded days use the planned calendar; a race finish clips their effect, never shifts it. */
export function readTriumphPeriod(
  store: NativeFactStore,
  gameId: number,
  home: number | bigint,
  stage: number,
  calendar: ExpeditionRules,
): NativeFactResult<{ period: TriumphPeriod | null }> {
  const membership = store.get("HomeAspect", { game_id: gameId, home });
  if (!membership) return { unknown: "MISSING_HOME_ASPECT" };
  return readAspectTriumphPeriod(store, gameId, membership.aspect, stage, calendar);
}

function readAspectTriumphPeriod(
  store: NativeFactStore,
  gameId: number,
  aspect: number,
  stage: number,
  calendar: ExpeditionRules,
): NativeFactResult<{ period: TriumphPeriod | null }> {
  const triumph = readOptionalSeasonRow(store, "TriumphDay", { game_id: gameId, aspect, stage });
  if (!triumph.known) return triumph;
  if (!triumph.known.row) return { known: { period: null } };
  const day = dayAtIndex({ ...calendar, endAt: calendar.scheduledEndAt }, Number(triumph.known.row.day));
  const end = Math.min(day.end, calendar.endAt);
  return { known: { period: day.start < end ? { start: day.start, end } : null } };
}

export const triumphActsAt = (period: TriumphPeriod | null, at: number): period is TriumphPeriod =>
  period !== null && at >= period.start && at < period.end;

export function readActiveTriumphs(
  store: NativeFactStore,
  gameId: number,
  aspect: number,
  calendar: ExpeditionRules,
  at: number,
): { stage: TriumphStage; end: number }[] {
  return TRIUMPH_STAGES.flatMap((stage) => {
    const { period } = readAspectTriumphPeriod(store, gameId, aspect, stage, calendar).known ?? { period: null };
    return triumphActsAt(period, at) ? [{ stage, end: period.end }] : [];
  });
}

const TRIUMPH_PERCENT = {
  [nativeRaceConstants.CLEAR_MIST_STAGE]: "clear_mist_percent",
  [nativeRaceConstants.SECOND_WIND_STAGE]: "second_wind_percent",
  [nativeRaceConstants.PALE_MOON_STAGE]: "pale_moon_percent",
  [nativeRaceConstants.SPOILS_STAGE]: "spoils_percent",
} as const satisfies Record<TriumphStage, string>;

export const TRIUMPH_STAGES = Object.keys(TRIUMPH_PERCENT)
  .map(Number)
  .sort((left, right) => left - right) as readonly TriumphStage[];

export type { TriumphStage };

export function triumphPercentsOf(
  rules: Record<(typeof TRIUMPH_PERCENT)[TriumphStage], number>,
): Record<TriumphStage, number> {
  return Object.fromEntries(TRIUMPH_STAGES.map((stage) => [stage, rules[TRIUMPH_PERCENT[stage]]])) as Record<
    TriumphStage,
    number
  >;
}
