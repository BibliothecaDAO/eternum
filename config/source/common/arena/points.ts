import { VICTORY_POINTS_MULTIPLIER } from "../../../../packages/types/src/constants";
import type { ConfigPatch } from "../merge-config";

const AWARDED_POINTS_FOR_NON_HYPERSTRUCTURE_CLAIM_AGAINST_BANDITS = 500n * BigInt(VICTORY_POINTS_MULTIPLIER);
const AWARDED_POINTS_FOR_HYPERSTRUCTURE_CLAIM_AGAINST_BANDITS = 3_000n * BigInt(VICTORY_POINTS_MULTIPLIER);

export const arenaVictoryPointConfig: ConfigPatch = {
  victoryPoints: {
    pointsForHyperstructureClaimAgainstBandits: AWARDED_POINTS_FOR_HYPERSTRUCTURE_CLAIM_AGAINST_BANDITS,
    pointsForNonHyperstructureClaimAgainstBandits: AWARDED_POINTS_FOR_NON_HYPERSTRUCTURE_CLAIM_AGAINST_BANDITS,
    pointsForExploredTile: 0n,
  },
};
