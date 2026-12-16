import { BiomeType, TroopType } from "@bibliothecadao/types";
import { nativeFamilyConstants } from "../../../../../contracts/l3/world-native/schema/balance.gen";
import { describe, expect, it } from "vitest";
import { landAround, landEdgesFor } from "./worldmap-land-edges";

const LAND = [BiomeType.Taiga, BiomeType.Grassland, BiomeType.Tundra, undefined];
const HEXES = LAND.map((_, col) => ({ col, row: 0 }));
const edgesOf = (troop: TroopType) =>
  landEdgesFor(troop, nativeFamilyConstants.BLITZ, HEXES, ({ col }) => LAND[col]).map(({ hex, edge }) => [
    LAND[hex.col],
    edge,
  ]);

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

  it("covers its own tile and the six around it when it is too tired to reach any, and each tile once", () => {
    const around = landAround({ col: 4, row: 4 }, []);
    expect(around).toHaveLength(7);
    expect(around[0]).toEqual({ col: 4, row: 4 });

    const beyond = { col: 8, row: 4 };
    expect(landAround({ col: 4, row: 4 }, [...around, beyond])).toEqual([...around, beyond]);
  });
});
