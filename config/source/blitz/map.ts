import { ResourcesIds, VICTORY_POINTS_MULTIPLIER } from "../../../packages/types/src/constants";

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
  findsInAShare: { Mine: 3, Camp: 3, Beasts: 1 },
  lairPile: [
    { resource: ResourcesIds.Adamantine, amount: 80 },
    { resource: ResourcesIds.Hartwood, amount: 80 },
    { resource: ResourcesIds.Dragonhide, amount: 80 },
  ],
} as const satisfies {
  edge: number;
  realms: readonly { place: BlitzPlace; armyDirection: number }[];
  emptyRealms: readonly BlitzPlace[];
  hyperstructures: readonly { place: BlitzPlace; pointsPerSecond: number }[];
  findsInAShare: Record<"Mine" | "Camp" | "Beasts", number>;
  lairPile: readonly { resource: ResourcesIds; amount: number }[];
};

const steps = ([east, northEast]: BlitzPlace, [otherEast, otherNorthEast]: BlitzPlace): number =>
  Math.max(
    Math.abs(east - otherEast),
    Math.abs(northEast - otherNorthEast),
    Math.abs(east - otherEast + northEast - otherNorthEast),
  );

export function darkTilesOfEachShare({ edge, realms, emptyRealms, hyperstructures }: typeof blitzMap): number[] {
  const castles = realms.map(({ place }) => place);
  const uncovered = new Set([...emptyRealms, ...hyperstructures.map(({ place }) => place)].map(String));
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
