import type { TerrainCellInput } from "./terrain-types";

export const terrainCellOf = (cell: Omit<TerrainCellInput, "explored">): TerrainCellInput => ({
  ...cell,
  explored: cell.biome !== null,
});
