import { DAYS_PER_BAG, seasonSeconds } from "../../../packages/core/src/utils/days";
import { frontierSeasonOnePreset } from "../../../config/source/frontier/season-one";
import { clockScaled, gameClockScale, seasonDayUnitSeconds } from "../../../config/source/common/season-clock";
import type { NativePreset } from "../../../config/source/common/native-preset";
import { FRONTIER_ARMIES_TICK_SECONDS } from "../../../config/source/frontier/clock";
import type { LaunchedSeason } from "./season-game";

/**
 * The season calendar: when each phase of the season runs. The operator sets each phase's start and end, and the cron tick
 * reads them. Frontier season boundaries align to army ticks.
 */
export type SeasonPhaseName = "frontier";

interface PhaseDates {
  startsAt: string;
  endsAt: string;
}

export type FrontierSeasonDates = PhaseDates & { phase: "frontier" };
export type FrontierSeasonPhase = FrontierSeasonDates & { season: number };
export type SeasonPhase = FrontierSeasonPhase;
export type AnnouncedPhase = SeasonPhase & { announcedAt: string };

export interface CalendarStore {
  list(): Promise<AnnouncedPhase[]>;
  launched(gameName: string): Promise<LaunchedSeason | null>;
  set(dates: FrontierSeasonDates, now: number): Promise<SeasonPhase>;
}

export class CalendarConflict extends Error {}

export const PHASE_END_ERROR = "A phase must end in the future";

export const assertFrontierSeason = (startsAt: number, endsAt: number) =>
  assertFrontierDates(frontierSeasonOnePreset, startsAt, endsAt);

export const assertFrontierDates = (preset: NativePreset, startsAt: number, endsAt: number) => {
  const tickMs = clockScaled(FRONTIER_ARMIES_TICK_SECONDS, gameClockScale(preset), "armies tick") * 1_000;
  if (tickMs <= 0) throw new Error("Frontier has no armies tick");
  if (!preset.race) throw new Error(`Preset ${preset.id} runs no season race`);
  if (![startsAt, endsAt].every(Number.isSafeInteger)) throw new CalendarConflict("Invalid season dates");
  if (startsAt % tickMs !== 0) throw new CalendarConflict(`A Frontier season starts on a ${tickMs / 1_000} s tick`);
  if (endsAt <= startsAt) throw new CalendarConflict("A Frontier season must end after it starts");
  if (endsAt % tickMs !== 0) throw new CalendarConflict(`A Frontier season ends on a ${tickMs / 1_000} s tick`);
  const limit = seasonSeconds(preset.race.seasonDays / DAYS_PER_BAG, seasonDayUnitSeconds(preset)) * 1_000;
  if (endsAt - startsAt > limit)
    throw new CalendarConflict(
      `Race exceeds the season day limit: from this start it ends by ${new Date(startsAt + limit).toISOString()}`,
    );
};

/** Whether the phase is running at this instant: from its start, up to but not including its end. */
export const isRunning = (phase: SeasonPhase, at: number) =>
  Date.parse(phase.startsAt) <= at && at < Date.parse(phase.endsAt);
