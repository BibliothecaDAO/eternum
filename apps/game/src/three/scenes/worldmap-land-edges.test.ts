import { BiomeType, TroopType } from "@bibliothecadao/types";
import { describe, expect, it } from "vitest";
import { landEdgesFor } from "./worldmap-land-edges";

const LAND = [BiomeType.Taiga, BiomeType.Grassland, BiomeType.Tundra, undefined];
const HEXES = LAND.map((_, col) => ({ col, row: 0 }));
const edgesOf = (troop: TroopType) =>
  landEdgesFor(troop, HEXES, ({ col }) => LAND[col]).map(({ hex, edge }) => [LAND[hex.col], edge]);

describe("the land around a picked army", () => {
  it("edges the tiles where its troop is strong or weak, never a neutral or an unexplored one", () => {
    expect(edgesOf(TroopType.Knight)).toEqual([
      [BiomeType.Taiga, "strong"],
      [BiomeType.Tundra, "weak"],
    ]);
    expect(edgesOf(TroopType.Paladin)).toEqual([
      [BiomeType.Taiga, "weak"],
      [BiomeType.Grassland, "strong"],
    ]);
    expect(edgesOf(TroopType.Archer)).toEqual([
      [BiomeType.Grassland, "weak"],
      [BiomeType.Tundra, "strong"],
    ]);
  });
});
