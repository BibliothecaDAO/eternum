import { BiomeType } from "@bibliothecadao/types";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, expect, it } from "vitest";

import { nonEmpty } from "@/testing/non-empty";
import { BACKEND_LOOKS } from "../backend-looks";
import { CLIP_TROOP_MODELS } from "../characters/clip-troops/clip-troop-models";
import { settleGraphics } from "../render-profile";
import { FRONTIER_BEASTS } from "../structures/frontier-beast";
import { creatureForBiome } from "../terrain/creatures/biome-creature-catalog";
import { qualityModelPath } from "./quality-model";

const COMPUTER = { look: BACKEND_LOOKS["webgl2-fallback"], compilesShadersSynchronously: false, isPhone: false };

afterEach(() => void settleGraphics(COMPUTER));

it("gives Low a light model of every troop, beast and animal, and the other qualities the whole one", () => {
  const biomes = Object.values(BiomeType).filter((biome) => typeof biome === "number");
  const animals = new Set(biomes.map(creatureForBiome).filter((species) => species !== null));
  const files = nonEmpty([
    ...Object.values(CLIP_TROOP_MODELS).map(({ file }) => file),
    ...Object.values(FRONTIER_BEASTS).map(({ path }) => path.replace("/models/", "")),
    ...[...animals].map((species) => `biome-creatures/${species}.glb`),
  ]);
  settleGraphics(COMPUTER);
  expect(files.map(qualityModelPath)).toEqual(files.map((file) => `/models/${file}`));

  settleGraphics({ ...COMPUTER, isPhone: true, memoryGb: 2 });
  const light = files.map(qualityModelPath);
  expect(light[0]).toBe("/models/troops/low/knight-t1.glb");
  expect(nonEmpty(light).filter((path) => !existsSync(resolve(`public${path}`)))).toEqual([]);
});
