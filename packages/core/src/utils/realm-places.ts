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
import { pastureCapForLevel } from "./castle-reach";
import { researchLevel } from "./realm-research";

export interface StandingPlot extends HexPosition {
  category: BuildingType;
}

export interface RealmPet extends HexPosition {
  id: bigint;
  kind: number;
  looks: bigint;
  strengthBps: number;
}

export interface RealmBoard {
  level: number;
  plots: readonly StandingPlot[];
  pets: readonly RealmPet[];
}

export interface PetMove {
  id: bigint;
  pasture: HexPosition | null;
}

export interface PlaceFill {
  taken: number;
  rooms: number;
}

export interface PlaceRules {
  rooms: number;
  petBps: readonly number[];
  gains: NativeRows["NatureRules"]["gains"];
}

const CASTLE_PLOT: HexPosition = { col: BUILDINGS_CENTER[0], row: BUILDINGS_CENTER[1] };

export const isSamePlot = (one: HexPosition, other: HexPosition): boolean =>
  one.col === other.col && one.row === other.row;

export const readPlaceRules = (
  store: NativeFactStore,
  { game_id, entity_id }: Pick<NativeRows["Structure"], "game_id" | "entity_id">,
): PlaceRules => {
  const level = researchLevel(store, game_id, entity_id, nativeResearchConstants.ARCHITECTURE_RESEARCH);
  const step = (level ?? 0) * nativeResearchConstants.ARCHITECTURE_STEP_BPS;
  return {
    rooms: store.require("PlaceRules", { game_id }).rooms,
    petBps: store.require("PetRules", { game_id }).kind_strengths_bps,
    gains: store.require("NatureRules", { game_id }).gains.map((gain) => ({ ...gain, gain_bps: gain.gain_bps + step })),
  };
};

export const readRealmBoard = (store: Pick<NativeFactStore, "inGame">, realm: NativeRows["Structure"]): RealmBoard => ({
  level: realm.base.level,
  plots: [...store.inGame("Building", realm.game_id)]
    .filter(({ structure_id }) => structure_id === realm.entity_id)
    .map(({ inner_col, inner_row, category }) => ({ col: inner_col, row: inner_row, category }))
    .filter((plot) => !isSamePlot(plot, CASTLE_PLOT)),
  pets: [...store.inGame("Pet", realm.game_id)]
    .filter(({ home_id }) => home_id === realm.entity_id)
    .map(({ pet_id, kind, looks, strength_bps, inner_col, inner_row }) => ({
      id: pet_id,
      strengthBps: strength_bps,
      kind,
      looks,
      col: inner_col,
      row: inner_row,
    })),
});

export const wasFreed = (freed: bigint, kind: number): boolean => ((freed >> BigInt(kind - 1)) & 1n) === 1n;

function activePastures(board: RealmBoard): StandingPlot[] {
  const cap = pastureCapForLevel(board.level);
  const pastures = board.plots.filter((plot) => plot.category === nativeResearchConstants.PASTURE);
  if (pastures.length <= cap) return pastures;
  const active: StandingPlot[] = [];
  const last = Math.max(...pastures.map((plot) => getHexDistance(CASTLE_PLOT, plot)));
  for (let radius = 1; radius <= last; radius++) {
    for (const corner of getNeighborHexes(CASTLE_PLOT.col, CASTLE_PLOT.row, radius)) {
      let coord: HexPosition = corner;
      for (let step = 0; step < radius; step++) {
        const pasture = pastures.find((plot) => isSamePlot(plot, coord));
        if (pasture) active.push(pasture);
        if (active.length === cap) return active;
        coord = getNeighborHexes(coord.col, coord.row)[(corner.direction + 2) % 6]!;
      }
    }
  }
  return active;
}

export const collectionGain = (board: RealmBoard): number => {
  if (!board.pets.length) return 0;
  const active = activePastures(board);
  return active.reduce((sum, plot) => sum + pastureGain(board, plot), 0);
};

export const pastureGain = (board: RealmBoard, plot: StandingPlot) =>
  board.pets.reduce((sum, pet) => (isSamePlot(plot, pet) ? sum + pet.strengthBps : sum), 0);

export const raisedOn = (board: RealmBoard, raised: StandingPlot): RealmBoard => ({
  ...board,
  plots: [...board.plots.filter((plot) => !isSamePlot(plot, raised)), raised],
});

export const isPlace = ({ gains }: PlaceRules, category: BuildingType): boolean =>
  category === nativeResearchConstants.PASTURE || gains.some(({ place }) => place === category);

export const placeFill = (rules: PlaceRules, board: RealmBoard, place: StandingPlot): PlaceFill | undefined => {
  if (
    place.category !== nativeResearchConstants.PASTURE ||
    !activePastures(board).some((plot) => isSamePlot(plot, place))
  )
    return undefined;
  return { taken: board.pets.filter((pet) => isSamePlot(pet, place)).length, rooms: rules.rooms };
};

const strongestFirst = (one: RealmPet, other: RealmPet) =>
  other.strengthBps - one.strengthBps || Number(one.id - other.id);

export const waitingPets = ({ pets }: RealmBoard): RealmPet[] =>
  pets.filter(({ col }) => col === 0).sort(strongestFirst);

export const petsToHouse = (rules: PlaceRules, board: RealmBoard, place: StandingPlot): PetMove[] => {
  const fill = placeFill(rules, board, place);
  if (!fill) return [];
  const residents = board.pets.filter((pet) => isSamePlot(pet, place)).sort(strongestFirst);
  const pasture = { col: place.col, row: place.row };
  const moves: PetMove[] = [];
  const vacancies = fill.rooms - fill.taken;
  for (const [index, pet] of waitingPets(board).entries()) {
    if (index >= vacancies) {
      const weakest = residents.pop();
      if (!weakest || weakest.strengthBps >= pet.strengthBps) break;
      moves.push({ id: weakest.id, pasture: null });
    }
    moves.push({ id: pet.id, pasture });
  }
  return moves;
};

export const placesGain = (rules: PlaceRules, board: Pick<RealmBoard, "plots">, plot: StandingPlot): number => {
  const rule = rules.gains.find(({ building }) => building === plot.category);
  if (!rule) return 0;
  return (
    rule.gain_bps *
    board.plots.filter((other) => other.category === rule.place && getHexDistance(other, plot) === 1).length
  );
};
