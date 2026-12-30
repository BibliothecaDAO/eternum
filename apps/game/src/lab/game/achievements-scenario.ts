import { type AchievementName, nativeAchievementConstants as rules } from "@bibliothecadao/eternum/game-client";
import type { LabScenario } from "@/testing/frontier/facts";
import contracts from "../../../../../contracts/l3/world-native/schema/release-definition.json";
import { raceScenario } from "./race-scenario";

const PLAYED = {
  CROWN: 1,
  BUILDER: 12,
  SCHOLAR: 4,
  FIGHTER: 34,
  WELL_FINDER: 40,
  SLAYER: 1,
  EXPLORER: 11,
} as const satisfies Partial<Record<AchievementName, number>>;
const QUESTS_DONE = 7;

export const achievementsScenario = (): LabScenario => {
  const game = raceScenario();
  const realm = { game_id: 1, entity_id: "7" };
  const release = game.store.require("GameRelease", { game_id: 1 });
  game.store.applyFacts([
    {
      model: "GameRelease",
      key: game.store.wireKeyOf("GameRelease", release)!,
      value: { game_id: 1, release_id: contracts.release, created_release_id: contracts.release },
    },
    ...Object.entries(PLAYED).map(([name, count]) => ({
      model: "Achievement" as const,
      key: `0xa6${String(rules[name as AchievementName]).padStart(2, "0")}`,
      value: { ...realm, achievement: rules[name as AchievementName], count: String(count) },
    })),
    { model: "Renown", key: "0xa700", value: { ...realm, earned: "0", quests: QUESTS_DONE } },
  ]);
  return game;
};
