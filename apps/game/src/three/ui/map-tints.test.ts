import { BiomeIdToType, BiomeType } from "@bibliothecadao/types";
import { expect, it } from "vitest";

import { nonEmpty } from "@/testing/non-empty";
import { terrainBiomeTones } from "../terrain/terrain-palette";
import { groundTint } from "./map-tints";
import { colorOf } from "./ui-node";

it("paints each biome on the small map in its ground's own colour", () => {
  const biomes = Object.entries(BiomeIdToType).filter(([, biome]) => biome !== BiomeType.None);
  for (const [id, biome] of nonEmpty(biomes))
    expect(groundTint(Number(id), 1), biome).toEqual(colorOf(`#${terrainBiomeTones(biome).body.getHexString()}`, 1));
});

it("shows a rain forest green", () => {
  const id = Number(Object.entries(BiomeIdToType).find(([, biome]) => biome === BiomeType.TropicalRainForest)![0]);
  const [red, green, blue] = groundTint(id, 1);
  expect(green).toBeGreaterThan(Math.max(red, blue));
});
