import { afterEach, expect, it, vi } from "vitest";

import { nonEmpty } from "@/testing/non-empty";
import { prepareTerrainPage } from "@/three/terrain/terrain-page-builder";
import type { TerrainGeometryBuffers } from "@/three/terrain/terrain-types";
import { isTerrainWaterBiome, TERRAIN_WATER_LEVEL } from "@/three/terrain/terrain-water";
import { inLowFolder } from "@/three/utils/quality-model";
import { setWorldOrigin } from "@/three/world-origin";

import { landFile, packGrowth, packLand, pageOf, unpackGrowth, unpackLand } from "./ground-file";
import { leanLand } from "./ground-lean";
import { makeGroundFiles } from "./ground-maker";
import { type GroundName, groundRequest } from "./grounds";

vi.setConfig({ testTimeout: 30_000 });
afterEach(() => setWorldOrigin({ col: 0, row: 0 }));

const shipped = async (name: GroundName) => {
  const worked = prepareTerrainPage(groundRequest(name));
  const lean = leanLand(worked);
  return {
    worked,
    lean,
    land: await unpackLand(await packLand(lean), async () => {}),
    growth: await unpackGrowth(await packGrowth(worked)),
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

it("ships dry land exactly as it was made ready", async () => {
  const { lean, land } = await shipped("gate");
  expect(land.waterBuffers).toBeNull();
  expect(land.buffers.indices).toEqual(lean.buffers.indices);
  expect(farthest(lean.buffers.positions, land.buffers.positions)).toBeLessThan(0.0001);
  for (const field of ["normals", "colors", "tints", "climate", "roughness"] as const)
    expect(farthest(lean.buffers[field], land.buffers[field])).toBeLessThan(0.002);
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
  const { land, growth } = await shipped("kingdom");
  setWorldOrigin({ col: 640, row: 128 });
  const request = groundRequest("kingdom");
  const page = pageOf(request, land, growth);
  expect(page.origin).toEqual({ col: 640, row: 128 });
  expect(page.propInstances.length).toBeGreaterThan(1000);
  const owned = new Set(request.cells.map(({ col, row }) => `${col}:${row}`));
  expect(
    nonEmpty(page.propInstances).filter(({ ownerCol, ownerRow }) => !owned.has(`${ownerCol}:${ownerRow}`)),
  ).toEqual([]);
});

it("roots every plant of Home's isles on dry land", () => {
  const request = groundRequest("home-desktop");
  const { propInstances } = prepareTerrainPage(request);
  const land = new Set(
    request.cells.filter(({ biome }) => !isTerrainWaterBiome(biome!)).map(({ col, row }) => `${col}:${row}`),
  );
  const onLand = propInstances.filter(({ ownerCol, ownerRow }) => land.has(`${ownerCol}:${ownerRow}`));
  expect(nonEmpty(onLand).filter(({ worldY }) => worldY <= TERRAIN_WATER_LEVEL)).toEqual([]);
});

it("ships Low a coarser cut of a land, over the same ground and sea", async () => {
  const files = await makeGroundFiles(["shop"]);
  const [land, low] = await Promise.all(
    [landFile("shop"), inLowFolder(landFile("shop"))].map((name) =>
      unpackLand(files.get(name)!.slice().buffer, async () => {}),
    ),
  );
  expect(low!.buffers.indices.length).toBeLessThan(land!.buffers.indices.length * 0.6);
  expect(areaOf(low!.buffers) / areaOf(land!.buffers)).toBeCloseTo(1, 1);
  expect(areaOf(low!.waterBuffers!) / areaOf(land!.waterBuffers!)).toBeCloseTo(1, 1);
});
