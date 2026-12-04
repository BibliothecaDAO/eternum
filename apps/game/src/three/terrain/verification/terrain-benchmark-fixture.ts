import { NEUTRAL_BIOME_CLIMATE, type BiomeClimateConfig } from "@bibliothecadao/eternum";
import { BiomeType } from "@bibliothecadao/types";

import { hashTerrainCoordinates, terrainHashToUnitFloat } from "../terrain-hash";
import { chunkKeyOf } from "../../utils/chunk-geometry";

const TERRAIN_BENCHMARK_FIXTURE_ID = "fullscreen-balanced-v2";
const TERRAIN_BENCHMARK_PAGE_SIZE = 24;
const TERRAIN_BENCHMARK_PAGE_ORIGIN = Object.freeze({ col: -12, row: -12 });
export const TERRAIN_BENCHMARK_PAGE_COLUMNS = 12;
export const TERRAIN_BENCHMARK_PAGE_ROWS = 12;
export const TERRAIN_BENCHMARK_CELL_COLUMNS = TERRAIN_BENCHMARK_PAGE_COLUMNS * TERRAIN_BENCHMARK_PAGE_SIZE;
export const TERRAIN_BENCHMARK_CELL_ROWS = TERRAIN_BENCHMARK_PAGE_ROWS * TERRAIN_BENCHMARK_PAGE_SIZE;

interface TerrainBenchmarkCell {
  biomeKey: string;
  col: number;
  occupied: boolean;
  row: number;
}

interface TerrainBenchmarkFixture {
  climate: BiomeClimateConfig;
  fingerprint: string;
  pageColumns: number;
  pageRows: number;
  pages: ReadonlyMap<string, readonly TerrainBenchmarkCell[]>;
}

const CLIMATE = Object.freeze({ ...NEUTRAL_BIOME_CLIMATE, elevation_seed: 137, moisture_seed: 991 });
const MIN_PAGE_COL = -Math.floor(TERRAIN_BENCHMARK_PAGE_COLUMNS / 2);
const MIN_PAGE_ROW = -Math.floor(TERRAIN_BENCHMARK_PAGE_ROWS / 2);
const MAX_PAGE_COL = MIN_PAGE_COL + TERRAIN_BENCHMARK_PAGE_COLUMNS - 1;
const MAX_PAGE_ROW = MIN_PAGE_ROW + TERRAIN_BENCHMARK_PAGE_ROWS - 1;
const BENCHMARK_BIOMES = Object.freeze([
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

export function createTerrainBenchmarkFixture(): TerrainBenchmarkFixture {
  const pages = new Map<string, readonly TerrainBenchmarkCell[]>();
  for (let pageRow = MIN_PAGE_ROW; pageRow <= MAX_PAGE_ROW; pageRow += 1) {
    for (let pageCol = MIN_PAGE_COL; pageCol <= MAX_PAGE_COL; pageCol += 1) {
      pages.set(terrainBenchmarkPageKey(pageCol, pageRow), createPageCells(pageCol, pageRow));
    }
  }
  return {
    climate: { ...CLIMATE },
    fingerprint: TERRAIN_BENCHMARK_FIXTURE_ID,
    pageColumns: TERRAIN_BENCHMARK_PAGE_COLUMNS,
    pageRows: TERRAIN_BENCHMARK_PAGE_ROWS,
    pages,
  };
}

function terrainBenchmarkPageKey(col: number, row: number): string {
  const startCol = TERRAIN_BENCHMARK_PAGE_ORIGIN.col + col * TERRAIN_BENCHMARK_PAGE_SIZE;
  const startRow = TERRAIN_BENCHMARK_PAGE_ORIGIN.row + row * TERRAIN_BENCHMARK_PAGE_SIZE;
  return chunkKeyOf(startRow, startCol);
}

function createPageCells(pageCol: number, pageRow: number): TerrainBenchmarkCell[] {
  const startCol = TERRAIN_BENCHMARK_PAGE_ORIGIN.col + pageCol * TERRAIN_BENCHMARK_PAGE_SIZE;
  const startRow = TERRAIN_BENCHMARK_PAGE_ORIGIN.row + pageRow * TERRAIN_BENCHMARK_PAGE_SIZE;
  return Array.from({ length: TERRAIN_BENCHMARK_PAGE_SIZE ** 2 }, (_, index) => {
    const col = startCol + (index % TERRAIN_BENCHMARK_PAGE_SIZE);
    const row = startRow + Math.floor(index / TERRAIN_BENCHMARK_PAGE_SIZE);
    const biome = resolveBenchmarkBiome(col, row);
    return {
      biomeKey: biome,
      col,
      occupied: isBenchmarkStructureCell(col, row, biome),
      row,
    };
  });
}

function resolveBenchmarkBiome(col: number, row: number): BiomeType {
  const normalizedCol = (col - MIN_PAGE_COL * TERRAIN_BENCHMARK_PAGE_SIZE) / TERRAIN_BENCHMARK_CELL_COLUMNS;
  const normalizedRow = (row - MIN_PAGE_ROW * TERRAIN_BENCHMARK_PAGE_SIZE) / TERRAIN_BENCHMARK_CELL_ROWS;
  const warpedCol = normalizedCol + Math.sin(row * 0.045) * 0.035 + Math.sin((col + row) * 0.021) * 0.02;
  const warpedRow = normalizedRow + Math.sin(col * 0.038) * 0.04;
  const regionCol = clampRegion(Math.floor(warpedCol * 4), 4);
  const regionRow = clampRegion(Math.floor(warpedRow * 4), 4);
  return BENCHMARK_BIOMES[regionRow * 4 + regionCol];
}

function isBenchmarkStructureCell(col: number, row: number, biome: BiomeType): boolean {
  if (biome === BiomeType.DeepOcean || biome === BiomeType.Ocean || biome === BiomeType.Beach) return false;
  const occupation = terrainHashToUnitFloat(
    hashTerrainCoordinates({ col, row, elevationSeed: 137, moistureSeed: 991, salt: "terrain-benchmark-occupied-v1" }),
  );
  return occupation > 0.9975;
}

function clampRegion(value: number, count: number): number {
  return Math.min(count - 1, Math.max(0, value));
}
