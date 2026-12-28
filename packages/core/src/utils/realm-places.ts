import {
  BUILDINGS_CENTER,
  type BuildingType,
  getHexDistance,
  getNeighborHexes,
  type HexPosition,
} from "@bibliothecadao/types";
import { nativeResearchConstants } from "../../../../contracts/l3/world-native/schema/balance.gen";
import type { NativeRows } from "../../../../contracts/l3/world-native/schema/client.gen";
import type { NativeFactStore } from "../client/native-fact-store";
import { buildableRadius } from "./castle-reach";

export interface StandingPlot extends HexPosition {
  category: BuildingType;
}

export interface RealmPet extends HexPosition {
  id: bigint;
  kind: number;
  looks: bigint;
  strengthBps: number;
}

export interface CaughtFish {
  species: number;
  size: number;
  shimmer: boolean;
}

export interface FishInPond extends CaughtFish, HexPosition {
  room: number;
}

export interface RealmBoard {
  radius: number;
  plots: readonly StandingPlot[];
  pets: readonly RealmPet[];
  fish: readonly FishInPond[];
}

export interface PetMove {
  id: bigint;
  pasture: HexPosition;
}

export interface PlaceFill {
  of: "pets" | "fish";
  taken: number;
  rooms: number;
}

export interface PlaceRules extends Omit<NativeRows["PlaceRules"], "game_id"> {
  gains: NativeRows["NatureRules"]["gains"];
  pets: Pick<NativeRows["PetRules"], "kind_bps" | "family_bps">;
  fishStrengths: NativeRows["FishRules"]["strengths_bps"];
}

interface PlacesAround {
  near: readonly number[];
  far: readonly number[];
}

interface PlotEdge extends HexPosition {
  stepBps: number;
}

const WHOLE_BPS = 10_000;
const PET_LAYERS = 3;
const BASILISK = 16;
const SPECIES_A_SIZE = 4;
const FISH_BITS = 16;
const BESIDE_ONLY = { far_bps: 0, copy_bps: 0, joined_bps: 0, rooms: 0, growing: [], likings: [] };
const NO_PETS = { kind_bps: 0, family_bps: 0 };
const CASTLE_PLOT: HexPosition = { col: BUILDINGS_CENTER[0], row: BUILDINGS_CENTER[1] };

export const isSamePlot = (one: HexPosition, other: HexPosition): boolean =>
  one.col === other.col && one.row === other.row;

export const readPlaceRules = (store: Pick<NativeFactStore, "get" | "require">, gameId: number): PlaceRules => ({
  ...(store.get("PlaceRules", { game_id: gameId }) ?? BESIDE_ONLY),
  gains: store.require("NatureRules", { game_id: gameId }).gains,
  pets: store.get("PetRules", { game_id: gameId }) ?? NO_PETS,
  fishStrengths: store.get("FishRules", { game_id: gameId })?.strengths_bps ?? [],
});

export const readRealmBoard = (
  store: Pick<NativeFactStore, "inGame">,
  realm: Pick<NativeRows["Structure"], "game_id" | "entity_id" | "base">,
): RealmBoard => ({
  radius: buildableRadius(realm.base.level),
  plots: [...store.inGame("Building", realm.game_id)]
    .filter(({ structure_id }) => structure_id === realm.entity_id)
    .map(({ inner_col, inner_row, category }) => ({ col: inner_col, row: inner_row, category }))
    .filter((plot) => !isSamePlot(plot, CASTLE_PLOT)),
  pets: [...store.inGame("Pet", realm.game_id)]
    .filter(({ home_id }) => home_id === realm.entity_id)
    .map(({ pet_id, kind, looks, strength_bps, inner_col, inner_row }) => ({
      id: pet_id,
      kind,
      looks,
      strengthBps: strength_bps,
      col: inner_col,
      row: inner_row,
    })),
  fish: [...store.inGame("PondFish", realm.game_id)]
    .filter(({ structure_id }) => structure_id === realm.entity_id)
    .flatMap(({ inner_col, inner_row, fish }) =>
      fishRooms(fish).map((held) => ({ ...held, col: inner_col, row: inner_row })),
    ),
});

export const unpackFish = (packed: number): CaughtFish => ({
  species: packed & 0xf,
  size: (packed >> 4) & 0x3f,
  shimmer: ((packed >> 10) & 1) === 1,
});

const fishRooms = (pond: bigint): (CaughtFish & { room: number })[] =>
  [0, 1, 2, 3]
    .map((room) => ({ ...unpackFish(Number(BigInt.asUintN(FISH_BITS, pond >> BigInt(room * FISH_BITS)))), room }))
    .filter(({ species }) => species !== 0);

const wasFreed = (freed: bigint, kind: number): boolean => ((freed >> BigInt(kind - 1)) & 1n) === 1n;

export const collectionGain = ({ pets }: Pick<PlaceRules, "pets">, freed: bigint): number => {
  const kinds = Array.from({ length: BASILISK }, (_, index) => index + 1).filter((kind) => wasFreed(freed, kind));
  const families = Array.from({ length: (BASILISK - 1) / PET_LAYERS }, (_, family) =>
    Array.from({ length: PET_LAYERS }, (_, layer) => family * PET_LAYERS + layer + 1),
  );
  const whole = families.filter((family) => family.every((kind) => wasFreed(freed, kind)));
  return kinds.length * pets.kind_bps + whole.length * pets.family_bps;
};

export const readCollectionGain = (
  store: Pick<NativeFactStore, "get" | "require">,
  { game_id, entity_id }: Pick<NativeRows["Structure"], "game_id" | "entity_id">,
): number =>
  collectionGain(readPlaceRules(store, game_id), store.get("PetsFreed", { game_id, entity_id })?.kinds ?? 0n);

export const raisedOn = (board: RealmBoard, raised: StandingPlot): RealmBoard => ({
  ...board,
  plots: [...board.plots.filter((plot) => !isSamePlot(plot, raised)), raised],
});

export const isPlace = ({ gains }: PlaceRules, category: BuildingType): boolean =>
  gains.some(({ place }) => place === category);

const neighbourAt = (board: RealmBoard, plot: HexPosition): number | undefined => {
  if (isSamePlot(plot, CASTLE_PLOT)) return nativeResearchConstants.CASTLE_NEIGHBOUR;
  if (getHexDistance(CASTLE_PLOT, plot) > board.radius) return nativeResearchConstants.EDGE_NEIGHBOUR;
  return board.plots.find((standing) => isSamePlot(standing, plot))?.category;
};

const likingStep = ({ likings }: PlaceRules, category: number | undefined, neighbour: number | undefined): number =>
  likings
    .filter((row) => row.place === category && row.neighbour === neighbour)
    .reduce((sum, { liked, step_bps }) => sum + (liked ? step_bps : -step_bps), 0);

export const placeLiking = (rules: PlaceRules, board: RealmBoard, place: StandingPlot): number =>
  getNeighborHexes(place.col, place.row).reduce(
    (sum, beside) => sum + likingStep(rules, place.category, neighbourAt(board, beside)),
    0,
  );

export const plotEdges = (rules: PlaceRules, board: RealmBoard, plot: StandingPlot): PlotEdge[] =>
  getNeighborHexes(plot.col, plot.row)
    .map(({ col, row }) => {
      const beside = neighbourAt(board, { col, row });
      const stepBps = likingStep(rules, plot.category, beside) + likingStep(rules, beside, plot.category);
      return { col, row, stepBps };
    })
    .filter(({ stepBps }) => stepBps !== 0);

const gainOf = ({ gains }: PlaceRules, place: BuildingType, building: BuildingType): number =>
  gains.find((gain) => gain.place === place && gain.building === building)?.gain_bps ?? 0;

const joinedTo = ({ growing }: PlaceRules, { plots }: RealmBoard, place: StandingPlot): StandingPlot[] => {
  const joined = [place];
  if (!growing.includes(place.category)) return joined;
  for (const from of joined)
    joined.push(
      ...plots.filter(
        (plot) =>
          plot.category === place.category &&
          getHexDistance(from, plot) === 1 &&
          !joined.some((counted) => isSamePlot(counted, plot)),
      ),
    );
  return joined;
};

const petsIn = ({ pets }: RealmBoard, tiles: readonly StandingPlot[]): RealmPet[] =>
  pets.filter((pet) => tiles.some((tile) => isSamePlot(tile, pet)));

const fishInPond = ({ fish }: RealmBoard, pond: HexPosition): FishInPond[] =>
  fish.filter((held) => isSamePlot(held, pond)).toSorted((one, other) => one.room - other.room);

export const fishRoomsOf = (rules: PlaceRules, board: RealmBoard, place: StandingPlot) =>
  joinedTo(rules, board, place).flatMap((pond) => {
    const held = fishInPond(board, pond);
    return Array.from({ length: rules.rooms }, (_, room) => ({
      pond,
      room,
      fish: held.find((fish) => fish.room === room),
    }));
  });

export const pondWithRoom = (rules: PlaceRules, board: RealmBoard, pond: HexPosition): HexPosition | undefined =>
  joinedTo(rules, board, { col: pond.col, row: pond.row, category: nativeResearchConstants.POND }).find(
    (tile) => fishInPond(board, tile).length < rules.rooms,
  );

export const fishTier = ({ species }: Pick<CaughtFish, "species">): number =>
  Math.floor((species - 1) / SPECIES_A_SIZE);

const fishStrength = ({ fishStrengths }: PlaceRules, { species }: Pick<CaughtFish, "species">): number => {
  const strength = fishStrengths[fishTier({ species })];
  if (strength === undefined) throw new Error(`No strength for a fish of species ${species}`);
  return strength;
};

export const fishShare = (
  rules: PlaceRules,
  board: RealmBoard,
  pond: StandingPlot,
  fish: Pick<CaughtFish, "species">,
): number => Math.floor(fishStrength(rules, fish) / joinedTo(rules, board, pond).length);

export const placeGrowth = (rules: PlaceRules, board: RealmBoard, place: StandingPlot): number => {
  const tiles = joinedTo(rules, board, place);
  const housed = petsIn(board, tiles).reduce((sum, pet) => sum + pet.strengthBps, 0);
  const kept = tiles
    .flatMap((tile) => fishInPond(board, tile))
    .reduce((sum, fish) => sum + fishStrength(rules, fish), 0);
  return Math.floor((housed + kept) / tiles.length) + (tiles.length - 1) * rules.joined_bps;
};

export const placeFill = (rules: PlaceRules, board: RealmBoard, place: StandingPlot): PlaceFill | undefined => {
  const tiles = joinedTo(rules, board, place);
  const rooms = tiles.length * rules.rooms;
  if (place.category === nativeResearchConstants.PASTURE)
    return { of: "pets", taken: petsIn(board, tiles).length, rooms };
  if (place.category === nativeResearchConstants.POND)
    return { of: "fish", taken: tiles.flatMap((tile) => fishInPond(board, tile)).length, rooms };
  return undefined;
};

const isWaiting = ({ col }: RealmPet): boolean => col === 0;

const waitingPets = ({ pets }: RealmBoard): RealmPet[] =>
  pets.filter(isWaiting).toSorted((one, other) => other.strengthBps - one.strengthBps || Number(one.id - other.id));

export const waitingPet = (board: RealmBoard): RealmPet | undefined => waitingPets(board).at(0);

export const petsToHouse = (rules: PlaceRules, board: RealmBoard, place: StandingPlot): PetMove[] => {
  if (place.category !== nativeResearchConstants.PASTURE) return [];
  const freeRooms = joinedTo(rules, board, place).flatMap((tile) =>
    Array.from({ length: rules.rooms - petsIn(board, [tile]).length }, () => ({ col: tile.col, row: tile.row })),
  );
  return waitingPets(board)
    .slice(0, freeRooms.length)
    .map(({ id }, index) => ({ id, pasture: freeRooms[index]! }));
};

export const afterMoves = (board: RealmBoard, moves: readonly PetMove[]): RealmBoard => ({
  ...board,
  pets: board.pets.map((pet) => ({ ...pet, ...moves.find(({ id }) => id === pet.id)?.pasture })),
});

export const freeRoom = (rules: PlaceRules, board: RealmBoard): HexPosition | undefined => {
  const pasture = board.plots.find(
    (plot) => plot.category === nativeResearchConstants.PASTURE && petsIn(board, [plot]).length < rules.rooms,
  );
  return pasture && { col: pasture.col, row: pasture.row };
};

export const strengthNow = (
  rules: PlaceRules,
  board: RealmBoard,
  place: StandingPlot,
  building: BuildingType,
): number =>
  gainOf(rules, place.category, building) +
  Math.max(0, placeLiking(rules, board, place)) +
  placeGrowth(rules, board, place);

export const placesAround = (rules: PlaceRules, board: RealmBoard, building: StandingPlot): PlacesAround[] =>
  rules.gains
    .filter((gain) => gain.building === building.category)
    .map(({ place }) => {
      const strengthsAt = (steps: number) =>
        board.plots
          .filter((plot) => plot.category === place && getHexDistance(plot, building) === steps)
          .map((plot) => strengthNow(rules, board, plot, building.category));
      return { near: strengthsAt(1), far: strengthsAt(2) };
    })
    .filter(({ near, far }) => near.length + far.length > 0);

const share = (value: number, bps: number): number => Math.floor((value * bps) / WHOLE_BPS);

const bestFirst = (strengths: readonly number[]): number[] => strengths.toSorted((one, other) => other - one);

export const placesGain = (
  { far_bps, copy_bps }: Pick<PlaceRules, "far_bps" | "copy_bps">,
  { near, far }: PlacesAround,
): number => {
  const reaches = [
    ...bestFirst(near).map((strength) => ({ strength, reach: WHOLE_BPS })),
    ...bestFirst(far).map((strength) => ({ strength, reach: far_bps })),
  ];
  let copy = WHOLE_BPS;
  let gain = 0;
  for (const { strength, reach } of reaches) {
    gain += share(strength, share(copy, reach));
    copy = share(copy, copy_bps);
  }
  return gain;
};
