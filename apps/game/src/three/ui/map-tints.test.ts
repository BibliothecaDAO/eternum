import { configManager, NEUTRAL_BIOME_CLIMATE } from "@bibliothecadao/eternum";
import { BiomeIdToType, BiomeType } from "@bibliothecadao/types";
import { expect, it, vi } from "vitest";

import { nonEmpty } from "@/testing/non-empty";
import { LAYER_BIOME_LOOKS, layerBiomeAt } from "../terrain/layer-biomes";
import { terrainBiomeTones } from "../terrain/terrain-palette";
import { groundTint } from "./map-tints";
import { colorOf } from "./ui-node";

const RULES = { spacing: 100 };

it("paints each biome on the small map in its ground's own colour", () => {
  const biomes = Object.entries(BiomeIdToType).filter(([, biome]) => biome !== BiomeType.None);
  for (const [id, biome] of nonEmpty(biomes))
    expect(groundTint(0, { col: 0, row: 0, biome: Number(id) }, RULES, 1), biome).toEqual(
      colorOf(`#${terrainBiomeTones(biome).body.getHexString()}`, 1),
    );
});

it("shows a rain forest green", () => {
  const id = Number(Object.entries(BiomeIdToType).find(([, biome]) => biome === BiomeType.TropicalRainForest)![0]);
  const [red, green, blue] = groundTint(0, { col: 0, row: 0, biome: id }, RULES, 1);
  expect(green).toBeGreaterThan(Math.max(red, blue));
});

it.each([1, 2] as const)("paints the small map of layer %i in that layer's own ground, not the Surface's", (layer) => {
  vi.spyOn(configManager, "getBiomeClimateConfig").mockReturnValue(NEUTRAL_BIOME_CLIMATE);
  const tile = { col: 12, row: 40, biome: 11 };
  const own =
    LAYER_BIOME_LOOKS[
      layerBiomeAt(layer, tile.col, tile.row, { ...NEUTRAL_BIOME_CLIMATE, layerCentre: { col: 50, row: 50 } })
    ].tones[1];
  expect(groundTint(layer, tile, RULES, 1)).toEqual(colorOf(own, 1));
  expect(groundTint(layer, tile, RULES, 1)).not.toEqual(groundTint(0, tile, RULES, 1));
});
