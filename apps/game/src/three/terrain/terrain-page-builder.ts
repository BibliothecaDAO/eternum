import { BiomeType } from "@bibliothecadao/types";
import { worldOrigin } from "@/three/world-origin";
import { surfaceCode, type EtherealSurface } from "./ethereal-depths";
import { layerOfSurface } from "./layer-biomes";

import { BASALT_SHELL_TRIANGLES, BASALT_SHELL_VERTICES } from "./terrain-basalt";
import type { SurfaceBasaltTransition } from "./terrain-basalt-transition";
import { buildEtherealBorderCell } from "./terrain-ethereal-borders";
import {
  terrainHexCorners,
  terrainHexToWorld,
  terrainNeighborCoordinates,
  snapTerrainCoordinate,
  type TerrainWorldCoordinate,
} from "./terrain-coordinates";
import { TerrainField, type TerrainVisualSample } from "./terrain-field";
import { hexCellKey } from "./hex-cell-key";
import { RIFT_GLOW_RADIUS, RIFT_SUBDIVISIONS, riftCells, sampleRiftGround, type RiftGround } from "./terrain-rift";
import { PRODUCTION_TERRAIN_PROP_DENSITY_MULTIPLIER, prepareTerrainPropInstances } from "./terrain-props";
import { prepareTerrainShroudInstances } from "./terrain-shroud";
import { applySettlementIslands } from "./terrain-settlement-ground";
import type {
  PreparedTerrainPage,
  TerrainBorderBuffers,
  TerrainCellInput,
  TerrainGeometryBuffers,
  TerrainPageRequest,
} from "./terrain-types";
import {
  PROCEDURAL_TERRAIN_STYLE_VERSION,
  getTerrainBorderBufferViews,
  getTerrainGeometryBufferViews,
} from "./terrain-types";
import {
  isTerrainWaterBiome,
  isTerrainWaterCovered,
  resolveTerrainWaterCrossing,
  resolveTerrainWaterDepth,
  TERRAIN_MIN_RENDERED_WATER_DEPTH,
  TERRAIN_WATER_LEVEL,
} from "./terrain-water";
import { isExploredCell } from "@/three/terrain/terrain-cell";

interface GeometryAccumulator {
  basaltWeights: number[];
  rift: number[];
  climate: number[];
  colors: number[];
  tints: number[];
  indices: number[];
  normals: number[];
  positions: number[];
  roughness: number[];
  shore: number[];
  uvs: number[];
  waterDepth: number[];
}

type VertexLook = Pick<
  TerrainVisualSample,
  "height" | "uvOffset" | "normal" | "color" | "roughness" | "shore" | "climate" | "tint"
>;

interface SampledWaterVertex {
  point: TerrainWorldCoordinate;
  sample: TerrainVisualSample;
  waterDepth: number;
}

class TerrainVertexSampler {
  exploredSamples = 0;
  private readonly exploredByCoordinate = new Map<string, TerrainVisualSample>();

  constructor(private readonly field: TerrainField) {}

  sample(cell: TerrainCellInput, point: TerrainWorldCoordinate): TerrainVisualSample {
    const key = `${point.x}:${point.z}`;
    const retained = this.exploredByCoordinate.get(key);
    if (retained) return retained;
    const sample = this.field.sampleVertex(point.x, point.z, cell);
    this.exploredByCoordinate.set(key, sample);
    this.exploredSamples += 1;
    return sample;
  }
}

const DEFAULT_SUBDIVISIONS = 3;

/**
 * The same page as plain explored ground: its cells under their biomes, and nothing laid over them that a build can
 * trip on (settlement islands, roads, props). A cell whose exploration and biome disagree is read by its biome, so an
 * explored tile is never left without ground.
 */
export function plainTerrainPageRequest(request: TerrainPageRequest): TerrainPageRequest {
  return {
    ...request,
    plain: true,
    roadSegments: [],
    settlementAnchors: [],
    strictBiomeParity: false,
    cells: request.cells.map(readCellByItsBiome),
    halo: request.halo.map(readCellByItsBiome),
  };
}

const readCellByItsBiome = (cell: TerrainCellInput): TerrainCellInput => ({
  ...cell,
  previewBiome: cell.biome ?? (cell.previewBiome === BiomeType.None ? PLAIN_PREVIEW_BIOME : cell.previewBiome),
});

/** What an unknown tile is taken for under the fog when its own preview is missing; it is never seen. */
const PLAIN_PREVIEW_BIOME = BiomeType.Grassland;

export function prepareTerrainPage(request: TerrainPageRequest): PreparedTerrainPage {
  const startedAt = performance.now();
  request = applySettlementIslands(request);
  const subdivisions = resolveSubdivisions(request.subdivisions);
  const field = new TerrainField(request);
  const vertexSampler = new TerrainVertexSampler(field);
  const land = createGeometryAccumulator();
  const water = createGeometryAccumulator();
  const basalt: number[] = [];
  const layerRifts: number[] = [];
  const borders = createBorderAccumulator();
  const rifts = riftCells(request.settlementAnchors);
  let fogTerrainCells = 0;

  for (const cell of canonicalCells(request.cells)) {
    if (isExploredCell(cell) && cell.biome) {
      if (request.surfacePresentation === "ethereal" || isLayerSurface(cell.surfacePresentation)) {
        const center = terrainHexToWorld(cell.col, cell.row);
        const tiles = carvesLayerRift(rifts, cell) ? layerRifts : basalt;
        tiles.push(center.x, center.z, surfaceCode(cell.surfacePresentation));
        if (surfaceCode(cell.surfacePresentation) === 0)
          appendBorderCell(borders, buildEtherealBorderCell(cell.col, cell.row));
        continue;
      }
      const stoneAt = spireStoneAt(field.basaltTransition, cell);
      if (isRiftCell(rifts, cell)) appendRiftCellPatch(land, vertexSampler, cell, subdivisions, stoneAt);
      else appendCellPatch(land, vertexSampler, cell, subdivisions, stoneAt, riftGlowNear(rifts, cell));
      if (shouldAppendWaterCellPatch(field, cell)) appendWaterCellPatch(water, vertexSampler, cell, subdivisions);
      continue;
    }
    fogTerrainCells += 1;
    // Unknown space belongs to the single fog backdrop; no competing preview surface is built.
  }

  const buffers = finalizeGeometry(land);
  const waterBuffers = water.positions.length > 0 ? finalizeGeometry(water) : null;
  const basaltInstances = basalt.length ? new Float32Array(basalt) : null;
  const riftInstances = layerRifts.length ? new Float32Array(layerRifts) : null;
  const borderBuffers = borders.positions.length ? finalizeBorders(borders) : null;
  const propInstances = request.plain ? [] : prepareTerrainPropInstances(request, field);
  const shroudInstances = prepareTerrainShroudInstances(request, field);
  const geometryBytes =
    countGeometryBytes(buffers) +
    (waterBuffers ? countGeometryBytes(waterBuffers) : 0) +
    (borderBuffers ? countViewBytes(getTerrainBorderBufferViews(borderBuffers)) : 0) +
    (basaltInstances?.byteLength ?? 0) +
    (riftInstances?.byteLength ?? 0);
  const fingerprint = fingerprintPreparedPage(
    request,
    buffers,
    waterBuffers,
    propInstances,
    shroudInstances,
    basaltInstances,
    riftInstances,
    borderBuffers,
  );
  const prepareMs = performance.now() - startedAt;

  return {
    buffers,
    basaltInstances,
    riftInstances,
    borderBuffers,
    diagnostics: {
      biomeMismatchCount: field.getBiomeMismatchCount(),
      exploredSurfaceSamples: vertexSampler.exploredSamples,
      fogTerrainCells,
      geometryBytes,
      prepareMs,
      roadSegments: request.roadSegments.length,
      settlementSites: request.settlementAnchors.length,
      shroudInstances: shroudInstances.length,
      triangles:
        [buffers, waterBuffers, borderBuffers].reduce((sum, geometry) => sum + (geometry?.indices.length ?? 0), 0) / 3 +
        (basalt.length / 3) * BASALT_SHELL_TRIANGLES,
      vertices:
        [buffers, waterBuffers, borderBuffers].reduce((sum, geometry) => sum + (geometry?.positions.length ?? 0), 0) /
          3 +
        (basalt.length / 3) * BASALT_SHELL_VERTICES,
    },
    fingerprint,
    origin: worldOrigin(),
    propInstances,
    request,
    shroudInstances,
    waterBuffers,
  };
}

function appendWaterCellPatch(
  target: GeometryAccumulator,
  vertexSampler: TerrainVertexSampler,
  cell: TerrainCellInput,
  subdivisions: number,
): void {
  const center = terrainHexToWorld(cell.col, cell.row);
  const corners = terrainHexCorners(cell.col, cell.row);
  for (let wedge = 0; wedge < 6; wedge += 1) {
    forEachSubdividedTriangle(center, corners[wedge], corners[(wedge + 1) % 6], subdivisions, (points) => {
      const polygon = clipTerrainWaterTriangle(
        points.map((point) => sampleWaterVertex(vertexSampler, cell, point)),
        vertexSampler,
        cell,
      );
      appendWaterPolygon(target, polygon);
    });
  }
}

function shouldAppendWaterCellPatch(field: TerrainField, cell: TerrainCellInput): boolean {
  if (isPresentedWaterCell(field, cell.col, cell.row)) return true;
  return terrainNeighborCoordinates(cell.col, cell.row).some(({ col, row }) => isPresentedWaterCell(field, col, row));
}

function isPresentedWaterCell(field: TerrainField, col: number, row: number): boolean {
  const cell = field.getCell(col, row);
  if (!cell) return false;
  return isExploredCell(cell) && isTerrainWaterBiome(cell.biome);
}

function sampleWaterVertex(
  vertexSampler: TerrainVertexSampler,
  cell: TerrainCellInput,
  point: TerrainWorldCoordinate,
): SampledWaterVertex {
  const sample = vertexSampler.sample(cell, point);
  return { point, sample, waterDepth: resolveTerrainWaterDepth(sample.height) };
}

function clipTerrainWaterTriangle(
  triangle: readonly SampledWaterVertex[],
  vertexSampler: TerrainVertexSampler,
  cell: TerrainCellInput,
): SampledWaterVertex[] {
  const clipped: SampledWaterVertex[] = [];
  for (let index = 0; index < triangle.length; index += 1) {
    const current = triangle[index];
    const next = triangle[(index + 1) % triangle.length];
    const currentCovered = isTerrainWaterCovered(current.sample.height);
    const nextCovered = isTerrainWaterCovered(next.sample.height);
    if (currentCovered && nextCovered) clipped.push(next);
    else if (currentCovered) clipped.push(interpolateWaterCrossing(current, next, vertexSampler, cell));
    else if (nextCovered) {
      clipped.push(interpolateWaterCrossing(current, next, vertexSampler, cell));
      clipped.push(next);
    }
  }
  return clipped;
}

function interpolateWaterCrossing(
  start: SampledWaterVertex,
  end: SampledWaterVertex,
  vertexSampler: TerrainVertexSampler,
  cell: TerrainCellInput,
): SampledWaterVertex {
  const progress = resolveTerrainWaterCrossing(start.waterDepth, end.waterDepth);
  const point = {
    x: snapTerrainCoordinate(start.point.x + (end.point.x - start.point.x) * progress),
    z: snapTerrainCoordinate(start.point.z + (end.point.z - start.point.z) * progress),
  };
  return {
    point,
    sample: vertexSampler.sample(cell, point),
    waterDepth: TERRAIN_MIN_RENDERED_WATER_DEPTH,
  };
}

function appendWaterPolygon(target: GeometryAccumulator, polygon: readonly SampledWaterVertex[]): void {
  for (let index = 1; index < polygon.length - 1; index += 1) {
    target.indices.push(
      appendWaterVertex(target, polygon[0]),
      appendWaterVertex(target, polygon[index]),
      appendWaterVertex(target, polygon[index + 1]),
    );
  }
}

function appendWaterVertex(target: GeometryAccumulator, vertex: SampledWaterVertex): number {
  return appendVertex(
    target,
    vertex.point,
    {
      ...vertex.sample,
      height: TERRAIN_WATER_LEVEL,
      normal: [0, 1, 0],
      roughness: 0.24,
      uvOffset: [0, 0],
    },
    vertex.waterDepth,
  );
}

type StoneAt = (point: TerrainWorldCoordinate) => number;

const NO_STONE = (): number => 0;
const NO_RIFT_AT = (): null => null;

const isLayerSurface = (surface: EtherealSurface | undefined): boolean =>
  typeof surface === "number" || surface === "deep";

function spireStoneAt(transition: SurfaceBasaltTransition, cell: TerrainCellInput): StoneAt {
  return transition.affects(cell) ? (point) => transition.stoneWeight(point.x, point.z, cell) : NO_STONE;
}

function appendCellPatch(
  target: GeometryAccumulator,
  vertexSampler: TerrainVertexSampler,
  cell: TerrainCellInput,
  subdivisions: number,
  stoneAt: StoneAt,
  riftAt: (point: TerrainWorldCoordinate) => RiftGround | null = NO_RIFT_AT,
): void {
  const center = terrainHexToWorld(cell.col, cell.row);
  const corners = terrainHexCorners(cell.col, cell.row);
  for (let wedge = 0; wedge < 6; wedge += 1) {
    appendSubdividedTriangle(
      target,
      center,
      corners[wedge],
      corners[(wedge + 1) % 6],
      subdivisions,
      (point) => vertexSampler.sample(cell, point),
      stoneAt,
      riftAt,
    );
  }
}

function isRiftCell(rifts: ReadonlyMap<number, unknown>, cell: TerrainCellInput): boolean {
  return rifts.has(hexCellKey(cell.col, cell.row)) && !isTerrainWaterBiome(cell.biome);
}

function carvesLayerRift(rifts: ReadonlyMap<number, unknown>, cell: TerrainCellInput): boolean {
  return layerOfSurface(cell.surfacePresentation) !== null && rifts.has(hexCellKey(cell.col, cell.row));
}

function riftGlowNear(
  rifts: ReadonlyMap<number, { col: number; row: number }>,
  cell: TerrainCellInput,
): (point: TerrainWorldCoordinate) => RiftGround | null {
  const center = terrainHexToWorld(cell.col, cell.row);
  const near = [...rifts.values()]
    .map(({ col, row }) => terrainHexToWorld(col, row))
    .filter((rift) => Math.hypot(rift.x - center.x, rift.z - center.z) < RIFT_GLOW_RADIUS);
  if (near.length === 0) return NO_RIFT_AT;
  return (point) => {
    let brightest: RiftGround | null = null;
    for (const rift of near) {
      const ground = sampleRiftGround(point.x - rift.x, point.z - rift.z);
      if (ground.glow > (brightest?.glow ?? 0)) brightest = { ...ground, offset: 0, depth: 0 };
    }
    return brightest;
  };
}

function appendRiftCellPatch(
  target: GeometryAccumulator,
  vertexSampler: TerrainVertexSampler,
  cell: TerrainCellInput,
  subdivisions: number,
  stoneAt: StoneAt,
): void {
  const center = terrainHexToWorld(cell.col, cell.row);
  const corners = terrainHexCorners(cell.col, cell.row);
  const riftAt = (point: TerrainWorldCoordinate) => sampleRiftGround(point.x - center.x, point.z - center.z);
  for (let wedge = 0; wedge < 6; wedge += 1) {
    const cornerA = corners[wedge];
    const cornerB = corners[(wedge + 1) % 6];
    const coarse = sampleWedgeGrid(center, cornerA, cornerB, subdivisions, (point) =>
      vertexSampler.sample(cell, point),
    );
    const carvedAt = (point: TerrainWorldCoordinate): VertexLook =>
      carveRiftVertex(point, center, coarse.lookAt(point, cornerA, cornerB));
    appendSubdividedTriangle(target, center, cornerA, cornerB, RIFT_SUBDIVISIONS, carvedAt, stoneAt, riftAt);
  }
}

function carveRiftVertex(point: TerrainWorldCoordinate, center: TerrainWorldCoordinate, base: VertexLook): VertexLook {
  const x = point.x - center.x;
  const z = point.z - center.z;
  const offset = sampleRiftGround(x, z).offset;
  const slopeX = (sampleRiftGround(x + RIFT_SLOPE_STEP, z).offset - offset) / RIFT_SLOPE_STEP;
  const slopeZ = (sampleRiftGround(x, z + RIFT_SLOPE_STEP).offset - offset) / RIFT_SLOPE_STEP;
  const [nx, ny, nz] = base.normal;
  const length = Math.hypot(nx - slopeX * ny, ny, nz - slopeZ * ny);
  return {
    ...base,
    height: base.height + offset,
    normal: [(nx - slopeX * ny) / length, ny / length, (nz - slopeZ * ny) / length],
  };
}

const RIFT_SLOPE_STEP = 0.01;

interface WedgeGrid {
  lookAt(point: TerrainWorldCoordinate, cornerA: TerrainWorldCoordinate, cornerB: TerrainWorldCoordinate): VertexLook;
}

function sampleWedgeGrid(
  center: TerrainWorldCoordinate,
  cornerA: TerrainWorldCoordinate,
  cornerB: TerrainWorldCoordinate,
  subdivisions: number,
  samplePoint: (point: TerrainWorldCoordinate) => TerrainVisualSample,
): WedgeGrid {
  const grid: TerrainVisualSample[][] = [];
  for (let row = 0; row <= subdivisions; row += 1) {
    grid.push([]);
    for (let column = 0; column <= subdivisions - row; column += 1) {
      const weightA = row / subdivisions;
      const weightB = column / subdivisions;
      grid[row].push(
        samplePoint({
          x: snapTerrainCoordinate(center.x + (cornerA.x - center.x) * weightA + (cornerB.x - center.x) * weightB),
          z: snapTerrainCoordinate(center.z + (cornerA.z - center.z) * weightA + (cornerB.z - center.z) * weightB),
        }),
      );
    }
  }
  return {
    lookAt(point) {
      const ax = cornerA.x - center.x;
      const az = cornerA.z - center.z;
      const bx = cornerB.x - center.x;
      const bz = cornerB.z - center.z;
      const px = point.x - center.x;
      const pz = point.z - center.z;
      const determinant = ax * bz - az * bx;
      const u = Math.max(0, ((px * bz - pz * bx) / determinant) * subdivisions);
      const v = Math.max(0, ((ax * pz - az * px) / determinant) * subdivisions);
      const row = Math.min(Math.floor(u), subdivisions - 1);
      const column = Math.min(Math.floor(v), subdivisions - 1 - row);
      const fu = u - row;
      const fv = v - column;
      if (fu + fv <= 1 || row + column >= subdivisions - 1) {
        return blendLooks([grid[row][column], grid[row + 1][column], grid[row][column + 1]], [1 - fu - fv, fu, fv]);
      }
      return blendLooks(
        [grid[row + 1][column + 1], grid[row][column + 1], grid[row + 1][column]],
        [fu + fv - 1, 1 - fu, 1 - fv],
      );
    },
  };
}

function blendLooks(looks: readonly VertexLook[], weights: readonly number[]): VertexLook {
  const mix = (read: (look: VertexLook) => number) =>
    looks.reduce((sum, look, index) => sum + read(look) * weights[index], 0);
  const triple = (read: (look: VertexLook) => readonly [number, number, number]) =>
    [mix((look) => read(look)[0]), mix((look) => read(look)[1]), mix((look) => read(look)[2])] as const;
  const normal = triple((look) => look.normal);
  const length = Math.hypot(...normal) || 1;
  return {
    height: mix((look) => look.height),
    uvOffset: [mix((look) => look.uvOffset[0]), mix((look) => look.uvOffset[1])],
    normal: [normal[0] / length, normal[1] / length, normal[2] / length],
    color: triple((look) => look.color),
    roughness: mix((look) => look.roughness),
    shore: mix((look) => look.shore),
    climate: triple((look) => look.climate),
    tint: triple((look) => look.tint),
  };
}

function appendSubdividedTriangle(
  target: GeometryAccumulator,
  center: TerrainWorldCoordinate,
  cornerA: TerrainWorldCoordinate,
  cornerB: TerrainWorldCoordinate,
  subdivisions: number,
  samplePoint: (point: TerrainWorldCoordinate) => VertexLook,
  stoneAt: StoneAt,
  riftAt: (point: TerrainWorldCoordinate) => RiftGround | null = NO_RIFT_AT,
): void {
  const rowStarts: number[] = [];
  for (let row = 0; row <= subdivisions; row += 1) {
    rowStarts.push(target.positions.length / 3);
    for (let column = 0; column <= subdivisions - row; column += 1) {
      const weightA = row / subdivisions;
      const weightB = column / subdivisions;
      const point = {
        x: snapTerrainCoordinate(center.x + (cornerA.x - center.x) * weightA + (cornerB.x - center.x) * weightB),
        z: snapTerrainCoordinate(center.z + (cornerA.z - center.z) * weightA + (cornerB.z - center.z) * weightB),
      };
      appendVertex(target, point, samplePoint(point), 0, stoneAt(point), riftAt(point));
    }
  }

  for (let row = 0; row < subdivisions; row += 1) {
    const columns = subdivisions - row;
    for (let column = 0; column < columns; column += 1) {
      const centerIndex = rowStarts[row] + column;
      const towardA = rowStarts[row + 1] + column;
      const towardB = rowStarts[row] + column + 1;
      target.indices.push(centerIndex, towardB, towardA);
      if (column < columns - 1) {
        const diagonal = rowStarts[row + 1] + column + 1;
        target.indices.push(towardA, towardB, diagonal);
      }
    }
  }
}

function forEachSubdividedTriangle(
  center: TerrainWorldCoordinate,
  cornerA: TerrainWorldCoordinate,
  cornerB: TerrainWorldCoordinate,
  subdivisions: number,
  visit: (triangle: readonly [TerrainWorldCoordinate, TerrainWorldCoordinate, TerrainWorldCoordinate]) => void,
): void {
  const pointAt = (row: number, column: number): TerrainWorldCoordinate => {
    const weightA = row / subdivisions;
    const weightB = column / subdivisions;
    return {
      x: snapTerrainCoordinate(center.x + (cornerA.x - center.x) * weightA + (cornerB.x - center.x) * weightB),
      z: snapTerrainCoordinate(center.z + (cornerA.z - center.z) * weightA + (cornerB.z - center.z) * weightB),
    };
  };
  for (let row = 0; row < subdivisions; row += 1) {
    const columns = subdivisions - row;
    for (let column = 0; column < columns; column += 1) {
      const centerPoint = pointAt(row, column);
      const towardA = pointAt(row + 1, column);
      const towardB = pointAt(row, column + 1);
      visit([centerPoint, towardB, towardA]);
      if (column < columns - 1) visit([towardA, towardB, pointAt(row + 1, column + 1)]);
    }
  }
}

function appendVertex(
  target: GeometryAccumulator,
  point: TerrainWorldCoordinate,
  sample: VertexLook,
  waterDepth = 0,
  basaltWeight = 0,
  rift: RiftGround | null = null,
): number {
  const index = target.positions.length / 3;
  target.basaltWeights.push(basaltWeight);
  target.rift.push(rift?.depth ?? 0, rift?.glow ?? 0, rift?.along ?? 0);
  target.positions.push(point.x, sample.height, point.z);
  target.uvs.push(point.x + sample.uvOffset[0], point.z + sample.uvOffset[1]);
  target.normals.push(...sample.normal);
  target.colors.push(...sample.color);
  target.roughness.push(sample.roughness);
  target.shore.push(sample.shore);
  target.climate.push(...sample.climate);
  target.tints.push(...sample.tint);
  target.waterDepth.push(waterDepth);
  return index;
}

function createGeometryAccumulator(): GeometryAccumulator {
  return {
    basaltWeights: [],
    rift: [],
    climate: [],
    colors: [],
    tints: [],
    indices: [],
    normals: [],
    positions: [],
    roughness: [],
    shore: [],
    uvs: [],
    waterDepth: [],
  };
}

function finalizeGeometry(source: GeometryAccumulator): TerrainGeometryBuffers {
  const positions = new Float32Array(source.positions);
  return {
    basaltWeights: new Float32Array(source.basaltWeights),
    rift: new Float32Array(source.rift),
    bounds: resolveGeometryBounds(positions),
    climate: new Float32Array(source.climate),
    colors: new Float32Array(source.colors),
    tints: new Float32Array(source.tints),
    indices: new Uint32Array(source.indices),
    normals: new Float32Array(source.normals),
    positions,
    roughness: new Float32Array(source.roughness),
    shore: new Float32Array(source.shore),
    uvs: new Float32Array(source.uvs),
    waterDepth: new Float32Array(source.waterDepth),
  };
}

function resolveGeometryBounds(positions: ArrayLike<number>): TerrainGeometryBuffers["bounds"] {
  if (positions.length === 0) {
    return { boxMax: [0, 0, 0], boxMin: [0, 0, 0], sphereCenter: [0, 0, 0], sphereRadius: 0 };
  }
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  for (let index = 0; index < positions.length; index += 3) {
    minX = Math.min(minX, positions[index]);
    minY = Math.min(minY, positions[index + 1]);
    minZ = Math.min(minZ, positions[index + 2]);
    maxX = Math.max(maxX, positions[index]);
    maxY = Math.max(maxY, positions[index + 1]);
    maxZ = Math.max(maxZ, positions[index + 2]);
  }
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  const centerZ = (minZ + maxZ) / 2;
  let radiusSquared = 0;
  for (let index = 0; index < positions.length; index += 3) {
    radiusSquared = Math.max(
      radiusSquared,
      (positions[index] - centerX) ** 2 + (positions[index + 1] - centerY) ** 2 + (positions[index + 2] - centerZ) ** 2,
    );
  }
  return {
    boxMax: [maxX, maxY, maxZ],
    boxMin: [minX, minY, minZ],
    sphereCenter: [centerX, centerY, centerZ],
    sphereRadius: Math.sqrt(radiusSquared),
  };
}

function canonicalCells(cells: readonly TerrainCellInput[]): TerrainCellInput[] {
  return cells.toSorted((left, right) => left.row - right.row || left.col - right.col);
}

function resolveSubdivisions(value: number | undefined): number {
  const subdivisions = value ?? DEFAULT_SUBDIVISIONS;
  if (!Number.isInteger(subdivisions) || subdivisions < 1 || subdivisions > 4) {
    throw new Error(`Terrain subdivisions must be an integer from 1 to 4, received ${String(value)}`);
  }
  return subdivisions;
}

function countGeometryBytes(buffers: TerrainGeometryBuffers): number {
  return countViewBytes(getTerrainGeometryBufferViews(buffers));
}

function countViewBytes(views: readonly ArrayBufferView[]): number {
  return views.reduce((total, view) => total + view.byteLength, 0);
}

function fingerprintPreparedPage(
  request: TerrainPageRequest,
  land: TerrainGeometryBuffers,
  water: TerrainGeometryBuffers | null,
  props: PreparedTerrainPage["propInstances"],
  shroud: PreparedTerrainPage["shroudInstances"],
  basalt: Float32Array | null,
  rifts: Float32Array | null,
  borders: TerrainBorderBuffers | null,
): string {
  let hash = hashString(
    JSON.stringify({
      cells: canonicalCells(request.cells),
      climate: request.climate,
      surfacePresentation: request.surfacePresentation,
      halo: canonicalCells(request.halo),
      mapCenter: request.mapCenter,
      pageKey: request.pageKey,
      props,
      propDensityMultiplier: request.propDensityMultiplier ?? PRODUCTION_TERRAIN_PROP_DENSITY_MULTIPLIER,
      roadSegments: request.roadSegments,
      settlementAnchors: request.settlementAnchors,
      shroud,
      subdivisions: request.subdivisions ?? DEFAULT_SUBDIVISIONS,
      styleVersion: PROCEDURAL_TERRAIN_STYLE_VERSION,
    }),
  );
  hash = hashGeometry(land, hash);
  if (water) hash = hashGeometry(water, hash);
  if (basalt) hash = hashViews([basalt], hash);
  if (rifts) hash = hashViews([rifts], hash);
  if (borders) hash = hashViews(getTerrainBorderBufferViews(borders), hash);
  return hash.toString(16).padStart(8, "0");
}

function hashGeometry(buffers: TerrainGeometryBuffers, initialHash: number): number {
  return hashViews(getTerrainGeometryBufferViews(buffers), initialHash);
}

function hashViews(views: readonly ArrayBufferView[], initialHash: number): number {
  let hash = initialHash;
  for (const view of views) {
    const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
    for (const byte of bytes) hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
  }
  return hash;
}

function hashString(value: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash = Math.imul(hash ^ value.charCodeAt(index), 0x01000193) >>> 0;
  }
  return hash;
}

type BorderCell = ReturnType<typeof buildEtherealBorderCell>;

function createBorderAccumulator(): BorderCell {
  return { positions: [], normals: [], colors: [], indices: [], uvs: [] };
}

function appendBorderCell(target: BorderCell, cell: BorderCell): void {
  const offset = target.positions.length / 3;
  target.positions.push(...cell.positions);
  target.normals.push(...cell.normals);
  target.colors.push(...cell.colors);
  target.uvs.push(...cell.uvs);
  for (const index of cell.indices) target.indices.push(offset + index);
}

function finalizeBorders(source: BorderCell): TerrainBorderBuffers {
  const positions = new Float32Array(source.positions);
  return {
    bounds: resolveGeometryBounds(positions),
    colors: new Float32Array(source.colors),
    indices: new Uint32Array(source.indices),
    normals: new Float32Array(source.normals),
    positions,
    uvs: new Float32Array(source.uvs),
  };
}
