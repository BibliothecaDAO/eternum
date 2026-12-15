import { landEdge } from "@bibliothecadao/eternum";
import type { BiomeType, TroopType } from "@bibliothecadao/types";
import type { LandEdgeHex } from "../managers/land-edge-layer";

type Hex = { col: number; row: number };

export const landEdgesFor = (
  troop: TroopType,
  hexes: readonly Hex[],
  biomeAt: (hex: Hex) => BiomeType | undefined,
): LandEdgeHex[] =>
  hexes.flatMap((hex) => {
    const biome = biomeAt(hex);
    const edge = biome === undefined ? null : landEdge(troop, biome);
    return edge === null ? [] : [{ hex, edge }];
  });
