import { BiomeType } from "@bibliothecadao/types";
import { expect, it } from "vitest";

import { isExploredCell } from "./terrain-cell";

it("reads a cell as explored exactly when it has a biome, and a missing cell as unexplored", () => {
  expect(isExploredCell({ biome: BiomeType.Taiga })).toBe(true);
  expect(isExploredCell({ biome: null })).toBe(false);
  expect(isExploredCell(undefined)).toBe(false);
});
