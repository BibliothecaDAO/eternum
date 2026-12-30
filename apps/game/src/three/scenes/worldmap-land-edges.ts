import { landEdge } from "@bibliothecadao/eternum";
import { type BiomeType, getNeighborHexes, type TroopType } from "@bibliothecadao/types";
import type { LandEdgeHex } from "../managers/land-edge-layer";

type Hex = { col: number; row: number };

export const landAround = (standing: Hex, reach: readonly Hex[]): Hex[] => {
  const around = [standing, ...getNeighborHexes(standing.col, standing.row), ...reach];
  return [...new Map(around.map(({ col, row }) => [`${col},${row}`, { col, row }])).values()];
};

export const landEdgesFor = (
  troop: TroopType,
  family: number,
  hexes: readonly Hex[],
  biomeAt: (hex: Hex) => BiomeType | undefined,
): LandEdgeHex[] =>
  hexes.flatMap((hex) => {
    const biome = biomeAt(hex);
    const edge = biome === undefined ? null : landEdge(troop, biome, family);
    return edge === null ? [] : [{ hex, edge }];
  });
