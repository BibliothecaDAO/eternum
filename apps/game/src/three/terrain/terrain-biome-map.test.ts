import { BiomeType, BiomeTypeToId } from "@bibliothecadao/types/terrain";
import { NEUTRAL_BIOME_CLIMATE } from "@bibliothecadao/eternum";
import { afterEach, describe, expect, it } from "vitest";

import { setWorldOrigin } from "@/three/world-origin";

import { BIOME_MAP_SIZE, BIOMES_BY_ID, groundNumber, layerBiomePaint, TerrainBiomeMap } from "./terrain-biome-map";
import { LAYER_BIOME_LOOKS, layerBiomeAt } from "./layer-biomes";
import { prepareTerrainPage } from "./terrain-page-builder";

const ZERO = { col: 0, row: 0 };

afterEach(() => setWorldOrigin(ZERO));

describe("the terrain's biome map", () => {
  it("holds each cell's biome and ground round the map's floating origin", () => {
    const map = new TerrainBiomeMap();
    map.write(
      [
        { col: 131, row: 65, biome: BiomeType.Scorched },
        { col: 127, row: 62, biome: BiomeType.Taiga },
      ],
      { col: 128, row: 64 },
    );
    expect(map.read(3, 1)).toEqual({
      biome: BiomeTypeToId[BiomeType.Scorched],
      ground: groundNumber("ash"),
      meetsAnother: false,
      isShore: false,
      written: true,
    });
    expect(map.read(-1, -2)).toEqual({
      biome: BiomeTypeToId[BiomeType.Taiga],
      ground: groundNumber("forest"),
      meetsAnother: false,
      isShore: false,
      written: true,
    });
    expect(map.read(0, 0).written).toBe(false);
  });

  it("marks the cells another ground lies beside, and marks them again as neighbours are written", () => {
    const map = new TerrainBiomeMap();
    const plain = { biome: BiomeType.Grassland };
    const cells = [-1, 0, 1, 2].map((col) => ({ ...plain, col, row: 0 }));
    const marks = () => [-1, 0, 1, 2].map((col) => map.read(col, 0).meetsAnother);
    map.write(cells, ZERO);
    map.write([{ col: 3, row: 0, biome: BiomeType.Ocean }], ZERO);
    expect(marks()).toEqual([false, false, false, true]);
    map.write([{ col: 3, row: 0, biome: BiomeType.Snow }], ZERO);
    expect(marks()).toEqual([false, false, false, true]);
    map.write([{ col: 0, row: 0, biome: BiomeType.Snow }], ZERO);
    expect(marks()).toEqual([true, true, true, true]);
    map.write(
      [
        { ...plain, col: 0, row: 0 },
        { ...plain, col: 3, row: 0 },
      ],
      ZERO,
    );
    expect(marks()).toEqual([false, false, false, false]);
  });

  it("makes a shore only where land and sea lie side by side, not between two seas or beside the unknown", () => {
    const map = new TerrainBiomeMap();
    const row = [BiomeType.Snow, BiomeType.Beach, BiomeType.Ocean, BiomeType.DeepOcean];
    map.write(
      row.map((biome, col) => ({ col, row: 0, biome })),
      ZERO,
    );
    const shores = () => row.map((_, col) => map.read(col, 0).isShore);
    expect(shores()).toEqual([false, true, true, false]);
    expect(map.read(-1, 0).isShore).toBe(false);
    map.write([{ col: 2, row: 0, biome: BiomeType.Beach }], ZERO);
    expect(shores()).toEqual([false, false, true, true]);
  });

  it("leaves a cell with no biome unwritten", () => {
    const map = new TerrainBiomeMap();
    map.write([{ col: 2, row: 2, biome: null }], ZERO);
    expect(map.read(2, 2).written).toBe(false);
  });

  it("reads a hex a whole map away at the same texel, so any window the map draws fits", () => {
    const map = new TerrainBiomeMap();
    map.write([{ col: 5, row: 7, biome: BiomeType.Beach }], ZERO);
    expect(map.read(5 + BIOME_MAP_SIZE, 7 - BIOME_MAP_SIZE).biome).toBe(BiomeTypeToId[BiomeType.Beach]);
  });

  it("indexes BIOMES_BY_ID directly by BiomeTypeToId for every BiomeType", () => {
    for (const biome of Object.values(BiomeType)) {
      const id = BiomeTypeToId[biome];
      expect(BIOMES_BY_ID[id]).toBe(biome);
    }
  });

  it("writes a layer cell as its layer biome's paint and ground, which surface writes leave alone", () => {
    const map = new TerrainBiomeMap();
    map.writeLayers([{ col: 3, row: 2, surfacePresentation: 1 }], ZERO, 0, NEUTRAL_BIOME_CLIMATE);
    map.write(
      [
        { col: 3, row: 2, biome: BiomeType.Grassland, surfacePresentation: 1 },
        { col: 2, row: 2, biome: BiomeType.Grassland },
      ],
      ZERO,
    );

    const biome = layerBiomeAt(1, 3, 2, NEUTRAL_BIOME_CLIMATE);
    const layerCell = map.read(3, 2);
    expect(layerCell.biome).toBe(layerBiomePaint(biome));
    expect(layerCell.biome).toBeGreaterThanOrEqual(BIOMES_BY_ID.length);
    expect(layerCell.ground).toBe(groundNumber(LAYER_BIOME_LOOKS[biome].ground));

    const surfaceCell = map.read(2, 2);
    expect(surfaceCell.biome).toBe(BiomeTypeToId[BiomeType.Grassland]);
  });
});

describe("a page's biomes", () => {
  it("lie under the page's own hexes when the map's origin moved while the page was built", () => {
    const biome = BiomeType.TemperateDesert;
    const cell = { col: 3, row: 2, biome, occupied: false, previewBiome: biome };
    const page = prepareTerrainPage({
      cells: [cell],
      climate: NEUTRAL_BIOME_CLIMATE,
      halo: [],
      mapCenter: 0,
      pageKey: "realm-view",
      roadSegments: [],
      settlementAnchors: [],
      strictBiomeParity: false,
    });
    setWorldOrigin({ col: -1_236_511_808, row: -1_269_605_120 });
    const map = new TerrainBiomeMap();

    map.write(page.request.cells, page.origin);

    expect(page.origin).toEqual(ZERO);
    expect(map.read(3, 2)).toMatchObject({ biome: BiomeTypeToId[BiomeType.TemperateDesert], written: true });
  });
});
