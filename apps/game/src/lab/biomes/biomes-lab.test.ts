import { DEEP_FLOOR } from "@/three/terrain/deep-floor-material";
import { layerBiomePaint, TerrainBiomeMap } from "@/three/terrain/terrain-biome-map";
import { prepareTerrainPage } from "@/three/terrain/terrain-page-builder";
import { sharedWords, BiomeType, TROOP_TIERS, TroopType, deepSites } from "@bibliothecadao/types";
import { describe, expect, it } from "vitest";
import { MAP_SITES } from "@/config/map-sites";
import { getStructureModelPaths } from "@/three/constants/scene-constants";
import { FRONTIER_BEASTS } from "@/three/structures/frontier-beast";
import { HYPERSTRUCTURE_MODEL_PATH } from "@/three/structures/hyperstructure-design";
import { REALM_ASSETS } from "@/three/structures/realm-design";
import { SPIRE_LAYER_VARIANTS } from "@/three/structures/spire-layer";
import {
  biomesLabTerrainRequest,
  placeBiomesLabFloor,
  readBiomesLabSettings,
  BIOMES_LAB_BEASTS,
  BIOMES_LAB_BIOMES,
  BIOMES_LAB_LAYERS,
  BIOMES_LAB_STRUCTURES,
  BIOMES_LAB_TROOPS,
} from "./biomes-lab-catalog";

describe("the biomes lab shows every member of each catalog", () => {
  it("offers the four layers, every biome and every troop at every tier", () => {
    expect(BIOMES_LAB_LAYERS.map((layer) => layer.name)).toEqual([...sharedWords.layerNames]);
    expect(BIOMES_LAB_LAYERS.map((layer) => layer.place)).toEqual([null, "veil", "hollow", "deep"]);
    expect(new Set(BIOMES_LAB_BIOMES)).toEqual(new Set(Object.values(BiomeType).filter((b) => b !== BiomeType.None)));
    expect(BIOMES_LAB_TROOPS).toHaveLength(Object.values(TroopType).length * TROOP_TIERS.length);
    for (const category of Object.values(TroopType))
      for (const tier of TROOP_TIERS) expect(BIOMES_LAB_TROOPS).toContainEqual({ category, tier });
  });

  it("stands every beast and every structure, site and spire the map draws", () => {
    expect(new Set(BIOMES_LAB_BEASTS)).toEqual(new Set(Object.keys(FRONTIER_BEASTS)));
    const shownPaths = new Set(BIOMES_LAB_STRUCTURES.flatMap((entry) => (entry.kind === "model" ? [entry.path] : [])));
    for (const asset of REALM_ASSETS) expect(shownPaths).toContain(asset.path);
    for (const path of Object.values(getStructureModelPaths()).flat())
      if (path !== HYPERSTRUCTURE_MODEL_PATH) expect(shownPaths).toContain(path);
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

it("paints the first board from the heart to the gate on the lab map", () => {
  const settings = readBiomesLabSettings(new URLSearchParams("layer=3"));
  const page = prepareTerrainPage(biomesLabTerrainRequest(settings));
  placeBiomesLabFloor(page.request);
  expect(DEEP_FLOOR.center.value.toArray()).toEqual([0, 0]);
  expect(DEEP_FLOOR.ringSpacing.value).toBe(5);
  expect(DEEP_FLOOR.ashShelf.value).toBe(12.5);
  expect(DEEP_FLOOR.edgeRadius.value).toBe(50.5);
  expect(DEEP_FLOOR.edgeFade.value).toBe(8);
  const { cells, halo, mapCenter, climate } = page.request;
  const map = new TerrainBiomeMap();
  map.writeLayers([...cells, ...halo], page.origin, mapCenter, climate);
  expect([0, 3, 5, 10, 15].map((col) => map.read(col - page.origin.col, -page.origin.row).biome)).toEqual(
    (["glass", "coal", "cinder", "basalt", "ash"] as const).map(layerBiomePaint),
  );
  map.texture.dispose();
});
