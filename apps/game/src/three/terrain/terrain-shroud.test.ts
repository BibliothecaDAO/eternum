import { NEUTRAL_BIOME_CLIMATE } from "@bibliothecadao/eternum";
import { BiomeType } from "@bibliothecadao/types";
import { describe, expect, it } from "vitest";

import { TerrainField } from "./terrain-field";
import { prepareTerrainShroudInstances } from "./terrain-shroud";
import type { TerrainCellInput, TerrainPageRequest } from "./terrain-types";

describe("terrain exploration shroud", () => {
  it("covers land still under the mist exactly as ground nobody has read, and marks it", () => {
    const hidden = { ...explored(1, 0, BiomeType.Taiga), underMist: true as const };
    const request = fixture([explored(0, 0, BiomeType.Grassland), hidden, unknown(2, 0)]);
    const [land, nothing] = prepareTerrainShroudInstances(request, new TerrainField(request));

    expect(land).toMatchObject({ col: 1, frontier: true, coversLand: true });
    expect(nothing).toMatchObject({ col: 2, frontier: false });
    expect(nothing).not.toHaveProperty("coversLand");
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
