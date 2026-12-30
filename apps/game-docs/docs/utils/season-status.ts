import { isSeasonGame, sharedWords } from "@bibliothecadao/types";
import type { HeraldGameDirectoryEntry } from "../../../../packages/core/src/sync/herald-http-types";
import { pickDefaultGame } from "./dashboard-data";

type SeasonPhase = "opens" | "live" | "ended";

export interface SeasonStatus {
  readonly name: string;
  readonly phase: SeasonPhase;
  readonly startsAt: string;
  readonly endsAt: string;
}

const UTC_DATE_TIME = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "UTC",
});

const utcDateTime = (epochSeconds: number) => `${UTC_DATE_TIME.format(epochSeconds * 1_000).replace(" at", "")} UTC`;

const phaseAt = (startsAt: number, endsAt: number, nowSeconds: number): SeasonPhase =>
  nowSeconds < startsAt ? "opens" : nowSeconds < endsAt ? "live" : "ended";

export function seasonStatusOf(games: readonly HeraldGameDirectoryEntry[], nowMs: number): SeasonStatus | null {
  const season = pickDefaultGame(games.filter((game) => isSeasonGame(game.name)));
  if (!season) return null;
  const { start_main_at: startsAt, end_at: endsAt } = season.clock;
  return {
    name: season.season_number ? sharedWords.seasonName(season.season_number) : "Season",
    phase: phaseAt(startsAt, endsAt, nowMs / 1_000),
    startsAt: utcDateTime(startsAt),
    endsAt: utcDateTime(endsAt),
  };
}

export function seasonBadgeOf(status: SeasonStatus): string {
  if (status.phase === "opens") return `${status.name} · Opens ${status.startsAt}`;
  if (status.phase === "live") return `${status.name} · Live now`;
  return `${status.name} · Ended`;
}

export function seasonDatesOf(status: SeasonStatus): string {
  if (status.phase === "opens") return `Opens ${status.startsAt}, ends ${status.endsAt}`;
  if (status.phase === "live") return `Live now: opened ${status.startsAt}, ends ${status.endsAt}`;
  return `Ran ${status.startsAt} to ${status.endsAt}`;
}
