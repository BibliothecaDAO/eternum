import { BiomeType } from "@bibliothecadao/types";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

import { terrainCellOf } from "./terrain-cell";

it("explores a cell exactly when it has a biome, as the map reads its tiles", () => {
  const cell = { col: 3, row: 4, occupied: false, previewBiome: BiomeType.Taiga };
  expect(terrainCellOf({ ...cell, biome: BiomeType.Taiga }).explored).toBe(true);
  expect(terrainCellOf({ ...cell, biome: null }).explored).toBe(false);
});

it("builds every terrain cell the game draws through terrainCellOf, never with its exploration set by hand", () => {
  const source = fileURLToPath(new URL("../..", import.meta.url));
  const handSet = readdirSync(source, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
    .filter((file) => {
      const text = readFileSync(join(source, file), "utf8");
      return /previewBiome[^;]*?explored:|explored:[^;]*?previewBiome/s.test(
        text.replace(/explored: cell\.biome !== null/g, ""),
      );
    });
  expect(handSet).toEqual([]);
});
