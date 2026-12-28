import { writeFileSync } from "node:fs";
import {
  BUILDINGS_CENTER,
  BuildingType,
  getHexDistance,
  getProducedResource,
  type HexPosition,
} from "@bibliothecadao/types";
import { nativeResearchConstants as neighbour } from "../schema/balance.gen";
import { seasonOneReleaseDefinition } from "../../../../config/deployer/clean/config/native-preset";

const { structures, resources } = seasonOneReleaseDefinition();
const board = structures.board.unwrap() as { workshop_rate: bigint; output_step_bps: number };
const gains = structures.nature_rules.unwrap()!.gains;
const reach = structures.place_rules.unwrap()!;
const pets = structures.pet_rules.unwrap()!;
const producers = [...new Set(gains.map(({ building }) => building))];
type Around = { near: number[]; far: number[] };
const spots: [number[], number[]][] = [
  [[0], []],
  [[], [0]],
  [[400], [0]],
  [[200, 600], []],
  [[], [0, 200, 800]],
  [
    [0, 200, 400, 600, 800, 1200],
    [1200, 1000, 800, 600, 400, 200, 0, 0, 200, 400, 600, 800],
  ],
];
const levels = [0, 3, 12];
const collectionOf = (kinds: number): number =>
  kinds * pets.kind_bps + Math.min(5, Math.floor(kinds / 3)) * pets.family_bps;
const collections = [0, 16].map(collectionOf);

const baseRate = (building: BuildingType): bigint =>
  building === BuildingType.ResourceLabor
    ? board.workshop_rate
    : resources.resources.find(({ resource_type }) => resource_type === getProducedResource(building))!.realm_rate;
const share = (rate: bigint, bps: number): bigint => (rate * BigInt(bps)) / 10_000n;
const gainOf = (place: number, building: number): number =>
  gains.find((gain) => gain.place === place && gain.building === building)?.gain_bps ?? 0;
const part = (value: number, bps: number): number => Math.floor((value * bps) / 10_000);
const bestFirst = (values: number[]): number[] => values.toSorted((one, other) => other - one);
const gainOfPlaces = ({ near, far }: Around): number => {
  let copy = 10_000;
  let gain = 0;
  const add = (strength: number, weight: number) => {
    gain += part(strength, weight);
    copy = part(copy, reach.copy_bps);
  };
  for (const strength of bestFirst(near)) add(strength, copy);
  for (const strength of bestFirst(far)) add(strength, part(copy, reach.far_bps));
  return gain;
};

const output = (building: BuildingType, level: number, collection: number, places: Around[]): bigint => {
  const base = baseRate(building);
  return places.reduce(
    (rate, around) => rate + share(base, gainOfPlaces(around)),
    base + share(base, level * board.output_step_bps) + share(base, collection),
  );
};

const placesOf = (place: number, building: number, near: number[], far: number[]): Around => {
  const strengths = (spots: number[]) => spots.map((spot) => gainOf(place, building) + spot);
  return { near: strengths(near), far: strengths(far) };
};

const cases = producers.flatMap((building) => {
  const helping = gains.filter((gain) => gain.building === building).map(({ place }) => place);
  const surroundings: Around[][] = [
    [],
    ...helping.flatMap((place) => spots.map(([near, far]) => [placesOf(place, building, near, far)])),
    helping.map((place) => placesOf(place, building, [200], [0, 400])),
  ];
  return levels.flatMap((level) =>
    collections.flatMap((collection) =>
      surroundings.map((places) => [
        building,
        level,
        collection,
        places.length,
        ...places.flatMap(({ near, far }) => [near.length, ...near, far.length, ...far]),
        output(building, level, collection, places),
      ]),
    ),
  );
});
writeFileSync(
  new URL("../tests/fixtures/building-output.txt", import.meta.url),
  [cases.length, ...cases.flat()].join("\n") + "\n",
);

type BoardPlot = HexPosition & { category: number; fill: number };

const CASTLE: HexPosition = { col: BUILDINGS_CENTER[0]!, row: BUILDINGS_CENTER[1]! };
const plotsWithin = (radius: number): HexPosition[] => {
  const across = Array.from({ length: 2 * radius + 1 }, (_, index) => index - radius);
  return across
    .flatMap((down) => across.map((right) => ({ col: CASTLE.col + right, row: CASTLE.row + down })))
    .filter((plot) => getHexDistance(CASTLE, plot) >= 1 && getHexDistance(CASTLE, plot) <= radius);
};
const besides = (plot: HexPosition): HexPosition[] =>
  [-1, 0, 1]
    .flatMap((down) => [-1, 0, 1].map((right) => ({ col: plot.col + right, row: plot.row + down })))
    .filter((other) => getHexDistance(plot, other) === 1);
const neighbourAt = (board: BoardPlot[], level: number, plot: HexPosition): number | undefined => {
  const fromCastle = getHexDistance(CASTLE, plot);
  if (fromCastle === 0) return neighbour.CASTLE_NEIGHBOUR;
  if (fromCastle > level + 1) return neighbour.EDGE_NEIGHBOUR;
  return board.find(({ col, row }) => col === plot.col && row === plot.row)?.category;
};
const spotOf = (board: BoardPlot[], level: number, plot: BoardPlot): number => {
  const steps = besides(plot).flatMap((beside) =>
    reach.likings
      .filter((row) => row.place === plot.category && row.neighbour === neighbourAt(board, level, beside))
      .map((row) => (row.liked ? row.step_bps : -row.step_bps)),
  );
  return Math.max(
    0,
    steps.reduce((sum, step) => sum + step, 0),
  );
};
const joinedTo = (board: BoardPlot[], plot: BoardPlot): BoardPlot[] => {
  const joined = [plot];
  for (const from of joined)
    joined.push(
      ...board.filter(
        (other) => other.category === plot.category && getHexDistance(from, other) === 1 && !joined.includes(other),
      ),
    );
  return joined;
};
const grownOf = (board: BoardPlot[], plot: BoardPlot): number => {
  if (!reach.growing.includes(plot.category)) return 0;
  const joined = joinedTo(board, plot);
  const fill = joined.reduce((sum, tile) => sum + tile.fill, 0);
  return Math.floor(fill / joined.length) + (joined.length - 1) * reach.joined_bps;
};
const boardRate = (board: BoardPlot[], level: number, kinds: number, plot: BoardPlot): bigint => {
  if (!producers.includes(plot.category)) return 0n;
  const helping = gains.filter((gain) => gain.building === plot.category).map(({ place }) => place);
  return output(
    plot.category,
    0,
    collectionOf(kinds),
    helping.map((place) => {
      const spotsAt = (steps: number) =>
        board
          .filter((other) => other.category === place && getHexDistance(other, plot) === steps)
          .map((other) => spotOf(board, level, other) + grownOf(board, other));
      return placesOf(place, plot.category, spotsAt(1), spotsAt(2));
    }),
  );
};

const places = [...new Set([...gains, ...reach.likings].map(({ place }) => place))];
const raised = [...producers, ...places, BuildingType.WheatStore];
const rollingBoard = (level: number, seed: number): BoardPlot[] => {
  let roll = seed;
  return plotsWithin(level + 1).flatMap((plot) => {
    roll = (roll * 48_271) % 2_147_483_647;
    const category = raised[roll % (raised.length + 2)];
    if (category === undefined) return [];
    const housed = category === BuildingType.Pasture ? roll % (reach.rooms + 1) : 0;
    return [{ ...plot, category, fill: housed * pets.kind_strengths_bps[0]! }];
  });
};
const boards = [0, 1, 2, 3].flatMap((level) =>
  [11, 23, 47].map((seed, index) => ({
    level,
    kinds: [0, 4, 16][index]!,
    board: rollingBoard(level, seed),
  })),
);
writeFileSync(
  new URL("../tests/fixtures/place-boards.txt", import.meta.url),
  [
    boards.length,
    ...boards.flatMap(({ level, kinds, board }) => [
      level,
      kinds,
      board.length,
      ...board.flatMap((plot) => [
        plot.category,
        plot.col,
        plot.row,
        spotOf(board, level, plot),
        plot.fill,
        places.includes(plot.category) ? grownOf(board, plot) : 0,
        boardRate(board, level, kinds, plot),
      ]),
    ]),
  ].join("\n") + "\n",
);
