import type { BiomeType } from "@bibliothecadao/types";

import type { TerrainCellInput } from "./terrain-types";

export const isExploredCell = <Cell extends Pick<TerrainCellInput, "biome">>(
  cell: Cell | undefined,
): cell is Cell & { biome: BiomeType } => cell !== undefined && cell.biome !== null;

export const isDiscoveredCell = <Cell extends Pick<TerrainCellInput, "biome" | "underMist">>(
  cell: Cell | undefined,
): cell is Cell & { biome: BiomeType } => isExploredCell(cell) && !cell.underMist;
