import { sharedWords } from "./table";

const REVERT = sharedWords.revert;

export const CONTRACT_REASON_WORDS: Readonly<Record<string, string>> = {
  "stale release": REVERT.staleRelease,
  "insufficient resource balance": REVERT.insufficientResources,
  "movement tile occupied": REVERT.tileOccupied,
  "Deep is settling, try again": REVERT.deepSettling,
  "The Deep is catching up, try again in a moment": REVERT.deepSettling,
  "no refill left today": REVERT.refillsSpent,
  "outside expedition region": REVERT.mapEdge,
  "edge of the map": REVERT.mapEdge,
};
