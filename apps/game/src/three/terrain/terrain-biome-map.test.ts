import { BiomeType, BiomeTypeToId } from "@bibliothecadao/types/terrain";
import { NEUTRAL_BIOME_CLIMATE } from "@bibliothecadao/eternum";
import { afterEach, describe, expect, it } from "vitest";

import { setWorldOrigin } from "@/three/world-origin";

import { BIOME_MAP_SIZE, BIOMES_BY_ID, groundNumber, layerBiomePaint, TerrainBiomeMap } from "./terrain-biome-map";
import { LAYER_BIOME_LOOKS, layerBiomeAt } from "./layer-biomes";
import { prepareTerrainPage } from "./terrain-page-builder";

const ZERO = { col: 0, row: 0 };
const LAYER_CLIMATE = { ...NEUTRAL_BIOME_CLIMATE, layerCentre: ZERO };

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
      written: true,
    });
    expect(map.read(-1, -2)).toEqual({
      biome: BiomeTypeToId[BiomeType.Taiga],
      ground: groundNumber("forest"),
      meetsAnother: false,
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
    expect(marks()).toEqual([false, false, false, false]);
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

  it("repaints the same Deep tiles when the board grows and leaves the heart rim cold", () => {
    const map = new TerrainBiomeMap();
    const cells = [0, 3, 5, 10, 15, 20].map((col) => ({
      col,
      row: 0,
      surfacePresentation: "deep" as const,
      biome: null,
      previewBiome: null,
      occupied: false,
    }));
    function paint(troopsLostByRing: number[]) {
      const deepBoard = {
        centre: { col: 100, row: 100 },
        edge: (troopsLostByRing.length - 1) * 5,
        ringSpacing: 5,
        troopsLostByRing,
      };
      const page = prepareTerrainPage({
        cells: [],
        halo: cells,
        mapCenter: 100,
        climate: { ...LAYER_CLIMATE, deepBoard },
        pageKey: "deep",
        roadSegments: [],
        settlementAnchors: [],
      });
      map.writeLayers(page.layerPaint, ZERO);
      return cells.map(({ col, row }) => map.read(col, row).biome);
    }
    expect(paint([400, 300, 200, 100])).toEqual(
      (["glass", "coal", "cinder", "basalt", "ash", "coal"] as const).map(layerBiomePaint),
    );
    expect(paint([500, 400, 300, 200, 100])).toEqual(
      (["glass", "coal", "fissures", "cinder", "basalt", "ash"] as const).map(layerBiomePaint),
    );
  });
  it("keeps the Hollow paint of a plain page and its neighbours when the origin moves", () => {
    const cell = {
      col: 3,
      row: 2,
      surfacePresentation: 2 as const,
      biome: BiomeType.Grassland,
      previewBiome: BiomeType.Grassland,
      occupied: false,
    };
    const climate = { ...LAYER_CLIMATE, layerCentre: { col: 103, row: 102 } };
    const page = prepareTerrainPage({
      cells: [cell],
      halo: [{ ...cell, col: 4 }],
      climate,
      mapCenter: 100,
      plain: true,
      pageKey: "hollow",
      roadSegments: [],
      settlementAnchors: [],
    });
    setWorldOrigin({ col: 640, row: 128 });
    const map = new TerrainBiomeMap();
    map.writeLayers(page.layerPaint, page.origin);
    expect(map.read(3, 2).biome).toBe(layerBiomePaint("lantern-drift"));
    expect(map.read(4, 2).biome).toBe(layerBiomePaint(layerBiomeAt(2, 104, 102, climate)));
  });

  it("writes a layer cell as its layer biome's paint and ground, which surface writes leave alone", () => {
    const map = new TerrainBiomeMap();
    const page = prepareTerrainPage({
      cells: [
        {
          col: 3,
          row: 2,
          surfacePresentation: 1,
          biome: BiomeType.Grassland,
          previewBiome: BiomeType.Grassland,
          occupied: false,
        },
      ],
      halo: [],
      mapCenter: 0,
      climate: LAYER_CLIMATE,
      pageKey: "veil",
      roadSegments: [],
      settlementAnchors: [],
    });
    map.writeLayers(page.layerPaint, ZERO);
    map.write(
      [
        { col: 3, row: 2, biome: BiomeType.Grassland, surfacePresentation: 1 },
        { col: 2, row: 2, biome: BiomeType.Grassland },
      ],
      ZERO,
    );

    const biome = layerBiomeAt(1, 3, 2, LAYER_CLIMATE);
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
it("clears the pollen shelter when an army moves across the render origin", () => {
  const map = new TerrainBiomeMap();
  const origin = { col: 30, row: 25 };
  const cells = [origin, { col: 29, row: 25 }];
  const sample = () => [map.texture.image.data![3], map.texture.image.data![4 * BIOME_MAP_SIZE - 1]];
  map.writeOccupancy(cells, origin, (col) => col === 30);
  expect(sample()).toEqual([255, 0]);
  map.writeOccupancy(cells, origin, (col) => col === 29);
  expect(sample()).toEqual([0, 255]);
  map.dispose();
});
