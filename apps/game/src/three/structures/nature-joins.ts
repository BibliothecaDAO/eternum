import { type BuildingType, type Direction, getNeighborHexes, type HexPosition } from "@bibliothecadao/types";
import type { BUILDINGS_CATEGORIES_TYPES } from "../constants/scene-constants";
import { frontierPaintedBuildingPath } from "./frontier-painted-buildings";
import { HEX_EDGES, isNatureKitPath } from "./nature-kit";

export interface StandingBuilding extends HexPosition {
  category: BUILDINGS_CATEGORIES_TYPES;
}

export function isNaturePlace(category: BUILDINGS_CATEGORIES_TYPES): boolean {
  const path = frontierPaintedBuildingPath(category as BuildingType);
  return path !== undefined && isNatureKitPath(path);
}

export function natureJoins(place: StandingBuilding, board: readonly StandingBuilding[]): number {
  if (!isNaturePlace(place.category)) return 0;
  return getNeighborHexes(place.col, place.row)
    .filter(({ col, row }) =>
      board.some((standing) => standing.category === place.category && standing.col === col && standing.row === row),
    )
    .reduce((joins, { direction }) => joins | (1 << modelEdgeFacing(direction)), 0);
}

function modelEdgeFacing(direction: Direction): number {
  return (direction + HEX_EDGES / 2) % HEX_EDGES;
}
