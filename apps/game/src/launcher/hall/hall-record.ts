import {
  ACHIEVEMENT_PLACES,
  type AchievementName,
  type AchievementPlace,
  type BestAchievement,
  bestAchievements,
} from "@bibliothecadao/eternum/game-client";
import { achievementLine } from "@realms-world/identity";

import type { SeasonRecord } from "@/shell/season-tab/season-records";
import type { TrophyMetal } from "@/three/launcher/hall-trophies";
import { PAST_SEASONS, type PastSeason } from "@/three/launcher/past-seasons";

export interface HallSeasons {
  played: readonly PastSeason[];
  rank: { best: number; season: number } | null;
  glory: { most: number; season: number; allTime: number } | null;
}

export interface HallTrophy {
  place: AchievementPlace;
  metal: TrophyMetal;
  done: number;
  all: number;
  fresh: readonly AchievementName[];
  achievements: readonly BestAchievement[];
}

export interface HallRecord {
  trophies: readonly HallTrophy[];
  seasons: HallSeasons;
}

export const TROPHY_PLACES = Object.keys(ACHIEVEMENT_PLACES) as AchievementPlace[];

const metalOf = (done: number, all: number): TrophyMetal => {
  if (done === 0) return "stone";
  if (done === all) return "gold";
  return done * 2 >= all ? "silver" : "bronze";
};

const lineOf = ({ name, stepsDone }: BestAchievement): string => achievementLine(name, stepsDone);

export const freshLines = ({ achievements, fresh }: HallTrophy): string[] =>
  achievements.filter(({ name }) => fresh.includes(name)).map(lineOf);

const trophyOf = (
  { place, achievements }: Pick<HallTrophy, "place" | "achievements">,
  seen: ReadonlySet<string> | null,
): HallTrophy => {
  const done = achievements.reduce((sum, { stepsDone }) => sum + stepsDone, 0);
  const all = achievements.reduce((sum, { steps }) => sum + steps.length, 0);
  const isFresh = (each: BestAchievement) => seen !== null && each.stepsDone > 0 && !seen.has(lineOf(each));
  return {
    place,
    achievements,
    done,
    all,
    metal: metalOf(done, all),
    fresh: achievements.filter(isFresh).map(({ name }) => name),
  };
};

const seasonsOf = (seasons: readonly SeasonRecord[]): HallSeasons => {
  const ranked = seasons.flatMap(({ season, rank }) => (rank === null ? [] : [{ season, best: rank }]));
  const won = seasons.filter(({ glory }) => glory > 0);
  const [rank = null] = ranked.toSorted((one, other) => one.best - other.best || one.season - other.season);
  const [most] = won.toSorted((one, other) => other.glory - one.glory || one.season - other.season);
  return {
    rank,
    played: PAST_SEASONS.filter((past) => seasons.some(({ season }) => season === past)),
    glory: most
      ? {
          most: most.glory,
          season: most.season,
          allTime: won.reduce((sum, { glory }) => sum + glory, 0),
        }
      : null,
  };
};

export const hallRecordOf = (
  played: readonly SeasonRecord[],
  archived: readonly SeasonRecord[],
  seen: ReadonlySet<string> | null,
): HallRecord => ({
  trophies: bestAchievements(played).map((group) => trophyOf(group, seen)),
  seasons: seasonsOf([...archived, ...played]),
});
