import { aspects, catalogOrder, formatDate, validUnixSeconds, type AspectId } from "@bibliothecadao/types";
import { canonicalRealm } from "@bibliothecadao/eternum";
import {
  nativeRaceConstants,
  raceStageHeight,
  rankRaceStandings,
  questBonusPercents,
  spendsFragments,
  type QuestBonusPercents,
  type TriumphStage,
} from "@bibliothecadao/eternum/game-client";
import type { HeraldAspectRace } from "@bibliothecadao/eternum/game-sync";

import { isGameOver } from "@/runtime/world/directory";
import { words } from "@/ui/design-system/kit/words";
import type { RaceDeep } from "@/three/race/aspect-race-world";
import { type DayClock, dayTone } from "@/ui/features/frontier/hud/day-clock";

import { FRONTIER_SEASON } from "../../../../config/source/frontier/season";
import release from "../../../../contracts/l3/world-native/schema/release-definition.json";
import { IS_DEV_ENVIRONMENT } from "./frame/environment";
import type { SeasonPhase } from "./season-calendar";
import type { DirectoryGame } from "./herald";
import { gameKey } from "./play/play-board";
import { ARCHIVED_SEASONS, archivedSeason } from "./season-tab/archive/archive";
import { isRehearsal, seasonRealm } from "./season-pick";

export const isAccelerated = (game: Pick<DirectoryGame, "clock_scale">): boolean =>
  words.gameSpeed(game.clock_scale) !== undefined;

const seasonRealmId = (season: Pick<DirectoryGame, "player_state"> | null | undefined): number | null =>
  (season ? seasonRealm(season)?.realm_id : undefined) ?? season?.player_state?.held_realm_id ?? null;

/**
 * Frontier's seasons that have ended, the last to end first: those the directory still lists until they settle, the
 * settled ones in the history, and the archived ones whose shard is gone. A season named twice is the directory's,
 * else the history's.
 */
export const endedSeasons = (listed: readonly DirectoryGame[], settled: readonly DirectoryGame[]): DirectoryGame[] => {
  const byGame = new Map([...ARCHIVED_SEASONS, ...settled, ...listed].map((game) => [gameKey(game), game]));
  return [...byGame.values()]
    .filter((game) => game.mode === "frontier" && !isRehearsal(game) && isGameOver(game))
    .toSorted((a, b) => b.clock.end_at - a.clock.end_at || a.game_id - b.game_id);
};

/**
 * Frontier's day as the directory serves it (day_index, day_ends_at, next_day_length): one-based as the player counts
 * it, when today ends, the time left and tomorrow's length. A field the directory does not serve (an older Herald, no
 * day under way) stays undefined and draws as a dash, as does a day whose end has passed until the directory reads
 * again. Today's start is not served, so the dial's share of today stays unknown.
 */
export const directoryDay = (
  season: Pick<DirectoryGame, "day_index" | "day_ends_at" | "next_day_length">,
  now: number,
): DayClock => {
  const endsAt = season.day_ends_at ?? undefined;
  const current = endsAt !== undefined && endsAt > now;
  const secondsLeft = current ? endsAt - now : undefined;
  return {
    day: current && season.day_index != null ? season.day_index + 1 : undefined,
    endsAt: current ? endsAt : undefined,
    secondsLeft,
    tomorrowSeconds: current ? (season.next_day_length ?? undefined) : undefined,
    shareLeft: undefined,
    tone: secondsLeft === undefined ? "calm" : dayTone(secondsLeft),
  };
};

export const seasonTitle = (
  season: Pick<DirectoryGame, "season_number" | "chainId" | "game_id" | "name" | "clock_scale">,
): string => {
  const archived = archivedSeason({ chainId: season.chainId, gameId: season.game_id });
  if (archived?.name) return archived.name;
  if (isRehearsal(season)) return isAccelerated(season) ? words.play.rehearsal : words.play.finalTestnet;
  return season.season_number != null ? words.seasonNamed(season.season_number) : words.seasonWord;
};

/** An ended season and the day it ended, "Playtest · Ended 31 Oct". */
export const seasonEnded = (season: DirectoryGame): string => {
  const title = seasonTitle(season);
  return validUnixSeconds(season.clock.end_at) === null
    ? title
    : `${title} · ${words.play.ended} ${formatDate(season.clock.end_at)}`;
};

export const SEASON_SPENDS_FRAGMENTS =
  IS_DEV_ENVIRONMENT || spendsFragments({ command_mask: BigInt(release.definition.rules.command_mask) });

const SEASON_DAYS = Number(release.definition.economy.race.Some.season_days);
export const SEASON_DEEP: RaceDeep = {
  spacing: release.definition.settlement.spacing,
  ...release.definition.economy.deep.Some,
};
export const RACE_STAGE_COUNT = nativeRaceConstants.STAGE_COUNT;

export const questBonusOf = (
  game: Pick<DirectoryGame, "quest_bonus_percent"> | null | undefined,
): QuestBonusPercents | null =>
  typeof game?.quest_bonus_percent === "number" ? questBonusPercents(game.quest_bonus_percent) : null;

export const seasonDaysOf = (game: Pick<DirectoryGame, "aspect_race"> | null | undefined): number | null =>
  game?.aspect_race?.season_days ?? null;

export const seasonDayLabel = (day: number | undefined, seasonDays: number | null): string | null =>
  day === undefined
    ? null
    : seasonDays !== null
      ? words.dayOfSeason(String(day), String(seasonDays))
      : `${words.day} ${day}`;

const TRIUMPH_ENTRIES = Object.entries(words.aspectPage.triumph).map(([stage, name]) => ({
  stage: Number(stage) as TriumphStage,
  name,
}));

const RACE_TRIUMPHS: readonly { stage: TriumphStage; name: string }[] = Array.from(
  { length: RACE_STAGE_COUNT - 1 },
  (_, index) => {
    const stage = index + 1;
    const entry = TRIUMPH_ENTRIES.find((item) => item.stage === stage);
    if (!entry) throw new Error(`Missing Triumph name for stage ${stage}`);
    return entry;
  },
);

export const stageTriumphsOf = (
  race: Pick<HeraldAspectRace, "finish_height" | "triumph_percents">,
): { stage: TriumphStage; name: string; height: number; rule: string | null }[] => {
  const stageHeight = raceStageHeight(race.finish_height);
  return RACE_TRIUMPHS.map(({ stage, name }) => {
    const percent = race.triumph_percents?.[stage];
    return {
      stage,
      name,
      height: stage * stageHeight,
      rule: percent === undefined ? null : words.dayBanner.triumphRule[stage](percent),
    };
  });
};

if (TRIUMPH_ENTRIES.length !== RACE_TRIUMPHS.length) {
  throw new Error(`Expected ${RACE_TRIUMPHS.length} Triumph names, found ${TRIUMPH_ENTRIES.length}`);
}

export type AspectRaceStanding = {
  id: AspectId;
  name: string;
  rank: number;
  height: number;
  stage: number;
  finished: boolean;
  members: number | null;
};

export const aspectRaceStandings = (
  race: HeraldAspectRace,
  members: Readonly<Record<AspectId, number>> | null,
): {
  finishHeight: number;
  stageHeight: number;
  standings: AspectRaceStanding[];
  byAspect: Record<AspectId, AspectRaceStanding>;
  winner: AspectRaceStanding | null;
} => {
  if (members === null && import.meta.env.DEV) console.error("aspect_race_without_members");
  const finishHeight = race.finish_height;
  const stageHeight = raceStageHeight(finishHeight);
  const standings: AspectRaceStanding[] = rankRaceStandings(
    aspects.map((aspect) => ({
      aspect: aspect.id,
      name: aspect.name,
      height: race.heights[aspect.id],
    })),
    stageHeight,
  ).map((row) => ({
    id: row.aspect,
    name: row.name,
    rank: row.rank,
    height: row.height,
    stage: row.stage,
    finished: row.finished,
    members: members?.[row.aspect] ?? null,
  }));
  const byAspect = Object.fromEntries(standings.map((row) => [row.id, row])) as Record<AspectId, AspectRaceStanding>;
  const winner = standings.find((row) => row.finished) ?? null;
  return { finishHeight, stageHeight, standings, byAspect, winner };
};

export const realmHomeOf = (realmId: number) => {
  const realm = canonicalRealm(realmId);
  const order = realm.order !== 0 ? catalogOrder(realm.order) : null;
  const aspect: AspectId | null = order?.aspect ?? null;
  return { realm, order, aspect };
};

export const seasonPlayerHome = (season: Pick<DirectoryGame, "player_state"> | null | undefined) => {
  const realmId = seasonRealmId(season);
  if (realmId === null) return { realmId: null, name: null, order: null, aspect: null };
  const { realm, order, aspect } = realmHomeOf(realmId);
  const settled = season ? seasonRealm(season) : null;
  return { realmId, name: settled ? settled.name : realm.name, order, aspect };
};

export const seasonPlayerAspect = (season: Pick<DirectoryGame, "player_state"> | null | undefined): AspectId | null =>
  seasonPlayerHome(season).aspect;

export type SeasonOpening = { season: number; startsAt: number; seasonDays: number | null };

export const seasonOpening = (phases: readonly SeasonPhase[], now: number): SeasonOpening | null => {
  const frontier = phases.find((phase) => phase.phase === "frontier");
  if (frontier?.phase !== "frontier") return null;
  const startsAt = Date.parse(frontier.startsAt) / 1000;
  if (!(startsAt > now)) return null;
  return {
    season: frontier.season,
    startsAt,
    seasonDays: frontier.season === FRONTIER_SEASON ? SEASON_DAYS : null,
  };
};
