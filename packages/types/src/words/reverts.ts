import { LAYER_NAMES } from "./nouns";

export const REVERT_WORDS = {
  refused: "The game refused this action.",
  staleRelease: "The game was updated. Reload to keep playing.",
  insufficientResources: "You do not have enough resources for this.",
  tileOccupied: "That tile is taken. Pick another.",
  deepSettling: `The ${LAYER_NAMES[3]} is settling. Try again in a moment.`,
  refillsSpent: "This army has no refill left today. The refill is kept for the next game day.",
  mapEdge: "That tile is past the edge of the map. Pick one inside it.",
} as const;

export const CONTRACT_REASON_WORDS: Readonly<Record<string, string>> = {
  "stale release": REVERT_WORDS.staleRelease,
  "insufficient resource balance": REVERT_WORDS.insufficientResources,
  "movement tile occupied": REVERT_WORDS.tileOccupied,
  "Deep is settling, try again": REVERT_WORDS.deepSettling,
  "The Deep is catching up, try again in a moment": REVERT_WORDS.deepSettling,
  "no refill left today": REVERT_WORDS.refillsSpent,
  "outside expedition region": REVERT_WORDS.mapEdge,
};
