import { describe, expect, it } from "vitest";
import { TerrainField } from "@/three/terrain/terrain-field";
import { createTerrainVerificationRequest } from "@/three/terrain/verification/terrain-verification-fixtures";
import { BiomeType } from "@bibliothecadao/types";
import { buildTerrainLabRequest, DEFAULT_TERRAIN_LAB_PREVIEW } from "../../testing/terrain/terrain-lab-preview";
import { isExploredCell } from "@/three/terrain/terrain-cell";

describe("terrain lab previews", () => {
  it("preserves fixture biome data and fog boundaries in a dedicated Ethereal preview", () => {
    const source = createTerrainVerificationRequest("tropical-coast");
    const original = structuredClone(source);
    const request = buildTerrainLabRequest(
      source,
      { ...DEFAULT_TERRAIN_LAB_PREVIEW, biome: "ethereal", fog: "frontier" },
      { col: 5, row: 5 },
    );
    expect(() => new TerrainField(request)).not.toThrow();
    expect(source).toEqual(original);
    expect(request.cells.map((cell) => cell.previewBiome)).toEqual(
      source.cells.map((cell) => cell.biome ?? cell.previewBiome),
    );
    expect(request.halo).toEqual(source.halo);
    expect(request.cells.every((cell) => cell.biome === (isExploredCell(cell) ? cell.previewBiome : null))).toBe(true);
    expect(request.cells.some((cell) => isExploredCell(cell))).toBe(true);
    expect(request.cells.some((cell) => !isExploredCell(cell))).toBe(true);
  });

  it.each(["fixture", "clear", "frontier", "covered"] as const)(
    "builds a consistent %s exploration state without mutating the fixture",
    (fog) => {
      const source = createTerrainVerificationRequest("fog-coast");
      const original = structuredClone(source);
      const request = buildTerrainLabRequest(source, { ...DEFAULT_TERRAIN_LAB_PREVIEW, fog }, { col: 8, row: 5 });
      expect(() => new TerrainField(request)).not.toThrow();
      expect(source).toEqual(original);
      if (fog === "covered")
        expect(request.cells.every((cell) => !isExploredCell(cell) && cell.biome === null)).toBe(true);
      if (fog === "clear")
        expect(request.cells.every((cell) => isExploredCell(cell) && cell.biome === cell.previewBiome)).toBe(true);
      if (fog === "frontier") expect(request.cells.every((cell) => isExploredCell(cell) === cell.col <= 8)).toBe(true);
      if (fog === "fixture") expect(request.cells).toEqual(source.cells);
    },
  );

  it.each(Object.values(BiomeType).filter((biome) => biome !== BiomeType.None))(
    "previews %s under the same exploration boundary",
    (biome) => {
      const source = createTerrainVerificationRequest("tropical-coast");
      const request = buildTerrainLabRequest(
        source,
        { ...DEFAULT_TERRAIN_LAB_PREVIEW, biome, fog: "frontier" },
        { col: 5, row: 5 },
      );
      expect(() => new TerrainField(request)).not.toThrow();
      expect(request.cells.every((cell) => cell.previewBiome === biome)).toBe(true);
      expect(request.cells.every((cell) => cell.biome === (isExploredCell(cell) ? biome : null))).toBe(true);
    },
  );
});
