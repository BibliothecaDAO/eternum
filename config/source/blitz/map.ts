import { VICTORY_POINTS_MULTIPLIER } from "../../../packages/types/src/constants";

export type BlitzPlace = readonly [east: number, northEast: number];

export const blitzMap = {
  edge: 20,
  realms: [
    { place: [16, 0], armyDirection: 3 },
    { place: [0, 16], armyDirection: 4 },
    { place: [-16, 16], armyDirection: 5 },
    { place: [-16, 0], armyDirection: 0 },
    { place: [0, -16], armyDirection: 1 },
    { place: [16, -16], armyDirection: 2 },
  ],
  emptyRealms: [
    [8, 8],
    [-8, 16],
    [-16, 8],
    [-8, -8],
    [8, -16],
    [16, -8],
  ],
  hyperstructures: [
    { place: [0, 0], pointsPerSecond: 2 * VICTORY_POINTS_MULTIPLIER },
    { place: [5, 5], pointsPerSecond: VICTORY_POINTS_MULTIPLIER },
    { place: [-10, 5], pointsPerSecond: VICTORY_POINTS_MULTIPLIER },
    { place: [5, -10], pointsPerSecond: VICTORY_POINTS_MULTIPLIER },
  ],
} as const satisfies {
  edge: number;
  realms: readonly { place: BlitzPlace; armyDirection: number }[];
  emptyRealms: readonly BlitzPlace[];
  hyperstructures: readonly { place: BlitzPlace; pointsPerSecond: number }[];
};
