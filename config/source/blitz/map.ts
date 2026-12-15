import { ResourcesIds, VICTORY_POINTS_MULTIPLIER } from "../../../packages/types/src/constants";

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
  findsInAShare: Record<"Mine" | "Beasts", number>;
  campsInHundredTiles: number;
  lairPile: readonly { resource: ResourcesIds; amount: number }[];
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
  findsInAShare: { Mine: 3, Beasts: 1 },
  campsInHundredTiles: 1.5,
  lairPile: [
    { resource: ResourcesIds.Adamantine, amount: 80 },
    { resource: ResourcesIds.Hartwood, amount: 80 },
    { resource: ResourcesIds.Dragonhide, amount: 80 },
  ],
};

const steps = ([east, northEast]: BlitzPlace, [otherEast, otherNorthEast]: BlitzPlace): number =>
  Math.max(
    Math.abs(east - otherEast),
    Math.abs(northEast - otherNorthEast),
    Math.abs(east - otherEast + northEast - otherNorthEast),
  );

export function darkTilesOfEachShare({ edge, realms, camps, hyperstructures }: typeof blitzMap): number[] {
  const castles = realms.map(({ place }) => place);
  const uncovered = new Set([...camps, ...hyperstructures.map(({ place }) => place)].map(String));
  const dark = castles.map(() => 0);
  for (let east = -edge; east <= edge; east++)
    for (let northEast = -edge; northEast <= edge; northEast++) {
      const tile: BlitzPlace = [east, northEast];
      if (steps(tile, [0, 0]) > edge || uncovered.has(String(tile))) continue;
      const distances = castles.map((castle) => steps(tile, castle));
      const nearest = Math.min(...distances);
      const isShared = distances.filter((distance) => distance === nearest).length > 1;
      if (nearest > 1 && !isShared) dark[distances.indexOf(nearest)]! += 1;
    }
  return dark;
}
