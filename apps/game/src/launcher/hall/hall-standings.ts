import {
  type AchievementName,
  type AchievementPlace,
  type AchievementStanding,
  nativeAchievementConstants as rules,
} from "@bibliothecadao/eternum/game-client";
import { RESOURCE_PRECISION } from "@bibliothecadao/types";

import type { PastSeason } from "@/three/launcher/hall-seasons";
import type { TrophyMetal } from "@/three/launcher/hall-trophies";

export type { AchievementPlace };

export interface HallAchievement extends AchievementStanding {
  bestIn: number | null;
  onlyIn: number | null;
}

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
  achievements: readonly HallAchievement[];
}

const GROUPS = {
  realm: ["CROWN", "BUILDER", "SCHOLAR", "GARDENER"],
  surface: ["FIGHTER", "OATHKEEPER", "WELL_FINDER", "TACTICIAN"],
  dark: ["EXPLORER", "CHAMPION"],
  veil: ["SLAYER", "CONQUEROR"],
  hollow: ["SEEKER", "RELIC_MASTER", "BREAKER"],
  deep: ["ARCHIVIST", "ALTAR_GUARD", "MINER", "ALLY"],
  rivals: ["RAIDER", "DUELIST", "WARLORD"],
} as const satisfies Record<AchievementPlace, readonly AchievementName[]>;

export const ACHIEVEMENT_PLACES_IN_ORDER = Object.keys(GROUPS) as AchievementPlace[];

type Steps = Readonly<Record<AchievementPlace, readonly number[]>>;
const SAMPLES = {
  new: {
    realm: [0, 0, 0, 0],
    surface: [0, 0, 0, 0],
    dark: [0, 0],
    veil: [0, 0],
    hollow: [0, 0, 0],
    deep: [0, 0, 0, 0],
    rivals: [0, 0, 0],
  },
  half: {
    realm: [2, 4, 3, 3],
    surface: [5, 4, 2, 3],
    dark: [5, 5],
    veil: [2, 0],
    hollow: [0, 0, 0],
    deep: [2, 1, 2, 0],
    rivals: [0, 0, 0],
  },
  all: {
    realm: [9, 9, 9, 9],
    surface: [9, 9, 9, 9],
    dark: [9, 9],
    veil: [9, 9],
    hollow: [9, 9, 9],
    deep: [9, 9, 9, 9],
    rivals: [9, 9, 9],
  },
} as const satisfies Record<string, Steps>;

const sampleStanding = (name: AchievementName, wanted: number): AchievementStanding => {
  const each = rules.GLORY_BY_STEPS.length;
  const first = (rules[name] - 1) * each;
  const targets = rules.ACHIEVEMENT_STEPS.slice(first, first + each).filter((target) => target > 0);
  const unit = targets[0]! >= RESOURCE_PRECISION ? RESOURCE_PRECISION : 1;
  const steps = targets.map((target) => target / unit);
  const stepsDone = Math.min(wanted, steps.length);
  const from = steps[stepsDone - 1] ?? 0;
  const target = steps[stepsDone];
  const isWhole = target === undefined || wanted === 0;
  return {
    name,
    stepsDone,
    steps,
    count: isWhole ? from : Math.floor(from + (target - from) * 0.4),
    next: target === undefined ? null : { target, glory: rules.GLORY_BY_STEPS[stepsDone]! },
  };
};

export const metalOf = (done: number, all: number): TrophyMetal => {
  if (done === 0) return "stone";
  if (done === all) return "gold";
  return done * 2 >= all ? "silver" : "bronze";
};

const trophyOf = (
  { place, achievements }: { place: AchievementPlace; achievements: readonly HallAchievement[] },
  fresh: readonly AchievementName[],
): HallTrophy => {
  const done = achievements.reduce((sum, { stepsDone }) => sum + stepsDone, 0);
  const all = achievements.reduce((sum, { steps }) => sum + steps.length, 0);
  const own = achievements.map(({ name }) => name).filter((name) => fresh.includes(name));
  return { place, achievements, done, all, metal: metalOf(done, all), fresh: own };
};

export const sampleTrophies = (asked: string | null, isPlayer: boolean): readonly HallTrophy[] => {
  const steps: Steps = isPlayer ? (SAMPLES[asked as keyof typeof SAMPLES] ?? SAMPLES.half) : SAMPLES.new;
  const fresh: AchievementName[] = asked === "fresh" ? ["SLAYER"] : [];
  const onlyIn = (name: AchievementName) => (asked === "own" && name === "CONQUEROR" ? SAMPLE_SEASONS[0] : null);
  return ACHIEVEMENT_PLACES_IN_ORDER.map((place) => {
    const achievements = GROUPS[place].map((name, at): HallAchievement => {
      const standing = sampleStanding(name, steps[place][at]!);
      const reachedIn = SAMPLE_SEASONS[fresh.includes(name) ? 1 : at % 2]!;
      return { ...standing, bestIn: standing.stepsDone > 0 ? reachedIn : null, onlyIn: onlyIn(name) };
    });
    return trophyOf({ place, achievements }, fresh);
  });
};

const SAMPLE_SEASONS = [2, 3] as const;

const NO_SEASONS: HallSeasons = { played: [], rank: null, glory: null };

export const sampleSeasons = (asked: string | null, isPlayer: boolean): HallSeasons => {
  if (!isPlayer || asked === "new") return NO_SEASONS;
  const wonIn = { 1: 1_250, 2: 2_100, 3: 2_430 };
  const allTime = Object.values(wonIn).reduce((sum, won) => sum + won, 0);
  return { played: [0, 1], rank: { best: 12, season: 0 }, glory: { most: wonIn[3], season: 3, allTime } };
};
