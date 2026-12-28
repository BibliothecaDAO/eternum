import { RESOURCE_PRECISION } from "@bibliothecadao/types";
import { nativeAchievementConstants as rules } from "../../../../../contracts/l3/world-native/schema/balance.gen";
import type { NativeRows } from "../../../../../contracts/l3/world-native/schema/client.gen";
import type { NativeFactResult, NativeFactStore } from "../native-fact-store";

export const ACHIEVEMENT_MODELS = ["Achievement", "Renown", "RaceMember"] as const;

export const ACHIEVEMENT_PLACES = {
  realm: ["CROWN", "BUILDER", "SCHOLAR", "GARDENER", "KEEPER", "SHEPHERD", "ANGLER"],
  surface: ["FIGHTER", "OATHKEEPER", "WELL_FINDER", "TACTICIAN"],
  dark: ["EXPLORER", "CHAMPION"],
  veil: ["SLAYER", "CONQUEROR"],
  hollow: ["SEEKER", "RELIC_MASTER", "BREAKER"],
  deep: ["ARCHIVIST", "ALTAR_GUARD", "MINER", "ALLY"],
  rivals: ["RAIDER", "DUELIST", "WARLORD"],
} as const satisfies Record<string, readonly (keyof typeof rules)[]>;

export type AchievementPlace = keyof typeof ACHIEVEMENT_PLACES;
export type AchievementName = (typeof ACHIEVEMENT_PLACES)[AchievementPlace][number];

export interface AchievementStanding {
  name: AchievementName;
  count: number;
  stepsDone: number;
  steps: number[];
  next: { target: number; glory: number } | null;
}

export type AchievementCounts = ReadonlyMap<AchievementName, bigint>;

export interface BestAchievement extends AchievementStanding {
  bestIn: number | null;
}

export interface GloryStanding {
  glory: number;
  renownPercent: number;
  renownLimitPercent: number;
  places: { place: AchievementPlace; achievements: AchievementStanding[] }[];
}

const WHOLE_PERCENT = 100;
const ROW_STEPS = rules.GLORY_BY_STEPS.length;

type RealmKey = Pick<NativeRows["Structure"], "game_id" | "entity_id">;

export function readGloryStanding(store: NativeFactStore, realm: RealmKey): NativeFactResult<GloryStanding> {
  const key = { game_id: realm.game_id, entity_id: realm.entity_id };
  const member = store.requireOrAbsent("RaceMember", key);
  if (!member.known) return member;
  const renown = store.requireOrAbsent("Renown", key);
  if (!renown.known) return renown;
  const places: GloryStanding["places"] = [];
  for (const [place, names] of Object.entries(ACHIEVEMENT_PLACES) as [AchievementPlace, readonly AchievementName[]][]) {
    const achievements: AchievementStanding[] = [];
    for (const name of names) {
      const count = achievementCount(store, key, name, member.known);
      if (!count.known) return count;
      achievements.push(achievementStanding(name, count.known.raw));
    }
    places.push({ place, achievements });
  }
  return {
    known: {
      glory: Number(member.known.glory) / RESOURCE_PRECISION,
      renownPercent: renownPercent(renown.known.quests),
      renownLimitPercent: renownPercent(rules.RENOWN_QUEST_LIMIT),
      places,
    },
  };
}

function achievementCount(
  store: NativeFactStore,
  key: RealmKey,
  name: AchievementName,
  member: Pick<NativeRows["RaceMember"], "contribution">,
): NativeFactResult<{ raw: bigint }> {
  if (name === "ARCHIVIST") return { known: { raw: member.contribution } };
  const row = store.requireOrAbsent("Achievement", { ...key, achievement: rules[name] });
  return row.known ? { known: { raw: row.known.count } } : row;
}

export const achievementCountsOf = (
  rows: readonly { achievement: number; count: bigint }[],
  contribution: bigint,
): AchievementCounts => {
  const names = Object.values(ACHIEVEMENT_PLACES).flat();
  const counted = rows.flatMap(({ achievement, count }) => {
    const name = names.find((each) => rules[each] === achievement);
    return name ? [[name, count] as const] : [];
  });
  return new Map([...counted, ["ARCHIVIST", contribution]]);
};

export const bestAchievements = (
  seasons: readonly { season: number; counts: AchievementCounts }[],
): { place: AchievementPlace; achievements: BestAchievement[] }[] => {
  const inOrder = seasons.toSorted((one, other) => one.season - other.season);
  const bestOf = (name: AchievementName): BestAchievement =>
    inOrder.reduce<BestAchievement>(
      (best, { season, counts }) => {
        const standing = achievementStanding(name, counts.get(name) ?? 0n);
        if (standing.count <= best.count) return best;
        return { ...standing, bestIn: standing.stepsDone > best.stepsDone ? season : best.bestIn };
      },
      { ...achievementStanding(name, 0n), bestIn: null },
    );
  return (Object.entries(ACHIEVEMENT_PLACES) as [AchievementPlace, readonly AchievementName[]][]).map(
    ([place, names]) => ({ place, achievements: names.map(bestOf) }),
  );
};

function achievementStanding(name: AchievementName, raw: bigint): AchievementStanding {
  const targets = achievementTargets(name);
  const unit = targets[0]! >= RESOURCE_PRECISION ? RESOURCE_PRECISION : 1;
  const stepsDone = targets.filter((target) => raw >= BigInt(target)).length;
  const target = targets[stepsDone];
  return {
    name,
    count: Number(raw) / unit,
    stepsDone,
    steps: targets.map((each) => each / unit),
    next: target === undefined ? null : { target: target / unit, glory: rules.GLORY_BY_STEPS[stepsDone]! },
  };
}

export const achievementTargets = (name: AchievementName): number[] => {
  const first = (rules[name] - 1) * ROW_STEPS;
  return rules.ACHIEVEMENT_STEPS.slice(first, first + ROW_STEPS).filter((target) => target > 0);
};

const renownPercent = (quests: number): number =>
  WHOLE_PERCENT + Math.min(quests, rules.RENOWN_QUEST_LIMIT) * rules.QUEST_RENOWN_PERCENT;
