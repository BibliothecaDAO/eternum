import { VICTORY_POINTS_MULTIPLIER } from "../../../packages/types/src/constants";

export type BlitzPlace = readonly [east: number, northEast: number];

export const blitzMap = {
  edge: 24,
  realms: [
    { place: [-13, -8], armyDirection: 0 },
    { place: [3, -21], armyDirection: 2 },
    { place: [18, -21], armyDirection: 2 },
    { place: [21, -8], armyDirection: 3 },
    { place: [13, 8], armyDirection: 3 },
    { place: [-3, 21], armyDirection: 5 },
    { place: [-18, 21], armyDirection: 5 },
    { place: [-21, 8], armyDirection: 0 },
  ],
  emptyRealms: [
    [-5, -15],
    [10, -20],
    [20, -15],
    [20, 0],
    [5, 15],
    [-10, 20],
    [-20, 15],
    [-20, 0],
  ],
  hyperstructures: [
    { place: [0, 0], pointsPerSecond: 2 * VICTORY_POINTS_MULTIPLIER },
    { place: [-12, 10], pointsPerSecond: VICTORY_POINTS_MULTIPLIER },
    { place: [-2, -10], pointsPerSecond: VICTORY_POINTS_MULTIPLIER },
    { place: [12, -10], pointsPerSecond: VICTORY_POINTS_MULTIPLIER },
    { place: [2, 10], pointsPerSecond: VICTORY_POINTS_MULTIPLIER },
  ],
} as const satisfies {
  edge: number;
  realms: readonly { place: BlitzPlace; armyDirection: number }[];
  emptyRealms: readonly BlitzPlace[];
  hyperstructures: readonly { place: BlitzPlace; pointsPerSecond: number }[];
};
