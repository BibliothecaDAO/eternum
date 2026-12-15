import { VICTORY_POINTS_MULTIPLIER } from "../../../packages/types/src/constants";

export type BlitzPlace = readonly [east: number, northEast: number];

const size = 30;
const castleAxes: readonly BlitzPlace[] = [
  [1, 0],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [0, -1],
  [1, -1],
];
const borderLines = castleAxes.map(([east, northEast], index): BlitzPlace => {
  const [nextEast, nextNorthEast] = castleAxes[(index + 1) % castleAxes.length]!;
  return [east + nextEast, northEast + nextNorthEast];
});
const along = ([east, northEast]: BlitzPlace, steps: number): BlitzPlace => [east * steps, northEast * steps];

export const blitzMap: {
  edge: number;
  realms: readonly { place: BlitzPlace; armyDirection: number }[];
  camps: readonly BlitzPlace[];
  hyperstructures: readonly { place: BlitzPlace; pointsPerSecond: number }[];
  riftsInHundredTiles: number;
  campsInHundredTiles: number;
} = {
  edge: Math.round(size + size / 4),
  realms: castleAxes.map((axis, index) => ({
    place: along(axis, size),
    armyDirection: (index + castleAxes.length / 2) % castleAxes.length,
  })),
  camps: borderLines.map((line) => along(line, Math.round(size / 2))),
  hyperstructures: [
    { place: [0, 0], pointsPerSecond: 2 * VICTORY_POINTS_MULTIPLIER },
    ...borderLines.map((line) => ({
      place: along(line, Math.round((size * 5) / 16)),
      pointsPerSecond: VICTORY_POINTS_MULTIPLIER,
    })),
  ],
  riftsInHundredTiles: 1,
  campsInHundredTiles: 1,
};
