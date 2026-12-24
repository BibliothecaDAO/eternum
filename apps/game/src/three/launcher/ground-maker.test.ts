import { afterEach, expect, it, vi } from "vitest";

import { prepareTerrainPage } from "@/three/terrain/terrain-page-builder";
import type { TerrainGeometryBuffers } from "@/three/terrain/terrain-types";
import { TERRAIN_WATER_LEVEL } from "@/three/terrain/terrain-water";
import { setWorldOrigin } from "@/three/world-origin";

import { packGrowth, packLand, pageOf, unpackGrowth, unpackLand } from "./ground-file";
import { leanLand } from "./ground-lean";
import { type GroundName, groundRequest } from "./grounds";

vi.setConfig({ testTimeout: 30_000 });
afterEach(() => setWorldOrigin({ col: 0, row: 0 }));

const blobOf = (file: Uint8Array) => new Blob([file as Uint8Array<ArrayBuffer>]);

const shipped = async (name: GroundName) => {
  const worked = prepareTerrainPage(groundRequest(name));
  return {
    worked,
    land: await unpackLand(blobOf(await packLand(leanLand(worked))), async () => {}),
    growth: await unpackGrowth(blobOf(await packGrowth(worked))),
  };
};

const farthest = (from: Float32Array, to: Float32Array) =>
  from.reduce((worst, value, at) => Math.max(worst, Math.abs(value - to[at]!)), 0);

const areaOf = ({ positions, indices }: TerrainGeometryBuffers): number => {
  let area = 0;
  for (let at = 0; at < indices.length; at += 3) {
    const [a, b, c] = [indices[at]! * 3, indices[at + 1]! * 3, indices[at + 2]! * 3];
    const across = (from: number, to: number, axis: number) => positions[to + axis]! - positions[from + axis]!;
    area += (across(a, b, 2) * across(a, c, 0) - across(a, b, 0) * across(a, c, 2)) / 2;
  }
  return area;
};

it("ships dry land exactly as it is worked out", async () => {
  const { worked, land } = await shipped("gate");
  expect(land.waterBuffers).toBeNull();
  expect(land.buffers.indices).toEqual(worked.buffers.indices);
  expect(farthest(worked.buffers.positions, land.buffers.positions)).toBeLessThan(0.0001);
  for (const field of ["normals", "colors", "tints", "climate", "roughness"] as const)
    expect(farthest(worked.buffers[field], land.buffers[field])).toBeLessThan(0.002);
});

it("covers the same sea with fewer triangles, and leaves out only the bed no one sees", async () => {
  const { worked, land } = await shipped("shop");
  expect(areaOf(land.waterBuffers!)).toBeCloseTo(areaOf(worked.waterBuffers!), 0);
  expect(land.waterBuffers!.indices.length).toBeLessThan(worked.waterBuffers!.indices.length / 2);

  const dryTriangles = ({ positions, indices }: TerrainGeometryBuffers) =>
    Array.from({ length: indices.length / 3 }, (_, at) => indices.subarray(at * 3, at * 3 + 3)).filter((corners) =>
      corners.some((corner) => positions[corner * 3 + 1]! > TERRAIN_WATER_LEVEL),
    ).length;
  expect(dryTriangles(land.buffers)).toBe(dryTriangles(worked.buffers));
});

it("stands the same trees on the same tiles once a match has moved the map", async () => {
  const { land, growth } = await shipped("home");
  setWorldOrigin({ col: 640, row: 128 });
  const request = groundRequest("home");
  const page = pageOf(request, land, growth);
  expect(page.origin).toEqual({ col: 640, row: 128 });
  expect(page.propInstances.length).toBeGreaterThan(1000);
  const owned = new Set(request.cells.map(({ col, row }) => `${col}:${row}`));
  expect(page.propInstances.filter(({ ownerCol, ownerRow }) => !owned.has(`${ownerCol}:${ownerRow}`))).toEqual([]);
});
