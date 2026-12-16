import type { FactView } from "@/sync/fact-views";
import { BLITZ_RACE_MODELS, configManager, readBlitzRace, shownPoints, type BlitzRace } from "@bibliothecadao/eternum";

export const blitzRaceView: FactView<BlitzRace> = {
  models: BLITZ_RACE_MODELS,
  read: (store) => readBlitzRace(store, configManager.getActiveGameId()),
};

export const pointsToWin = (race: BlitzRace): number | null => (race.toWin === null ? null : shownPoints(race.toWin));
