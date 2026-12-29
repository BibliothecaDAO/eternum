import { configManager, NEUTRAL_BIOME_CLIMATE } from "@bibliothecadao/eternum";
import { BiomeIdToType, BiomeType } from "@bibliothecadao/types";
import { expect, it, vi } from "vitest";

import { nonEmpty } from "@/testing/non-empty";
import { DEEP_LAND_TONES } from "../terrain/deep-lands";
import { LAYER_BIOME_LOOKS, layerBiomeAt } from "../terrain/layer-biomes";
import { terrainBiomeTones } from "../terrain/terrain-palette";
import { groundTint } from "./map-tints";
import { colorOf } from "./ui-node";

const MAP = { rules: { spacing: 100 }, deep: null };

it("paints each biome on the small map in its ground's own colour", () => {
  const biomes = Object.entries(BiomeIdToType).filter(([, biome]) => biome !== BiomeType.None);
  for (const [id, biome] of nonEmpty(biomes))
    expect(groundTint(0, { col: 0, row: 0, biome: Number(id) }, MAP, 1), biome).toEqual(
      colorOf(`#${terrainBiomeTones(biome).body.getHexString()}`, 1),
    );
});

it("shows a rain forest green", () => {
  const id = Number(Object.entries(BiomeIdToType).find(([, biome]) => biome === BiomeType.TropicalRainForest)![0]);
  const [red, green, blue] = groundTint(0, { col: 0, row: 0, biome: id }, MAP, 1);
  expect(green).toBeGreaterThan(Math.max(red, blue));
});

it.each([1, 2] as const)("paints the small map of layer %i in that layer's own ground, not the Surface's", (layer) => {
  vi.spyOn(configManager, "getBiomeClimateConfig").mockReturnValue(NEUTRAL_BIOME_CLIMATE);
  const tile = { col: 12, row: 40, biome: 11 };
  const own =
    LAYER_BIOME_LOOKS[
      layerBiomeAt(layer, tile.col, tile.row, { ...NEUTRAL_BIOME_CLIMATE, layerCentre: { col: 50, row: 50 } })
    ].tones[1];
  expect(groundTint(layer, tile, MAP, 1)).toEqual(colorOf(own, 1));
  expect(groundTint(layer, tile, MAP, 1)).not.toEqual(groundTint(0, tile, MAP, 1));
});

it("paints the small map of the Deep ring by ring, from the heart to the edge", () => {
  const deep = { centre: { col: 50, row: 350 }, ringSpacing: 5, edge: 15, troopsLostByRing: [400, 300, 200, 100] };
  const tint = (col: number) => groundTint(3, { col, row: 350 }, { ...MAP, deep }, 1);
  expect([50, 55, 60, 65].map(tint)).toEqual(
    (["glass", "cinder", "basalt", "ash"] as const).map((land) => colorOf(DEEP_LAND_TONES[land].body, 1)),
  );
});
