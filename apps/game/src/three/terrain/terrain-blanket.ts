import { BiomeType } from "@bibliothecadao/types/terrain";
import { Color, MathUtils } from "three";

import {
  findNearestTerrainHex,
  terrainCellKey,
  terrainHexToWorld,
  terrainNeighborCoordinates,
} from "./terrain-coordinates";
import { GROUND_WIND, TERRAIN_DRESSING, type TerrainBlanketKind } from "./terrain-dressing";
import { terrainBiomeTones } from "./terrain-palette";
import {
  finalizeBounds,
  prepareTerrainScatter,
  TILE_APOTHEM,
  type GroundTile,
  type TerrainGroundSampler,
  type TerrainScatterBuffers,
} from "./terrain-scatter";
import type { TerrainGeometryBounds } from "./terrain-types";

interface Swell {
  rise: number;
  seam: number;
}

interface BlanketSpec {
  depth: number;
  swell: number;
  swellAt: (x: number, z: number) => Swell;
  rings: number;
  spokes: number;
}

interface Point {
  x: number;
  z: number;
}

export interface TerrainBlanketBuffers {
  bounds: TerrainGeometryBounds;
  colors: Float32Array;
  depths: Float32Array;
  glows: Float32Array;
  indices: Uint32Array;
  indicesPerTile: number;
  kind: TerrainBlanketKind;
  normals: Float32Array;
  positions: Float32Array;
  seams: Float32Array;
  swells: Float32Array;
  tileCoords: Int32Array;
}

export interface PreparedBlankets {
  blankets: TerrainBlanketBuffers[];
  heightAt: (x: number, z: number) => number;
}

export const SNOW_FLAKES = { perTile: 18, ceiling: 2.2, fall: 0.22, drift: 0.09, size: 0.018 };

const BLANKETS: Record<TerrainBlanketKind, BlanketSpec> = {
  snow: { depth: 0.1, swell: 0.16, swellAt: snowDriftAt, rings: 6, spokes: 24 },
  dunes: { depth: 0.03, swell: 0.3, swellAt: duneAt, rings: 10, spokes: 30 },
  beach: { depth: 0.012, swell: 0.045, swellAt: beachAt, rings: 6, spokes: 24 },
  rock: { depth: 0.035, swell: 0.15, swellAt: rockAt, rings: 10, spokes: 30 },
  crag: { depth: 0.03, swell: 0.36, swellAt: cragAt, rings: 10, spokes: 30 },
  earth: { depth: 0.02, swell: 0.16, swellAt: earthAt, rings: 8, spokes: 24 },
};
export const BLANKET_KINDS: readonly TerrainBlanketKind[] = Object.keys(BLANKETS).filter(
  (key): key is TerrainBlanketKind => Object.prototype.hasOwnProperty.call(BLANKETS, key),
);
const BLANKET_LIFT = 0.012;
const SLAB = { size: 0.82, seam: 0.05, crack: 0.5, tilt: 0.22 };
const CRAG = { ledges: 6, stepped: 0.6 };
const THAW = { from: 0.93, over: 0.5 };
const SLOPE_STEP = 0.012;
const DUNE = { crest: 0.74 };

export function getBlanketBufferViews(buffers: TerrainBlanketBuffers): ArrayBufferView[] {
  return [
    buffers.colors,
    buffers.depths,
    buffers.glows,
    buffers.indices,
    buffers.normals,
    buffers.positions,
    buffers.seams,
    buffers.swells,
    buffers.tileCoords,
  ];
}

export function prepareTerrainBlankets(
  sampler: TerrainGroundSampler,
  tiles: readonly GroundTile[],
  contextTiles: readonly GroundTile[],
): PreparedBlankets {
  const laid = BLANKET_KINDS.map((kind) => layBlanket(kind, sampler, tiles, contextTiles)).filter(
    (entry) => entry !== null,
  );
  return {
    blankets: laid.map((entry) => entry.buffers),
    heightAt: (x, z) =>
      laid.reduce((height, entry) => Math.max(height, entry.heightAt(x, z)), sampler.sampleHeight(x, z)),
  };
}

export function prepareSnowFlakes(
  sampler: TerrainGroundSampler,
  tiles: readonly GroundTile[],
  allCellBiomes: ReadonlyMap<string, BiomeType>,
  heightAt: PreparedBlankets["heightAt"],
): TerrainScatterBuffers | null {
  return prepareTerrainScatter({
    allCellBiomes,
    countOf: (biome) => (TERRAIN_DRESSING[biome].blanket === "snow" ? SNOW_FLAKES.perTile : 0),
    heightAt,
    maxLift: SNOW_FLAKES.ceiling,
    place: (flake, colour, spot) => {
      flake.position.set(spot.x, spot.y + SNOW_FLAKES.ceiling, spot.z);
      colour.setScalar(1);
    },
    sampler,
    seed: 0x27d4eb2f,
    tiles,
  });
}

function layBlanket(
  kind: TerrainBlanketKind,
  sampler: TerrainGroundSampler,
  tiles: readonly GroundTile[],
  contextTiles: readonly GroundTile[],
) {
  const covered = tiles.filter((tile) => TERRAIN_DRESSING[tile.biome].blanket === kind);
  if (covered.length === 0) return null;
  const spec = BLANKETS[kind];
  const coveredKeys = new Set(
    contextTiles
      .filter((tile) => TERRAIN_DRESSING[tile.biome].blanket === kind)
      .map((tile) => terrainCellKey(tile.col, tile.row)),
  );
  const localBareByKey = new Map<string, readonly Point[]>();
  for (const tile of covered) {
    localBareByKey.set(terrainCellKey(tile.col, tile.row), bareTilesNear(tile, coveredKeys));
  }
  const buffers = buildBlanketBuffers(kind, spec, sampler, covered, localBareByKey);
  const heightAt = (x: number, z: number) => {
    const owner = findNearestTerrainHex(x, z);
    const bare = localBareByKey.get(terrainCellKey(owner.col, owner.row));
    if (!bare) return sampler.sampleHeight(x, z);
    return sampleBlanketHeight(spec, sampler, bare, x, z).height;
  };
  return { buffers, heightAt };
}

function bareTilesNear(tile: GroundTile, coveredKeys: ReadonlySet<string>): Point[] {
  const bare = new Map<string, Point>();
  for (const beside of terrainNeighborCoordinates(tile.col, tile.row)) {
    for (const near of [beside, ...terrainNeighborCoordinates(beside.col, beside.row)]) {
      const key = terrainCellKey(near.col, near.row);
      if (!coveredKeys.has(key)) bare.set(key, terrainHexToWorld(near.col, near.row));
    }
  }
  return [...bare.values()];
}

function sampleBlanketHeight(
  spec: BlanketSpec,
  sampler: TerrainGroundSampler,
  localBare: readonly Point[],
  x: number,
  z: number,
): { height: number; depth: number } & Swell {
  let depth = 1;
  if (localBare.length > 0) {
    let nearestBare = Infinity;
    for (const point of localBare) {
      const distance = Math.hypot(x - point.x, z - point.z);
      if (distance < nearestBare) nearestBare = distance;
    }
    depth = MathUtils.smoothstep((nearestBare - THAW.from) / THAW.over, 0, 1);
  }
  const swell = spec.swellAt(x, z);
  const lying = depth * (spec.depth + spec.swell * swell.rise);
  return { height: sampler.sampleHeight(x, z) + BLANKET_LIFT + lying, depth, ...swell };
}

function buildBlanketBuffers(
  kind: TerrainBlanketKind,
  spec: BlanketSpec,
  sampler: TerrainGroundSampler,
  covered: readonly GroundTile[],
  localBareByKey: ReadonlyMap<string, readonly Point[]>,
): TerrainBlanketBuffers {
  const vertsPerTile = 1 + spec.rings * spec.spokes;
  const trisPerTile = spec.spokes + (spec.rings - 1) * spec.spokes * 2;
  const totalVerts = covered.length * vertsPerTile;
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const depths = new Float32Array(totalVerts);
  const swells = new Float32Array(totalVerts);
  const seams = new Float32Array(totalVerts);
  const colors = new Float32Array(totalVerts * 3);
  const glows = new Float32Array(totalVerts);
  const indices = new Uint32Array(covered.length * trisPerTile * 3);

  const paint = new Color();
  const light = new Color();
  let vCursor = 0;
  let iCursor = 0;
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;

  for (const tile of covered) {
    const localBare = localBareByKey.get(terrainCellKey(tile.col, tile.row)) ?? [];
    const tones = terrainBiomeTones(tile.biome);
    const isScorched = tile.biome === BiomeType.Scorched;
    const middle = terrainHexToWorld(tile.col, tile.row);
    const first = vCursor;

    const addVertex = (x: number, z: number) => {
      const here = sampleBlanketHeight(spec, sampler, localBare, x, z);
      const east = sampleBlanketHeight(spec, sampler, localBare, x + SLOPE_STEP, z).height - here.height;
      const north = sampleBlanketHeight(spec, sampler, localBare, x, z + SLOPE_STEP).height - here.height;
      const length = Math.hypot(east, SLOPE_STEP, north);
      const p = vCursor * 3;
      positions[p] = x;
      positions[p + 1] = here.height;
      positions[p + 2] = z;
      normals[p] = -east / length;
      normals[p + 1] = SLOPE_STEP / length;
      normals[p + 2] = -north / length;
      depths[vCursor] = here.depth;
      swells[vCursor] = here.rise;
      seams[vCursor] = here.seam;
      paint
        .copy(tones.shadow)
        .lerp(light.copy(tones.light), here.rise)
        .multiplyScalar(1 - here.seam * 0.35);
      colors[p] = paint.r;
      colors[p + 1] = paint.g;
      colors[p + 2] = paint.b;
      glows[vCursor] = isScorched ? here.seam * here.depth : 0;
      vCursor += 1;

      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (here.height < minY) minY = here.height;
      if (here.height > maxY) maxY = here.height;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    };

    addVertex(middle.x, middle.z);
    for (let ring = 1; ring <= spec.rings; ring += 1) {
      for (let spoke = 0; spoke < spec.spokes; spoke += 1) {
        const angle = (spoke / spec.spokes) * Math.PI * 2;
        const reach = (ring / spec.rings) * tileReachAt(angle);
        addVertex(middle.x + Math.cos(angle) * reach, middle.z + Math.sin(angle) * reach);
      }
    }

    const ringStart = (ring: number) => first + 1 + (ring - 1) * spec.spokes;
    for (let spoke = 0; spoke < spec.spokes; spoke += 1) {
      const next = (spoke + 1) % spec.spokes;
      indices[iCursor++] = first;
      indices[iCursor++] = ringStart(1) + next;
      indices[iCursor++] = ringStart(1) + spoke;
      for (let ring = 1; ring < spec.rings; ring += 1) {
        const inner = ringStart(ring);
        const outer = ringStart(ring + 1);
        indices[iCursor++] = inner + spoke;
        indices[iCursor++] = inner + next;
        indices[iCursor++] = outer + next;
        indices[iCursor++] = inner + spoke;
        indices[iCursor++] = outer + next;
        indices[iCursor++] = outer + spoke;
      }
    }
  }

  const indicesPerTile = trisPerTile * 3;
  const tileCoords = new Int32Array(covered.length * 2);
  for (let index = 0; index < covered.length; index += 1) {
    tileCoords[index * 2] = covered[index].col;
    tileCoords[index * 2 + 1] = covered[index].row;
  }

  return {
    bounds: finalizeBounds(minX, minY, minZ, maxX, maxY, maxZ),
    colors,
    depths,
    glows,
    indices,
    indicesPerTile,
    kind,
    normals,
    positions,
    seams,
    swells,
    tileCoords,
  };
}

function tileReachAt(angle: number): number {
  const sixth = Math.PI / 3;
  const fromEdgeMiddle = ((((angle + sixth / 2) % sixth) + sixth) % sixth) - sixth / 2;
  return TILE_APOTHEM / Math.cos(fromEdgeMiddle);
}

function snowDriftAt(x: number, z: number): Swell {
  const swells =
    Math.sin(x * 1.9 + z * 0.6 + 1.3) * 0.5 +
    Math.sin(z * 2.3 - x * 0.8 + 0.4) * 0.35 +
    Math.sin(x * 4.1 + z * 3.3) * 0.15;
  return { rise: swells * 0.5 + 0.5, seam: 0 };
}

function duneAt(x: number, z: number): Swell {
  const along = x * GROUND_WIND.x + z * GROUND_WIND.z;
  const across = z * GROUND_WIND.x - x * GROUND_WIND.z;
  const phase = (along * 3.6 + Math.sin(across * 1.1) * 1.5 + Math.sin(across * 2.7 + 1.1) * 0.5) / (Math.PI * 2);
  const within = phase - Math.floor(phase);
  const lee = within > DUNE.crest ? (within - DUNE.crest) / (1 - DUNE.crest) : 0;
  const windward = Math.pow(Math.min(1, within / DUNE.crest), 1.35);
  const height = 0.6 + Math.sin(across * 0.9 + 1.7) * 0.28 + Math.sin(along * 0.5 + across * 0.3) * 0.12;
  return { rise: (lee > 0 ? 1 - Math.pow(lee, 0.55) : windward) * height, seam: lee > 0 ? 1 - lee * 0.6 : 0 };
}

function beachAt(x: number, z: number): Swell {
  return { rise: Math.sin(x * 1.3 + z * 0.7) * 0.3 + Math.sin(z * 2.1 - x * 0.5 + 2) * 0.2 + 0.5, seam: 0 };
}

function rockAt(x: number, z: number): Swell {
  const column = Math.floor(x / SLAB.size);
  const line = Math.floor(z / SLAB.size);
  let nearest = Infinity;
  let second = Infinity;
  let slab = { column: 0, line: 0, x: 0, z: 0 };
  for (let aside = -1; aside <= 1; aside += 1) {
    for (let ahead = -1; ahead <= 1; ahead += 1) {
      const middleX = (column + aside + 0.15 + cellRandom(column + aside, line + ahead, 1) * 0.7) * SLAB.size;
      const middleZ = (line + ahead + 0.15 + cellRandom(column + aside, line + ahead, 2) * 0.7) * SLAB.size;
      const away = Math.hypot(x - middleX, z - middleZ);
      if (away < nearest) {
        second = nearest;
        nearest = away;
        slab = { column: column + aside, line: line + ahead, x: middleX, z: middleZ };
      } else if (away < second) {
        second = away;
      }
    }
  }
  const seam = 1 - MathUtils.smoothstep((second - nearest) / SLAB.seam, 0, 1);
  const turn = cellRandom(slab.column, slab.line, 3) * Math.PI * 2;
  const tilted = ((x - slab.x) * Math.cos(turn) + (z - slab.z) * Math.sin(turn)) * SLAB.tilt;
  const top = Math.min(1, Math.max(0.2, 0.45 + cellRandom(slab.column, slab.line, 4) * 0.35 + tilted));
  return { rise: top * (1 - seam * SLAB.crack), seam };
}

function cragAt(x: number, z: number): Swell {
  const ridges = 1 - Math.abs(fractalNoise(x * 1.5, z * 1.5, 4, 5) * 2 - 1);
  const mass = fractalNoise(x * 0.55 + 9.1, z * 0.55, 2, 6);
  const height = Math.min(1, ridges * ridges * 0.75 + mass * 0.45);
  const ledges = Math.floor(height * CRAG.ledges) / CRAG.ledges;
  return { rise: height + (ledges - height) * CRAG.stepped, seam: 0 };
}

function earthAt(x: number, z: number): Swell {
  const roll = fractalNoise(x * 0.9, z * 0.9, 3, 7);
  const gully = Math.pow(1 - Math.abs(fractalNoise(x * 1.3 + 4.7, z * 1.3, 2, 8) * 2 - 1), 9);
  return { rise: Math.max(0, roll * 0.85 + 0.15 - gully * 0.35), seam: gully * 0.5 };
}

function fractalNoise(x: number, z: number, octaves: number, salt: number): number {
  let total = 0;
  let weight = 0;
  for (let octave = 0; octave < octaves; octave += 1) {
    const scale = 2 ** octave;
    total += smoothNoise(x * scale, z * scale, salt + octave) / scale;
    weight += 1 / scale;
  }
  return total / weight;
}

function smoothNoise(x: number, z: number, salt: number): number {
  const column = Math.floor(x);
  const line = Math.floor(z);
  const across = MathUtils.smoothstep(x - column, 0, 1);
  const along = MathUtils.smoothstep(z - line, 0, 1);
  const near = cellRandom(column, line, salt) * (1 - across) + cellRandom(column + 1, line, salt) * across;
  const far = cellRandom(column, line + 1, salt) * (1 - across) + cellRandom(column + 1, line + 1, salt) * across;
  return near * (1 - along) + far * along;
}

function cellRandom(column: number, line: number, salt: number): number {
  let state = (Math.imul(column, 0x9e3779b1) ^ Math.imul(line, 0x85ebca77) ^ Math.imul(salt, 0xc2b2ae3d)) >>> 0;
  state = Math.imul(state ^ (state >>> 15), 0x2c1b3c6d) >>> 0;
  return ((state ^ (state >>> 12)) >>> 0) / 4_294_967_296;
}
