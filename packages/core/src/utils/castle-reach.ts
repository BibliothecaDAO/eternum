import { nativeResearchConstants } from "../../../../contracts/l3/world-native/schema/balance.gen";
import { BUILDINGS_CENTER, getHexDistance, type HexPosition } from "@bibliothecadao/types";

/**
 * How far a realm builds from its castle: the contract accepts a building whose path from the centre is at most
 * level + 1 steps (construction.cairo resolve_building_coord), so each castle level adds one ring of plots.
 */
export const buildableRadius = (level: number): number => level + 1;

/** The plots within that radius, the castle's own hex excluded: 6 at the first ring, then 18, 36, 60. */
export const buildablePlotCount = (level: number): number => {
  const radius = buildableRadius(level);
  return 3 * radius * (radius + 1);
};

export const pastureCapForLevel = (level: number): number => Math.min(level + 1, nativeResearchConstants.MAX_PASTURES);

const fromCastle = ({ col, row }: HexPosition): number =>
  getHexDistance({ col: BUILDINGS_CENTER[0], row: BUILDINGS_CENTER[1] }, { col, row });

const rowDistance = (plot: HexPosition): number => Math.abs(plot.row - BUILDINGS_CENTER[1]);

export const nearestPlot = <P extends HexPosition>(plots: readonly P[]): P | undefined =>
  plots.toSorted(
    (one, other) =>
      fromCastle(one) - fromCastle(other) ||
      rowDistance(one) - rowDistance(other) ||
      other.row - one.row ||
      one.col - other.col,
  )[0];
