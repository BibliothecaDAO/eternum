import type { BiomeType } from "@bibliothecadao/types/terrain";
import { BufferGeometry, Color, Float32BufferAttribute } from "three";

import {
  getBlanketBufferViews,
  prepareSnowFlakes,
  prepareTerrainBlankets,
  type TerrainBlanketBuffers,
} from "./terrain-blanket";
import { terrainCellKey } from "./terrain-coordinates";
import { TERRAIN_DRESSING } from "./terrain-dressing";
import { terrainBiomeTones } from "./terrain-palette";
import {
  prepareTerrainScatter,
  type GroundTile,
  type TerrainGroundSampler,
  type TerrainScatterBuffers,
} from "./terrain-scatter";
import { isEtherealTerrainCell } from "./terrain-surface-presentation";
import type { TerrainCellInput, TerrainPageRequest } from "./terrain-types";

export interface TerrainDressedGroundBuffers {
  blades: TerrainScatterBuffers | null;
  blankets: TerrainBlanketBuffers[];
  leaves: TerrainScatterBuffers | null;
  snowFlakes: TerrainScatterBuffers | null;
  stones: TerrainScatterBuffers | null;
}

const BLADE = { width: 0.044, shortest: 0.5, lean: 0.25, curve: 0.18, rows: 2 };
const TUFT_BLADES = [
  { yaw: 0, offsetX: 0, offsetZ: 0.018, height: 1 },
  { yaw: (Math.PI * 2) / 3, offsetX: 0.022, offsetZ: -0.014, height: 0.86 },
  { yaw: (Math.PI * 4) / 3, offsetX: -0.022, offsetZ: -0.012, height: 0.74 },
] as const;
const LEAF = { smallest: 0.045, largest: 0.092, lift: 0.006, curl: 0.5 };
const STONE = { smallest: 0.07, largest: 0.16, flatness: 0.6, sunk: 0.3 };
const HEX_INSET = { blades: 0.86, leaves: 0.9, stones: 0.82 } as const;

export function getTerrainDressedGroundBufferViews(dressed: TerrainDressedGroundBuffers): ArrayBufferView[] {
  const views: ArrayBufferView[] = [];
  for (const blanket of dressed.blankets) views.push(...getBlanketBufferViews(blanket));
  for (const scatter of [dressed.blades, dressed.leaves, dressed.stones, dressed.snowFlakes]) {
    if (scatter) views.push(scatter.matrices, scatter.colors, scatter.tileCoords, scatter.tileIndices);
  }
  return views;
}

export function prepareTerrainDressedGround(
  request: TerrainPageRequest,
  sampler: TerrainGroundSampler,
): TerrainDressedGroundBuffers | null {
  if (request.surfacePresentation === "ethereal") return null;

  const isEligible = (cell: TerrainCellInput): cell is TerrainCellInput & { biome: BiomeType } =>
    cell.explored && cell.biome !== null && !cell.occupied && !isEtherealTerrainCell(request, cell);

  const tiles: GroundTile[] = request.cells.filter(isEligible).map(({ col, row, biome }) => ({ col, row, biome }));
  if (tiles.length === 0) return null;

  const contextTiles: GroundTile[] = [
    ...tiles,
    ...request.halo.filter(isEligible).map(({ col, row, biome }) => ({ col, row, biome })),
  ];
  const allCellBiomes = new Map<string, BiomeType>();
  for (const cell of [...request.halo, ...request.cells]) {
    if (cell.explored && cell.biome !== null && !isEtherealTerrainCell(request, cell)) {
      allCellBiomes.set(terrainCellKey(cell.col, cell.row), cell.biome);
    }
  }

  const { blankets, heightAt } = prepareTerrainBlankets(sampler, tiles, contextTiles);
  const blades = prepareBlades(sampler, tiles, allCellBiomes, heightAt);
  const leaves = prepareLeaves(sampler, tiles, allCellBiomes, heightAt);
  const stones = prepareStones(sampler, tiles, allCellBiomes, heightAt);
  const snowFlakes = prepareSnowFlakes(sampler, tiles, allCellBiomes, heightAt);

  if (blankets.length === 0 && !blades && !leaves && !stones && !snowFlakes) return null;
  return { blades, blankets, leaves, snowFlakes, stones };
}

function prepareBlades(
  sampler: TerrainGroundSampler,
  tiles: readonly GroundTile[],
  allCellBiomes: ReadonlyMap<string, BiomeType>,
  heightAt: (x: number, z: number) => number,
): TerrainScatterBuffers | null {
  const tint = new Color();
  return prepareTerrainScatter({
    allCellBiomes,
    countOf: (biome) => TERRAIN_DRESSING[biome].blades,
    heightAt,
    inset: HEX_INSET.blades,
    maxLift: 0.25,
    place: (blade, colour, spot) => {
      const { random } = spot;
      const tallest = TERRAIN_DRESSING[spot.biome].bladeHeight;
      blade.position.set(spot.x, spot.y, spot.z);
      blade.rotation.set((random() - 0.5) * BLADE.lean, random() * Math.PI * 2, (random() - 0.5) * BLADE.lean, "YXZ");
      blade.scale.set(1, tallest * spot.clearance * (BLADE.shortest + random() * (1 - BLADE.shortest)), 1);
      const tones = terrainBiomeTones(spot.biome);
      colour
        .copy(tones.body)
        .lerp(tint.copy(tones.light), random() * 0.6)
        .multiplyScalar(0.85 + random() * 0.3);
    },
    sampler,
    seed: 0x9e3779b1,
    tiles,
  });
}

function prepareLeaves(
  sampler: TerrainGroundSampler,
  tiles: readonly GroundTile[],
  allCellBiomes: ReadonlyMap<string, BiomeType>,
  heightAt: (x: number, z: number) => number,
): TerrainScatterBuffers | null {
  const dark = new Color();
  return prepareTerrainScatter({
    allCellBiomes,
    countOf: (biome) => TERRAIN_DRESSING[biome].leaves,
    heightAt,
    inset: HEX_INSET.leaves,
    maxLift: 0.08,
    place: (leaf, colour, spot) => {
      const { random } = spot;
      leaf.position.set(spot.x, spot.y + LEAF.lift, spot.z);
      leaf.rotation.set((random() - 0.5) * LEAF.curl, random() * Math.PI * 2, (random() - 0.5) * LEAF.curl, "YXZ");
      leaf.scale.setScalar(LEAF.smallest + random() * (LEAF.largest - LEAF.smallest));
      colour.set(TERRAIN_DRESSING[spot.biome].leafTint);
      colour.lerp(dark.copy(colour).multiplyScalar(0.5), random() * 0.7).multiplyScalar(0.8 + random() * 0.5);
    },
    sampler,
    seed: 0x85ebca77,
    tiles,
  });
}

function prepareStones(
  sampler: TerrainGroundSampler,
  tiles: readonly GroundTile[],
  allCellBiomes: ReadonlyMap<string, BiomeType>,
  heightAt: (x: number, z: number) => number,
): TerrainScatterBuffers | null {
  const light = new Color();
  return prepareTerrainScatter({
    allCellBiomes,
    countOf: (biome) => TERRAIN_DRESSING[biome].stones,
    heightAt,
    inset: HEX_INSET.stones,
    maxLift: STONE.largest,
    place: (stone, colour, spot) => {
      const { random } = spot;
      const size = STONE.smallest + random() * random() * (STONE.largest - STONE.smallest);
      stone.position.set(spot.x, spot.y + size * (STONE.flatness - STONE.sunk), spot.z);
      stone.rotation.set(random() * Math.PI, random() * Math.PI, random() * Math.PI);
      stone.scale.set(size * (0.8 + random() * 0.5), size * STONE.flatness, size * (0.8 + random() * 0.5));
      const tones = terrainBiomeTones(TERRAIN_DRESSING[spot.biome].stoneTones);
      colour.copy(tones.shadow).lerp(light.copy(tones.light), random());
    },
    sampler,
    seed: 0xc2b2ae3d,
    tiles,
  });
}

export function createBladeGeometry(): BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (const blade of TUFT_BLADES) {
    const baseVertex = positions.length / 3;
    const cos = Math.cos(blade.yaw);
    const sin = Math.sin(blade.yaw);
    const pushPoint = (lx: number, ly: number, lz: number, u: number, v: number) => {
      positions.push(lx * cos - lz * sin + blade.offsetX, ly * blade.height, lx * sin + lz * cos + blade.offsetZ);
      uvs.push(u, v);
    };
    for (let row = 0; row < BLADE.rows; row += 1) {
      const along = row / BLADE.rows;
      const half = (BLADE.width / 2) * (1 - along * 0.72);
      const forward = along * along * BLADE.curve;
      pushPoint(-half, along, forward, 0, along);
      pushPoint(half, along, forward, 1, along);
    }
    pushPoint(0, 1, BLADE.curve, 0.5, 1);
    for (let row = 0; row < BLADE.rows - 1; row += 1) {
      const left = baseVertex + row * 2;
      indices.push(left, left + 1, left + 2, left + 1, left + 3, left + 2);
    }
    const last = baseVertex + (BLADE.rows - 1) * 2;
    indices.push(last, last + 1, last + 2);
  }
  return createGeometry(positions, uvs, indices);
}

export function createLeafGeometry(): BufferGeometry {
  const positions = [0, 0, -0.5, 0.28, 0, 0, 0, 0, 0.5, -0.28, 0, 0];
  const uvs = [0.5, 0, 1, 0.5, 0.5, 1, 0, 0.5];
  return createGeometry(positions, uvs, [0, 2, 1, 0, 3, 2]);
}

function createGeometry(positions: number[], uvs: number[], indices: number[]): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
