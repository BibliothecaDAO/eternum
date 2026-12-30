import { afterEach, expect, it, vi } from "vitest";

import { areaOf } from "@/testing/terrain/ground-area";
import { nonEmpty } from "@/testing/non-empty";
import { prepareTerrainPage } from "@/three/terrain/terrain-page-builder";
import { inLowFolder } from "@/three/utils/quality-model";
import { setWorldOrigin } from "@/three/world-origin";

import { cloudPixels } from "./cloud-maker";
import { NOISE, unpackCloud, landFile, packGrowth, packLand, pageOf, unpackGrowth, unpackLand } from "./ground-file";
import { makeGroundFiles } from "./ground-maker";
import { type GroundName, groundRequest } from "./grounds";

vi.setConfig({ testTimeout: 30_000 });
afterEach(() => setWorldOrigin({ col: 0, row: 0 }));

const shipped = async (name: GroundName) => {
  const worked = prepareTerrainPage(groundRequest(name));
  return {
    worked,
    land: await unpackLand(await packLand(worked), async () => {}),
    growth: await unpackGrowth(await packGrowth(worked)),
  };
};

const farthest = (from: Float32Array, to: Float32Array) =>
  from.reduce((worst, value, at) => Math.max(worst, Math.abs(value - to[at]!)), 0);

it.each(["kingdom", "first-stones"] as const)(
  "ships the %s's land and sea exactly as they were made ready",
  async (name) => {
    const { worked, land } = await shipped(name);
    expect(land.buffers.indices).toEqual(worked.buffers.indices);
    expect(farthest(worked.buffers.positions, land.buffers.positions)).toBeLessThan(0.0001);
    for (const field of ["normals", "tints", "climate", "roughness"] as const)
      expect(farthest(worked.buffers[field], land.buffers[field])).toBeLessThan(0.002);
  },
);

it("stands the same trees on the same tiles once a match has moved the map", async () => {
  const { land, growth } = await shipped("kingdom");
  setWorldOrigin({ col: 640, row: 128 });
  const request = groundRequest("kingdom");
  const page = pageOf(request, land, growth);
  expect(page.layerPaint).toEqual([]);
  expect(page.origin).toEqual({ col: 640, row: 128 });
  expect(page.propInstances.length).toBeGreaterThan(1000);
  const owned = new Set(request.cells.map(({ col, row }) => `${col}:${row}`));
  expect(
    nonEmpty(page.propInstances).filter(({ ownerCol, ownerRow }) => !owned.has(`${ownerCol}:${ownerRow}`)),
  ).toEqual([]);
});

it("ships Low a coarser cut of a land, over the same ground and sea", async () => {
  const files = await makeGroundFiles(["first-stones"]);
  const [land, low] = await Promise.all(
    [landFile("first-stones"), inLowFolder(landFile("first-stones"))].map((name) =>
      unpackLand(files.get(name)!.slice().buffer, async () => {}),
    ),
  );
  expect(low!.buffers.indices.length).toBeLessThan(land!.buffers.indices.length * 0.6);
  expect(areaOf(low!.buffers) / areaOf(land!.buffers)).toBeCloseTo(1, 1);
});

it("keeps Home's islands small enough to open fast", async () => {
  const files = await makeGroundFiles(["home-desktop", "home-phone"]);
  const image = files.get(NOISE.file)!;
  const pixels = await unpackCloud(image.slice().buffer);
  expect(Buffer.from(pixels.buffer).equals(Buffer.from(cloudPixels().buffer))).toBe(true);
  expect(image.length).toBeLessThan(260_000);
  expect(files.get(landFile("home-desktop"))!.length).toBeLessThan(66_000);
  expect(files.get(inLowFolder(landFile("home-phone")))!.length).toBeLessThan(54_000);
});
