import { hexCellFromKey, hexCellKey } from "@/three/terrain/hex-cell-key";
import {
  findNearestTerrainHex,
  snapTerrainCoordinate,
  terrainHexCorners,
  terrainHexToWorld,
  type TerrainWorldCoordinate,
} from "@/three/terrain/terrain-coordinates";
import { TERRAIN_DEEP_WATER_DEPTH, TERRAIN_WATER_LEVEL } from "@/three/terrain/terrain-water";
import type { TerrainGeometryBuffers } from "@/three/terrain/terrain-types";
import { VERTEX_FLOATS } from "@/three/terrain/terrain-vertex";

import type { Land, LandField } from "./ground-file";
import { GROUND_SUBDIVISIONS } from "./grounds";

const UNDER_WATER = TERRAIN_WATER_LEVEL - 0.03;
const FULL_DEPTH = TERRAIN_DEEP_WATER_DEPTH - 0.001;

type Corners = readonly [number, number, number];
type Mesh = TerrainGeometryBuffers;

export function leanLand({ buffers, waterBuffers }: Land, subdivisions = GROUND_SUBDIVISIONS): Land {
  const isSeen = (corners: Corners) => corners.some((at) => heightAt(buffers, at) > UNDER_WATER);
  return {
    buffers: withoutUvs(withTriangles(buffers, trianglesOf(buffers).filter(isSeen))),
    waterBuffers: waterBuffers && withoutPaint(withOpenSeaLean(waterBuffers, subdivisions)),
  };
}

function withOpenSeaLean(water: Mesh, subdivisions: number): Mesh {
  const byCell = Map.groupBy(trianglesOf(water), (corners) => cellKeyAt(middleOf(water, corners)));
  const isOpen = (key: number) => byCell.get(key)?.every((corners) => corners.every((at) => isDeepSea(water, at)));
  const open = [...byCell.keys()].filter(isOpen);
  const coastal = [...byCell].filter(([key]) => !isOpen(key)).flatMap(([, triangles]) => triangles);
  if (open.length === 0) return water;
  const deepAt = byCell.get(open[0]!)![0]![0];
  return withTriangles(water, coastal, {
    copied: deepAt,
    points: open.flatMap((key) =>
      openCellTriangles(key, (across) => (byCell.has(across) && !isOpen(across) ? subdivisions : 1)),
    ),
  });
}

function openCellTriangles(key: number, partsAlong: (across: number) => number): TerrainWorldCoordinate[] {
  const { col, row } = hexCellFromKey(key);
  const center = terrainHexToWorld(col, row);
  const corners = terrainHexCorners(col, row);
  return corners.flatMap((from, wedge) => {
    const to = corners[(wedge + 1) % 6]!;
    const across = cellKeyAt({ x: from.x + to.x - center.x, z: from.z + to.z - center.z });
    const parts = partsAlong(across);
    const along = Array.from({ length: parts + 1 }, (_, part) => pointBetween(center, from, to, part / parts));
    return along.slice(1).flatMap((next, part) => [center, next, along[part]!]);
  });
}

const pointBetween = (
  center: TerrainWorldCoordinate,
  from: TerrainWorldCoordinate,
  to: TerrainWorldCoordinate,
  share: number,
): TerrainWorldCoordinate => ({
  x: snapTerrainCoordinate(center.x + (from.x - center.x) * (1 - share) + (to.x - center.x) * share),
  z: snapTerrainCoordinate(center.z + (from.z - center.z) * (1 - share) + (to.z - center.z) * share),
});

const cellKeyAt = ({ x, z }: TerrainWorldCoordinate): number => {
  const { col, row } = findNearestTerrainHex(x, z);
  return hexCellKey(col, row);
};

const middleOf = ({ positions }: Mesh, corners: Corners): TerrainWorldCoordinate => ({
  x: corners.reduce((sum, at) => sum + positions[at * 3]!, 0) / 3,
  z: corners.reduce((sum, at) => sum + positions[at * 3 + 2]!, 0) / 3,
});

const heightAt = ({ positions }: Mesh, at: number) => positions[at * 3 + 1]!;
const isDeepSea = ({ waterDepth, shore }: Mesh, at: number) => waterDepth[at]! > FULL_DEPTH && shore[at] === 0;

const trianglesOf = ({ indices }: Mesh): Corners[] =>
  Array.from({ length: indices.length / 3 }, (_, at) => [indices[at * 3]!, indices[at * 3 + 1]!, indices[at * 3 + 2]!]);

function withTriangles(
  mesh: Mesh,
  triangles: readonly Corners[],
  added: { copied: number; points: readonly TerrainWorldCoordinate[] } = { copied: 0, points: [] },
): Mesh {
  const vertices: { from: number; point?: TerrainWorldCoordinate }[] = [];
  const standing = new Map<number | string, number>();
  const vertexOf = (key: number | string, from: number, point?: TerrainWorldCoordinate): number => {
    const known = standing.get(key);
    if (known !== undefined) return known;
    standing.set(key, vertices.length);
    return vertices.push({ from, point }) - 1;
  };
  const indices = Uint32Array.from([
    ...triangles.flat().map((at) => vertexOf(at, at)),
    ...added.points.map((point) =>
      vertexOf(`${Math.round(point.x * 1000)}:${Math.round(point.z * 1000)}`, added.copied, point),
    ),
  ]);
  const pick = (name: LandField): Float32Array => {
    const size = VERTEX_FLOATS[name];
    return Float32Array.from({ length: vertices.length * size }, (_, at) => {
      return mesh[name][vertices[Math.floor(at / size)]!.from * size + (at % size)]!;
    });
  };
  const positions = pick("positions");
  vertices.forEach(({ point }, at) => {
    if (!point) return;
    positions[at * 3] = point.x;
    positions[at * 3 + 2] = point.z;
  });
  return {
    bounds: mesh.bounds,
    indices,
    positions,
    normals: pick("normals"),
    colors: pick("colors"),
    tints: pick("tints"),
    climate: pick("climate"),
    roughness: pick("roughness"),
    shore: pick("shore"),
    waterDepth: pick("waterDepth"),
    uvs: pick("uvs"),
  };
}

const withoutUvs = (mesh: Mesh): Mesh => ({ ...mesh, uvs: mesh.uvs.fill(0) });
const withoutPaint = (mesh: Mesh): Mesh => ({
  ...withoutUvs(mesh),
  colors: mesh.colors.fill(0),
  tints: mesh.tints.fill(0),
  climate: mesh.climate.fill(0),
  roughness: mesh.roughness.fill(0),
});
