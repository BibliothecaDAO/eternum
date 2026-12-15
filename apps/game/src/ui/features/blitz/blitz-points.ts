import type { FactView } from "@/sync/fact-views";
import { BLITZ_RACE_MODELS, configManager, readBlitzRace, type BlitzRace } from "@bibliothecadao/eternum";

export const blitzRaceView: FactView<BlitzRace> = {
  models: BLITZ_RACE_MODELS,
  read: (store) => readBlitzRace(store, configManager.getActiveGameId()),
};
