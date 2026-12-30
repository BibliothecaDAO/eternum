import { NEUTRAL_BIOME_CLIMATE } from "@bibliothecadao/eternum";
import { BiomeType, getNeighborHexes } from "@bibliothecadao/types";

import { chunkKeyOf } from "../utils/chunk-geometry";
import { hexCellKey } from "./hex-cell-key";
import { terrainHexToWorld, type TerrainWorldCoordinate } from "./terrain-coordinates";
import { buildTerrainRoadSegments } from "./terrain-roads";
import { MAX_TERRAIN_SETTLEMENT_INFLUENCE_RADIUS } from "./terrain-settlements";
import type {
  TerrainCellInput,
  TerrainPageRequest,
  TerrainRoadSegment,
  TerrainSettlementAnchor,
} from "./terrain-types";
import type { WorldmapProceduralPresentationInput } from "./worldmap-procedural-terrain";

interface WorldmapTerrainPageCells {
  cells: TerrainCellInput[];
  pageKey: string;
  startCol: number;
  startRow: number;
}

interface WorldmapTerrainPagePartition {
  cells: TerrainCellInput[];
  cellsByKey: ReadonlyMap<number, TerrainCellInput>;
  pages: WorldmapTerrainPageCells[];
}

interface WorldBounds {
  maxX: number;
  maxZ: number;
  minX: number;
  minZ: number;
}

const BIOME_VALUES = new Set<string>(Object.values(BiomeType));
const ROAD_PAGE_PADDING = 1.5;

export function partitionWorldmapTerrainPages(
  input: WorldmapProceduralPresentationInput,
): WorldmapTerrainPagePartition {
  requirePageSize(input.pageWidth, "width");
  requirePageSize(input.pageHeight, "height");
  requirePageOrigin(input.pageOrigin);
  const cells = input.cells.map(toTerrainCell);
  const pagesByKey = new Map<number, WorldmapTerrainPageCells>();
  const cellsByKey = new Map<number, TerrainCellInput>();
  for (const cell of cells) {
    resolvePageCells(pagesByKey, cell, input).cells.push(cell);
    cellsByKey.set(hexCellKey(cell.col, cell.row), cell);
  }
  return {
    cells,
    cellsByKey,
    pages: Array.from(pagesByKey.values())
      .filter((page) => !input.visiblePageKeys || input.visiblePageKeys.includes(page.pageKey))
      .toSorted((left, right) => left.startRow - right.startRow || left.startCol - right.startCol),
  };
}

export function buildWorldmapTerrainRoadSegments(
  input: WorldmapProceduralPresentationInput,
  partition: WorldmapTerrainPagePartition,
): TerrainRoadSegment[] {
  return buildTerrainRoadSegments({ anchors: input.roadAnchors ?? [], cellsByKey: partition.cellsByKey });
}

export function buildWorldmapTerrainPageRequest(
  input: WorldmapProceduralPresentationInput,
  partition: WorldmapTerrainPagePartition,
  page: WorldmapTerrainPageCells,
  roadSegments: readonly TerrainRoadSegment[],
): TerrainPageRequest {
  const cells = canonicalTerrainCells(page.cells);
  const bounds = resolvePageWorldBounds(cells);
  return {
    cells,
    climate: input.climate ?? NEUTRAL_BIOME_CLIMATE,
    surfacePresentation: input.surfacePresentation,
    halo: resolvePageHalo(cells, partition.cellsByKey),
    mapCenter: input.mapCenter,
    pageKey: page.pageKey,
    propDensityMultiplier: input.propDensityMultiplier,
    roadSegments: resolvePageRoadSegments(bounds, roadSegments),
    settlementAnchors: resolvePageSettlementAnchors(bounds, input.settlementAnchors ?? []),
    strictBiomeParity: false,
    subdivisions: input.subdivisions ?? 3,
  };
}

function resolvePageCells(
  pagesByKey: Map<number, WorldmapTerrainPageCells>,
  cell: TerrainCellInput,
  input: WorldmapProceduralPresentationInput,
): WorldmapTerrainPageCells {
  const startCol = resolvePageStart(cell.col, input.pageOrigin.col, input.pageWidth);
  const startRow = resolvePageStart(cell.row, input.pageOrigin.row, input.pageHeight);
  const key = hexCellKey(startCol, startRow);
  let page = pagesByKey.get(key);
  if (!page) {
    page = { cells: [], pageKey: chunkKeyOf(startRow, startCol), startCol, startRow };
    pagesByKey.set(key, page);
  }
  return page;
}

function resolvePageStart(coordinate: number, origin: number, size: number): number {
  return Math.floor((coordinate - origin) / size) * size + origin;
}

function resolvePageHalo(
  pageCells: readonly TerrainCellInput[],
  cellsByKey: ReadonlyMap<number, TerrainCellInput>,
): TerrainCellInput[] {
  const ownedKeys = new Set(pageCells.map((cell) => hexCellKey(cell.col, cell.row)));
  const haloByKey = new Map<number, TerrainCellInput>();
  for (const cell of pageCells) {
    for (const neighbor of getNeighborHexes(cell.col, cell.row)) {
      const key = hexCellKey(neighbor.col, neighbor.row);
      const candidate = cellsByKey.get(key);
      if (candidate && !ownedKeys.has(key)) haloByKey.set(key, candidate);
    }
  }
  return canonicalTerrainCells(Array.from(haloByKey.values()));
}

function resolvePageRoadSegments(
  bounds: WorldBounds,
  roadSegments: readonly TerrainRoadSegment[],
): TerrainRoadSegment[] {
  const reach = expandWorldBounds(bounds, ROAD_PAGE_PADDING);
  return roadSegments.filter(
    ({ start, end }) =>
      Math.max(start[0], end[0]) >= reach.minX &&
      Math.min(start[0], end[0]) <= reach.maxX &&
      Math.max(start[1], end[1]) >= reach.minZ &&
      Math.min(start[1], end[1]) <= reach.maxZ,
  );
}

function resolvePageSettlementAnchors(
  bounds: WorldBounds,
  anchors: readonly TerrainSettlementAnchor[],
): TerrainSettlementAnchor[] {
  const reach = expandWorldBounds(bounds, MAX_TERRAIN_SETTLEMENT_INFLUENCE_RADIUS);
  return anchors
    .filter(({ col, row }) => containsWorldPoint(reach, terrainHexToWorld(col, row)))
    .toSorted((left, right) => left.structureId.localeCompare(right.structureId));
}

function resolvePageWorldBounds(cells: readonly TerrainCellInput[]): WorldBounds {
  const bounds = { maxX: -Infinity, maxZ: -Infinity, minX: Infinity, minZ: Infinity };
  for (const { col, row } of cells) {
    const { x, z } = terrainHexToWorld(col, row);
    bounds.minX = Math.min(bounds.minX, x);
    bounds.maxX = Math.max(bounds.maxX, x);
    bounds.minZ = Math.min(bounds.minZ, z);
    bounds.maxZ = Math.max(bounds.maxZ, z);
  }
  return bounds;
}

function expandWorldBounds(bounds: WorldBounds, padding: number): WorldBounds {
  return {
    maxX: bounds.maxX + padding,
    maxZ: bounds.maxZ + padding,
    minX: bounds.minX - padding,
    minZ: bounds.minZ - padding,
  };
}

function containsWorldPoint(bounds: WorldBounds, point: TerrainWorldCoordinate): boolean {
  return point.x >= bounds.minX && point.x <= bounds.maxX && point.z >= bounds.minZ && point.z <= bounds.maxZ;
}

function toTerrainCell(cell: WorldmapProceduralPresentationInput["cells"][number]): TerrainCellInput {
  const biome = resolveBiomeKey(cell.biomeKey);
  return {
    ...(cell.surfacePresentation ? { surfacePresentation: cell.surfacePresentation } : {}),
    ...(cell.deepZone ? { deepZone: cell.deepZone } : {}),
    biome,
    col: cell.col,
    occupied: cell.occupied,
    previewBiome: biome,
    row: cell.row,
    ...(cell.underMist ? { underMist: cell.underMist } : {}),
  };
}

function resolveBiomeKey(biomeKey: string): BiomeType | null {
  if (biomeKey === "Outline" || biomeKey === "Empty") return null;
  const normalized = biomeKey.endsWith("Alt") ? biomeKey.slice(0, -3) : biomeKey;
  return BIOME_VALUES.has(normalized) && normalized !== BiomeType.None ? (normalized as BiomeType) : null;
}

function canonicalTerrainCells(cells: readonly TerrainCellInput[]): TerrainCellInput[] {
  return cells.toSorted((left, right) => left.row - right.row || left.col - right.col);
}

function requirePageOrigin(origin: WorldmapProceduralPresentationInput["pageOrigin"]): void {
  if (!Number.isInteger(origin.col) || !Number.isInteger(origin.row)) {
    throw new Error("Worldmap procedural terrain page origin must use integer coordinates");
  }
}

function requirePageSize(value: number, axis: string): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`Worldmap procedural terrain page ${axis} must be a positive integer`);
  }
}
