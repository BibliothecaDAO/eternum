import { NEUTRAL_BIOME_CLIMATE } from "@bibliothecadao/eternum";
import { BiomeType, StructureType } from "@bibliothecadao/types";

import type { TerrainCellInput, TerrainPageRequest, TerrainSettlementAnchor } from "../terrain-types";

const ALL_BIOMES_FIXTURE_ID = "all-biomes-game-scale-v2";
const ALL_BIOMES_COLUMNS = 20;
const ALL_BIOMES_ROWS = 16;
const COAST_COLUMNS = 18;
const COAST_ROWS = 12;
const COAST_SETTLEMENT = { col: 10, row: 6 };

const BIOME_REGION_COLUMNS = 4;
const BIOME_REGION_WIDTH = ALL_BIOMES_COLUMNS / BIOME_REGION_COLUMNS;
const BIOME_REGION_HEIGHT = ALL_BIOMES_ROWS / 4;
const SHOWCASE_BIOME_GRID = Object.freeze([
  BiomeType.DeepOcean,
  BiomeType.Ocean,
  BiomeType.Beach,
  BiomeType.SubtropicalDesert,
  BiomeType.TropicalRainForest,
  BiomeType.TropicalSeasonalForest,
  BiomeType.Grassland,
  BiomeType.TemperateDesert,
  BiomeType.TemperateRainForest,
  BiomeType.TemperateDeciduousForest,
  BiomeType.Shrubland,
  BiomeType.Bare,
  BiomeType.Taiga,
  BiomeType.Tundra,
  BiomeType.Snow,
  BiomeType.Scorched,
] as const);

export function createAllBiomesTerrainRequest(): TerrainPageRequest {
  return {
    cells: createShowcaseCells(),
    climate: { ...NEUTRAL_BIOME_CLIMATE, elevation_seed: 137, moisture_seed: 991 },
    halo: [],
    mapCenter: 0,
    pageKey: ALL_BIOMES_FIXTURE_ID,
    roadSegments: [],
    settlementAnchors: [],
    strictBiomeParity: false,
    subdivisions: 2,
  };
}

export function createTropicalCoastTerrainRequest(): TerrainPageRequest {
  return coastRequest("tropical-coast", createCoastCells());
}

export function createFoggedCoastTerrainRequest(): TerrainPageRequest {
  return coastRequest(
    "fog-coast",
    createCoastCells().map((cell) => (isCoastCellExplored(cell.col, cell.row) ? cell : concealCell(cell))),
  );
}

function coastRequest(name: string, cells: TerrainCellInput[]): TerrainPageRequest {
  return {
    cells,
    climate: { ...NEUTRAL_BIOME_CLIMATE, elevation_seed: 137, moisture_seed: 991 },
    halo: [],
    mapCenter: 0,
    pageKey: `terrain-anchor:${name}`,
    roadSegments: [],
    settlementAnchors: createCellSettlementAnchors(cells),
    strictBiomeParity: false,
    subdivisions: 3,
  };
}

function createCellSettlementAnchors(
  cells: readonly { col: number; occupied: boolean; row: number }[],
): TerrainSettlementAnchor[] {
  return cells
    .filter(({ occupied }) => occupied)
    .map(({ col, row }) => ({
      col,
      level: 1,
      row,
      structureId: `fixture:${col}:${row}`,
      structureType: StructureType.Realm,
    }));
}

const isCoastCellExplored = (col: number, row: number): boolean => col > 3 + Math.sin(row * 0.65) * 1.6 && row < 10;

function concealCell(cell: TerrainCellInput) {
  return { ...cell, biome: null, occupied: false, previewBiome: cell.previewBiome };
}

function createShowcaseCells() {
  return Array.from({ length: ALL_BIOMES_COLUMNS * ALL_BIOMES_ROWS }, (_, index) => {
    const col = index % ALL_BIOMES_COLUMNS;
    const row = Math.floor(index / ALL_BIOMES_COLUMNS);
    const biome = resolveShowcaseBiome(col, row);
    return {
      biome,
      col,
      occupied: false,
      previewBiome: biome,
      row,
    };
  });
}

function resolveShowcaseBiome(col: number, row: number): BiomeType {
  const warpedCol = col + Math.sin(row * 0.72) * 0.65 + Math.sin((col + row) * 0.31) * 0.35;
  const warpedRow = row + Math.sin(col * 0.51) * 0.55;
  const regionCol = clampRegion(Math.floor(warpedCol / BIOME_REGION_WIDTH), BIOME_REGION_COLUMNS);
  const regionRow = clampRegion(Math.floor(warpedRow / BIOME_REGION_HEIGHT), SHOWCASE_BIOME_GRID.length / 4);
  return SHOWCASE_BIOME_GRID[regionRow * BIOME_REGION_COLUMNS + regionCol];
}

function createCoastCells() {
  return Array.from({ length: COAST_COLUMNS * COAST_ROWS }, (_, index) => {
    const col = index % COAST_COLUMNS;
    const row = Math.floor(index / COAST_COLUMNS);
    const biome = resolveCoastBiome(col, row);
    return {
      biome,
      col,
      occupied: col === COAST_SETTLEMENT.col && row === COAST_SETTLEMENT.row,
      previewBiome: biome,
      row,
    };
  });
}

function resolveCoastBiome(col: number, row: number): BiomeType {
  const x = col / (COAST_COLUMNS - 1);
  const y = row / (COAST_ROWS - 1);
  const warp = Math.sin(row * 0.82 + col * 0.21) * 0.045 + Math.sin(col * 0.47) * 0.035;
  if (x + warp < 0.16) return BiomeType.DeepOcean;
  if (x + warp < 0.3) return BiomeType.Ocean;
  if (x + warp < 0.4) return BiomeType.Beach;
  return y + warp < 0.48 ? BiomeType.TropicalRainForest : BiomeType.TropicalSeasonalForest;
}

function clampRegion(value: number, count: number): number {
  return Math.min(count - 1, Math.max(0, value));
}
