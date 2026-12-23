import { NEUTRAL_BIOME_CLIMATE } from "@bibliothecadao/eternum";
import { BiomeType } from "@bibliothecadao/types";
import { describe, expect, it } from "vitest";
import { prepareTerrainPage } from "./terrain-page-builder";
import type { TerrainCellInput, TerrainPageRequest } from "./terrain-types";

const cell = (col: number, overrides: Partial<TerrainCellInput> = {}): TerrainCellInput => ({
  col,
  row: 0,
  biome: BiomeType.Grassland,
  previewBiome: BiomeType.Grassland,

  occupied: false,
  ...overrides,
});
const source = (cells: TerrainCellInput[], halo: TerrainCellInput[] = []): TerrainPageRequest => ({
  cells,
  halo,
  climate: NEUTRAL_BIOME_CLIMATE,
  mapCenter: 0,
  pageKey: "margin",
  roadSegments: [],
  settlementAnchors: [],
  surfacePresentation: "world",
});
const spire = cell(0, { surfacePresentation: "ethereal", occupied: true });

describe("surface basalt margins", () => {
  it("does not expose a hidden spire or place a mineral margin into unexplored cells", () => {
    const hidden = cell(0, { biome: null, surfacePresentation: "ethereal", occupied: true });
    const without = { ...hidden, surfacePresentation: undefined, occupied: false };
    const shown = prepareTerrainPage(source([cell(1)], [hidden]));
    const ordinary = prepareTerrainPage(source([cell(1)], [without]));
    expect(shown.buffers).toEqual(ordinary.buffers);
    expect(shown.propInstances).toEqual(ordinary.propInstances);
    const unknown = prepareTerrainPage(source([cell(1, { biome: null })], [spire]));
    expect(unknown.buffers.positions.length).toBe(0);
    expect(unknown.basaltInstances).toBeNull();
    expect(unknown.borderBuffers).toBeNull();
  });
});
