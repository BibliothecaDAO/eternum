import { describe, expect, it } from "vitest";

import {
  TERRAIN_BENCHMARK_CELL_COLUMNS,
  TERRAIN_BENCHMARK_CELL_ROWS,
  TERRAIN_BENCHMARK_PAGE_COLUMNS,
  TERRAIN_BENCHMARK_PAGE_ROWS,
  createTerrainBenchmarkFixture,
} from "./terrain-benchmark-fixture";

describe("terrain benchmark fixture", () => {
  it("creates a deterministic traversal world with a one-page coverage guard band", () => {
    const first = createTerrainBenchmarkFixture();
    const second = createTerrainBenchmarkFixture();
    const cells = Array.from(first.pages.values()).flat();

    expect(first.pages.size).toBe(TERRAIN_BENCHMARK_PAGE_COLUMNS * TERRAIN_BENCHMARK_PAGE_ROWS);
    expect(cells).toHaveLength(TERRAIN_BENCHMARK_CELL_COLUMNS * TERRAIN_BENCHMARK_CELL_ROWS);
    expect(new Set(cells.map(({ biomeKey }) => biomeKey))).toHaveLength(16);
    expect(first).toEqual(second);
  });
});
