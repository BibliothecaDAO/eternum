import { configManager } from "@bibliothecadao/eternum";

import { useSeasonEndingStore } from "@/hooks/store/use-season-ending-store";

export type EndingLand = "hidden" | "held" | "breaking" | "clear";

const LAND_OF_PHASE = {
  playing: "hidden",
  mistHolds: "held",
  mistBreaks: "breaking",
  lineAlone: "clear",
  over: "clear",
} as const;

export const observeEndingLand = (view: { mistCanBreak: boolean; landIsReady: boolean }): EndingLand => {
  const won = configManager.raceWinner() !== null && configManager.isGameOver();
  useSeasonEndingStore.getState().observe(configManager.getActiveGameId(), won, view);
  return LAND_OF_PHASE[useSeasonEndingStore.getState().phase];
};
