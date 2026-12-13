import { NEUTRAL_BIOME_CLIMATE } from "@bibliothecadao/eternum";
import { BiomeType } from "@bibliothecadao/types";
import { describe, expect, it } from "vitest";

import { terrainHexToWorld } from "./terrain-coordinates";
import { TerrainField } from "./terrain-field";
import { prepareTerrainShroudInstances } from "./terrain-shroud";
import type { TerrainCellInput, TerrainPageRequest } from "./terrain-types";

describe("terrain exploration shroud", () => {
  it("creates deterministic cover only for unexplored cells", () => {
    const cells = [explored(0, 0, BiomeType.Grassland), unknown(1, 0), unknown(2, 0)];
    const request = fixture(cells);

    const first = prepareTerrainShroudInstances(request, new TerrainField(request));
    const second = prepareTerrainShroudInstances(request, new TerrainField(request));

    expect(first).toEqual(second);
    expect(first.map(({ col, row }) => [col, row])).toEqual([
      [1, 0],
      [2, 0],
    ]);
    expect(first[0].frontier).toBe(true);
    expect(first[1].frontier).toBe(false);
    expect(first[1].frontierDirection).toEqual([0, 0]);
    const frontierCenter = terrainHexToWorld(1, 0);
    const exploredCenter = terrainHexToWorld(0, 0);
    const towardExplored = [exploredCenter.x - frontierCenter.x, exploredCenter.z - frontierCenter.z];
    expect(
      first[0].frontierDirection[0] * towardExplored[0] + first[0].frontierDirection[1] * towardExplored[1],
    ).toBeGreaterThan(0);
  });

  it("tints only from explored neighbors while the preview surface follows its explicit biome", () => {
    const coldRequest = fixture([explored(0, 0, BiomeType.Snow), unknown(1, 0)]);
    const aridRequest = fixture([explored(0, 0, BiomeType.SubtropicalDesert), unknown(1, 0)]);
    const cold = prepareTerrainShroudInstances(coldRequest, new TerrainField(coldRequest))[0];
    const arid = prepareTerrainShroudInstances(aridRequest, new TerrainField(aridRequest))[0];

    expect(cold.tint).not.toEqual(arid.tint);
    expect(cold.worldY).toBeGreaterThan(-1);
    expect(arid.worldY).toBeGreaterThan(-1);
  });

  it("covers land still under the mist exactly as ground nobody has read, and marks it", () => {
    const hidden = { ...explored(1, 0, BiomeType.Taiga), underMist: true as const };
    const request = fixture([explored(0, 0, BiomeType.Grassland), hidden, unknown(2, 0)]);
    const [land, nothing] = prepareTerrainShroudInstances(request, new TerrainField(request));

    expect(land).toMatchObject({ col: 1, frontier: true, coversLand: true });
    expect(nothing).toMatchObject({ col: 2, frontier: false });
    expect(nothing).not.toHaveProperty("coversLand");
  });

  it("keeps second-ring unknown cover finite when explored candidates are outside blend support", () => {
    const request = fixture([explored(0, 0, BiomeType.Grassland), unknown(1, 0), unknown(2, 0)]);
    const instances = prepareTerrainShroudInstances(request, new TerrainField(request));

    expect(instances.every(({ worldY }) => Number.isFinite(worldY))).toBe(true);
  });
});

function explored(col: number, row: number, biome: BiomeType): TerrainCellInput {
  return { biome, col, occupied: false, previewBiome: biome, row };
}

function unknown(col: number, row: number, previewBiome = BiomeType.Grassland): TerrainCellInput {
  return { biome: null, col, occupied: false, previewBiome, row };
}

function fixture(cells: TerrainCellInput[]): TerrainPageRequest {
  return {
    cells,
    climate: NEUTRAL_BIOME_CLIMATE,
    halo: [],
    mapCenter: 0,
    pageKey: "shroud-fixture",
    roadSegments: [],
    settlementAnchors: [],
    subdivisions: 2,
  };
}
