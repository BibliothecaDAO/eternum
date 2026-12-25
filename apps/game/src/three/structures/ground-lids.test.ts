import { BiomeType } from "@bibliothecadao/types/terrain";
import { Matrix4, Vector3 } from "three";
import { expect, it } from "vitest";
import { GroundLids } from "./ground-lids";

it("covers only the neighbours still in the mist, just under the ground, for the half second something sinks", () => {
  const land = (x: number) => ({
    biome: x < 5 ? BiomeType.Grassland : null,
    height: 0,
    normal: [0, 1, 0] as const,
  });
  const lids = new GroundLids(() => ({ sampleSurface: land }));
  lids.coverMistAround(new Vector3(5, 0, 7));

  const places = Array.from({ length: lids.mesh.count }, (_, index) => {
    const placed = new Matrix4();
    lids.mesh.getMatrixAt(index, placed);
    return new Vector3().setFromMatrixPosition(placed);
  });
  expect(places.map(({ x, z }) => [Number(x.toFixed(2)), Number(z.toFixed(2))])).toEqual([
    [6.73, 7],
    [5.87, 8.5],
    [5.87, 5.5],
  ]);
  expect(places.every(({ y }) => y < 0)).toBe(true);
  expect(lids.mesh.visible).toBe(true);

  lids.step(0.4);
  expect(lids.mesh.visible).toBe(true);
  lids.step(0.2);
  expect(lids.mesh.visible).toBe(false);
  expect(lids.mesh.count).toBe(0);
});
