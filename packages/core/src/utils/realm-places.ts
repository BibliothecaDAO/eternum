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

export interface RealmBoard {
  radius: number;
  plots: readonly StandingPlot[];
}

export interface PlaceRules extends Omit<NativeRows["PlaceRules"], "game_id"> {
  gains: NativeRows["NatureRules"]["gains"];
}

export interface PlacesAround {
  near: readonly number[];
  far: readonly number[];
}

export interface PlotEdge extends HexPosition {
  stepBps: number;
}

const WHOLE_BPS = 10_000;
const BESIDE_ONLY = { far_bps: 0, copy_bps: 0, likings: [] };
const CASTLE_PLOT: HexPosition = { col: BUILDINGS_CENTER[0], row: BUILDINGS_CENTER[1] };

export const isSamePlot = (one: HexPosition, other: HexPosition): boolean =>
  one.col === other.col && one.row === other.row;

export const readPlaceRules = (store: Pick<NativeFactStore, "get" | "require">, gameId: number): PlaceRules => ({
  ...(store.get("PlaceRules", { game_id: gameId }) ?? BESIDE_ONLY),
  gains: store.require("NatureRules", { game_id: gameId }).gains,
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
});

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

export const strengthNow = (
  rules: PlaceRules,
  board: RealmBoard,
  place: StandingPlot,
  building: BuildingType,
): number => gainOf(rules, place.category, building) + Math.max(0, placeLiking(rules, board, place));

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

export const placesGain = ({ far_bps, copy_bps }: PlaceRules, { near, far }: PlacesAround): number => {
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
