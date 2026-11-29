import type { BiomeType } from "@bibliothecadao/types/terrain";
import { Color, Euler, Matrix4, Quaternion, Vector3 } from "three";

import { terrainCellKey, terrainHexToWorld, terrainNeighborCoordinates } from "./terrain-coordinates";
import type { TerrainGeometryBounds } from "./terrain-types";
import { isTerrainWaterBiome, TERRAIN_WATER_LEVEL } from "./terrain-water";
import { seededRandom } from "../utils/seeded-random";

export interface GroundTile {
  col: number;
  row: number;
  biome: BiomeType;
}

interface GroundSpot {
  x: number;
  y: number;
  z: number;
  biome: BiomeType;
  clearance: number;
  random: () => number;
}

export interface ScatterPlacement {
  position: Vector3;
  rotation: Euler;
  scale: Vector3;
}

export interface TerrainGroundSampler {
  sampleBiome(worldX: number, worldZ: number): BiomeType | null;
  sampleHeight(worldX: number, worldZ: number): number;
  sampleGroundCoverClearance(worldX: number, worldZ: number): number;
}

export interface TerrainScatterBuffers {
  bounds: TerrainGeometryBounds;
  colors: Float32Array;
  count: number;
  matrices: Float32Array;
  tileCoords: Int32Array;
  tileIndices: Uint16Array;
}

export const TILE_APOTHEM = Math.sqrt(3) / 2;
const MAX_SCATTER_INSTANCES_PER_PAGE = 64_000;
const SHORE_HEIGHT = TERRAIN_WATER_LEVEL + 0.05;
const SHORE_RINGS = { bare: 0.6, low: 0.9 };
const SHORE_LOW = 0.35;
const COVER_CLEARANCE_CUTOFF = 0.35;
const RING = Array.from({ length: 6 }, (_, side) => [Math.cos((side * Math.PI) / 3), Math.sin((side * Math.PI) / 3)]);

interface PreparedTileState {
  centerX: number;
  centerZ: number;
  needsBiomeCheck: boolean;
  needsShoreCheck: boolean;
  random: () => number;
  remaining: number;
  tile: GroundTile;
  tileIndex: number;
}

interface ScatterInput {
  allCellBiomes: ReadonlyMap<string, BiomeType>;
  countOf: (biome: BiomeType) => number;
  heightAt: (x: number, z: number) => number;
  inset?: number;
  maxLift: number;
  place: (piece: ScatterPlacement, tint: Color, spot: GroundSpot) => void;
  sampler: TerrainGroundSampler;
  seed: number;
  tiles: readonly GroundTile[];
}

function shoreClearance(sampler: TerrainGroundSampler, x: number, z: number): number {
  const dryWithin = (reach: number) =>
    RING.every(([aside, ahead]) => sampler.sampleHeight(x + aside * reach, z + ahead * reach) >= SHORE_HEIGHT);
  if (sampler.sampleHeight(x, z) < SHORE_HEIGHT || !dryWithin(SHORE_RINGS.bare)) return 0;
  return dryWithin(SHORE_RINGS.low) ? 1 : SHORE_LOW;
}

function tileSeed(seed: number, col: number, row: number): number {
  let state = (seed ^ Math.imul(col, 0x9e3779b1) ^ Math.imul(row, 0x85ebca77)) >>> 0;
  state = Math.imul(state ^ (state >>> 15), 0x2c1b3c6d) >>> 0;
  return (state ^ (state >>> 12)) >>> 0;
}

function buildTileStates(input: ScatterInput): {
  capacity: number;
  states: PreparedTileState[];
  tileCoords: Int32Array;
} {
  const states: PreparedTileState[] = [];
  let capacity = 0;
  for (const tile of input.tiles) {
    const count = input.countOf(tile.biome);
    if (count <= 0) continue;
    const middle = terrainHexToWorld(tile.col, tile.row);
    const neighbors = terrainNeighborCoordinates(tile.col, tile.row);
    let needsBiomeCheck = false;
    let needsShoreCheck =
      isTerrainWaterBiome(tile.biome) || input.sampler.sampleHeight(middle.x, middle.z) < SHORE_HEIGHT + 0.25;
    for (const neighbor of neighbors) {
      const neighborBiome = input.allCellBiomes.get(terrainCellKey(neighbor.col, neighbor.row));
      if (neighborBiome !== tile.biome) needsBiomeCheck = true;
      if (neighborBiome === undefined || isTerrainWaterBiome(neighborBiome)) needsShoreCheck = true;
    }
    states.push({
      centerX: middle.x,
      centerZ: middle.z,
      needsBiomeCheck,
      needsShoreCheck,
      random: seededRandom(tileSeed(input.seed, tile.col, tile.row)),
      remaining: count,
      tile,
      tileIndex: states.length,
    });
    capacity += count;
  }
  const tileCoords = new Int32Array(states.length * 2);
  for (let index = 0; index < states.length; index += 1) {
    tileCoords[index * 2] = states[index].tile.col;
    tileCoords[index * 2 + 1] = states[index].tile.row;
  }
  return { capacity, states, tileCoords };
}

export function prepareTerrainScatter(input: ScatterInput): TerrainScatterBuffers | null {
  const { capacity, states, tileCoords } = buildTileStates(input);
  if (capacity === 0) return null;

  const budget = Math.min(capacity, MAX_SCATTER_INSTANCES_PER_PAGE);
  const reach = input.inset ?? 1;
  const matrices = new Float32Array(budget * 16);
  const colors = new Float32Array(budget * 3);
  const tileIndices = new Uint16Array(budget);
  const piece: ScatterPlacement = {
    position: new Vector3(),
    rotation: new Euler(),
    scale: new Vector3(1, 1, 1),
  };
  const quaternion = new Quaternion();
  const matrix = new Matrix4();
  const tint = new Color();

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  let placed = 0;
  let active = states;

  while (active.length > 0 && placed < budget) {
    const nextActive: PreparedTileState[] = [];
    for (const state of active) {
      if (placed >= budget) break;
      state.remaining -= 1;
      if (state.remaining > 0) nextActive.push(state);

      const { random, tile } = state;
      const x = (random() * 2 - 1) * TILE_APOTHEM * reach;
      const z = (random() * 2 - 1) * reach;
      if (Math.abs(z) > reach - Math.abs(x) / Math.sqrt(3)) continue;

      const worldX = state.centerX + x;
      const worldZ = state.centerZ + z;
      if (state.needsBiomeCheck && input.sampler.sampleBiome(worldX, worldZ) !== tile.biome) continue;

      const shore = state.needsShoreCheck ? shoreClearance(input.sampler, worldX, worldZ) : 1;
      if (shore === 0) continue;

      const coverClearance = input.sampler.sampleGroundCoverClearance(worldX, worldZ);
      if (coverClearance < COVER_CLEARANCE_CUTOFF) continue;

      const clearance = shore * coverClearance;
      const worldY = input.heightAt(worldX, worldZ);
      piece.rotation.set(0, 0, 0);
      piece.scale.setScalar(1);
      input.place(piece, tint, {
        x: worldX,
        y: worldY,
        z: worldZ,
        biome: tile.biome,
        clearance,
        random,
      });

      quaternion.setFromEuler(piece.rotation);
      matrix.compose(piece.position, quaternion, piece.scale);
      matrix.toArray(matrices, placed * 16);
      colors[placed * 3] = tint.r;
      colors[placed * 3 + 1] = tint.g;
      colors[placed * 3 + 2] = tint.b;
      tileIndices[placed] = state.tileIndex;
      placed += 1;

      if (worldX < minX) minX = worldX;
      if (worldX > maxX) maxX = worldX;
      if (worldY < minY) minY = worldY;
      if (worldY + input.maxLift > maxY) maxY = worldY + input.maxLift;
      if (worldZ < minZ) minZ = worldZ;
      if (worldZ > maxZ) maxZ = worldZ;
    }
    active = nextActive;
  }

  if (placed === 0) return null;
  const trimmedMatrices = placed === budget ? matrices : matrices.slice(0, placed * 16);
  const trimmedColors = placed === budget ? colors : colors.slice(0, placed * 3);
  const trimmedTileIndices = placed === budget ? tileIndices : tileIndices.slice(0, placed);
  return {
    bounds: finalizeBounds(minX - 0.3, minY - 0.1, minZ - 0.3, maxX + 0.3, maxY + 0.3, maxZ + 0.3),
    colors: trimmedColors,
    count: placed,
    matrices: trimmedMatrices,
    tileCoords,
    tileIndices: trimmedTileIndices,
  };
}

export function finalizeBounds(
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
): TerrainGeometryBounds {
  const centerX = (minX + maxX) * 0.5;
  const centerY = (minY + maxY) * 0.5;
  const centerZ = (minZ + maxZ) * 0.5;
  const radius = Math.hypot(maxX - centerX, maxY - centerY, maxZ - centerZ);
  return {
    boxMax: [maxX, maxY, maxZ],
    boxMin: [minX, minY, minZ],
    sphereCenter: [centerX, centerY, centerZ],
    sphereRadius: radius,
  };
}
