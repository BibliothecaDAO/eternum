import { BiomeType, LAYER_NAMES, TROOP_TIERS, TroopType, deepSites } from "@bibliothecadao/types";
import { describe, expect, it } from "vitest";
import { MAP_SITES } from "@/config/map-sites";
import { getStructureModelPaths } from "@/three/constants/scene-constants";
import { FRONTIER_BEASTS, FRONTIER_BEAST_PATHS } from "@/three/structures/frontier-beast";
import { HYPERSTRUCTURE_MODEL_PATH } from "@/three/structures/hyperstructure-design";
import { REALM_ASSETS } from "@/three/structures/realm-design";
import { SPIRE_LAYER_VARIANTS } from "@/three/structures/spire-layer";
import {
  BIOMES_LAB_BANDS,
  BIOMES_LAB_BEASTS,
  BIOMES_LAB_BIOMES,
  BIOMES_LAB_LAYERS,
  BIOMES_LAB_STRUCTURES,
  BIOMES_LAB_TROOPS,
  DEFAULT_BIOMES_LAB_SETTINGS,
  biomesLabSlots,
  biomesLabTerrainRequest,
  judgeHeightPlane,
  readBiomesLabSettings,
  writeBiomesLabSettings,
} from "./biomes-lab-catalog";
import { isExploredCell } from "@/three/terrain/terrain-cell";

describe("the biomes lab shows every member of each catalog", () => {
  it("offers the four layers, every biome and every troop at every tier", () => {
    expect(BIOMES_LAB_LAYERS.map((layer) => layer.name)).toEqual([...LAYER_NAMES]);
    expect(BIOMES_LAB_LAYERS.map((layer) => layer.place)).toEqual([null, "veil", "hollow", "deep"]);
    expect(new Set(BIOMES_LAB_BIOMES)).toEqual(new Set(Object.values(BiomeType).filter((b) => b !== BiomeType.None)));
    expect(BIOMES_LAB_TROOPS).toHaveLength(Object.values(TroopType).length * TROOP_TIERS.length);
    for (const category of Object.values(TroopType))
      for (const tier of TROOP_TIERS) expect(BIOMES_LAB_TROOPS).toContainEqual({ category, tier });
  });

  it("stands all nineteen beasts and every structure, site and spire the map draws", () => {
    expect(BIOMES_LAB_BEASTS).toHaveLength(19);
    expect(new Set(BIOMES_LAB_BEASTS)).toEqual(new Set(Object.keys(FRONTIER_BEASTS)));
    const shownPaths = new Set(BIOMES_LAB_STRUCTURES.flatMap((entry) => (entry.kind === "model" ? [entry.path] : [])));
    for (const asset of REALM_ASSETS) expect(shownPaths).toContain(asset.path);
    const beastPaths = new Set(FRONTIER_BEAST_PATHS);
    for (const path of Object.values(getStructureModelPaths()).flat())
      if (!beastPaths.has(path) && path !== HYPERSTRUCTURE_MODEL_PATH) expect(shownPaths).toContain(path);
    const kinds = BIOMES_LAB_STRUCTURES.map((entry) => entry.kind);
    expect(kinds.filter((kind) => kind === "hyperstructure")).toHaveLength(1);
    expect(BIOMES_LAB_STRUCTURES.flatMap((entry) => (entry.kind === "site" ? [entry.site] : []))).toEqual(
      MAP_SITES.map((site) => site.kind),
    );
    expect(BIOMES_LAB_STRUCTURES.flatMap((entry) => (entry.kind === "deep" ? [entry.site.key] : []))).toEqual(
      deepSites.map((site) => site.key),
    );
    expect(BIOMES_LAB_STRUCTURES.flatMap((entry) => (entry.kind === "spire" ? [entry.layer] : []))).toEqual([
      ...SPIRE_LAYER_VARIANTS,
    ]);
    expect(new Set(BIOMES_LAB_STRUCTURES.map((entry) => entry.id)).size).toBe(BIOMES_LAB_STRUCTURES.length);
  });
});

describe("the biomes lab's ground", () => {
  it("lays every biome in the grid of all, and one biome everywhere when one is picked", () => {
    const all = biomesLabTerrainRequest(DEFAULT_BIOMES_LAB_SETTINGS);
    expect(new Set(all.cells.map((cell) => cell.biome))).toEqual(new Set(BIOMES_LAB_BIOMES));
    for (const cell of all.halo) expect(BIOMES_LAB_BIOMES).toContain(cell.biome);
    const snow = biomesLabTerrainRequest({ ...DEFAULT_BIOMES_LAB_SETTINGS, biome: BiomeType.Snow });
    expect(new Set([...snow.cells, ...snow.halo].map((cell) => cell.biome))).toEqual(new Set([BiomeType.Snow]));
  });

  it("draws each layer's surface and hides only the border under the mist", () => {
    const surface = biomesLabTerrainRequest(DEFAULT_BIOMES_LAB_SETTINGS);
    expect(surface.cells.every((cell) => cell.surfacePresentation === undefined && isExploredCell(cell))).toBe(true);
    const hollow = biomesLabTerrainRequest({ ...DEFAULT_BIOMES_LAB_SETTINGS, layer: 2 });
    expect(new Set(hollow.cells.map((cell) => cell.surfacePresentation))).toEqual(new Set([2]));
    const deep = biomesLabTerrainRequest({ ...DEFAULT_BIOMES_LAB_SETTINGS, layer: 3, mist: true });
    expect(deep.cells.every((cell) => cell.surfacePresentation === "deep" && cell.deepZone === "field")).toBe(true);
    expect(isExploredCell(deep.cells.find((cell) => cell.col === 0 && cell.row === 0))).toBe(true);
    expect(deep.cells.find((cell) => cell.col === 15 && cell.row === 0)).toMatchObject({
      biome: null,
      previewBiome: BiomeType.TemperateDeciduousForest,
    });
    for (const cell of [...deep.cells, ...deep.halo]) expect(isExploredCell(cell)).toBe(cell.biome !== null);
    expect(new Set([surface.pageKey, hollow.pageKey, deep.pageKey]).size).toBe(3);
  });
});

describe("the biomes lab's address", () => {
  it("keeps every choice in the URL and reads back what it wrote", () => {
    const chosen = {
      ...DEFAULT_BIOMES_LAB_SETTINGS,
      layer: 3 as const,
      biome: BiomeType.Taiga,
      armies: true,
      beasts: true,
      structures: true,
      time: "night" as const,
      check: true,
      camera: "ground" as const,
    };
    const written = writeBiomesLabSettings(chosen);
    expect(written.toString()).toBe(
      "layer=3&biome=Taiga&time=night&camera=ground&armies=1&beasts=1&structures=1&check=1",
    );
    expect(readBiomesLabSettings(written)).toEqual(chosen);
    expect(writeBiomesLabSettings(DEFAULT_BIOMES_LAB_SETTINGS).toString()).toBe("");
  });

  it("falls back to the defaults for a layer, biome or time it does not know", () => {
    expect(readBiomesLabSettings(new URLSearchParams("layer=9&biome=Lava&time=dawn&camera=sky"))).toEqual(
      DEFAULT_BIOMES_LAB_SETTINGS,
    );
  });
});

describe("the height-plane check", () => {
  it("passes ground under every base and names the worst subject the ground rises over", () => {
    const flat = { label: "Knight T1", baseY: 1, groundYs: [1, 0.98, 1.02] };
    const sunk = { label: "Kingdom", baseY: 0.5, groundYs: [0.5, 0.9, 0.6] };
    expect(judgeHeightPlane([flat])).toEqual({
      pass: true,
      checked: 1,
      worst: { label: "Knight T1", clearance: expect.closeTo(-0.02) },
    });
    expect(judgeHeightPlane([flat, sunk])).toEqual({
      pass: false,
      checked: 2,
      worst: { label: "Kingdom", clearance: expect.closeTo(-0.4) },
    });
    expect(judgeHeightPlane([])).toEqual({ pass: true, checked: 0, worst: null });
  });
});

describe("the biomes lab's layout", () => {
  it("gives every army, beast and structure its own hex, however many the catalogs hold", () => {
    const slots = [
      ...biomesLabSlots(BIOMES_LAB_TROOPS.length, BIOMES_LAB_BANDS.armies),
      ...biomesLabSlots(BIOMES_LAB_BEASTS.length, BIOMES_LAB_BANDS.beasts),
      ...biomesLabSlots(BIOMES_LAB_STRUCTURES.length, BIOMES_LAB_BANDS.structures),
    ];
    expect(slots).toHaveLength(BIOMES_LAB_TROOPS.length + BIOMES_LAB_BEASTS.length + BIOMES_LAB_STRUCTURES.length);
    expect(new Set(slots.map(({ col, row }) => `${col},${row}`)).size).toBe(slots.length);
    expect(biomesLabSlots(30, BIOMES_LAB_BANDS.armies)).toHaveLength(30);
    expect(biomesLabSlots(8, BIOMES_LAB_BANDS.armies).at(-1)).toEqual({ col: -12, row: -6 });
  });
});
