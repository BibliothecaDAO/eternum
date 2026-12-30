import { DirectionalLight, Matrix4, PerspectiveCamera, Vector3 } from "three";
import { expect, it } from "vitest";

import { TerrainPropView } from "@/three/terrain/terrain-prop-view";

import { growMeadow } from "./dressing";
import { nonEmpty } from "@/testing/non-empty";
import { trianglesOf } from "../test-utils/triangles";

const LOOK = { root: "#33501f", tip: "#8fb04a", dry: "#c9b25c", height: 0.17, shine: 0.4 };
const grow = (light: boolean) => growMeadow([0, 0], 13, 900, LOOK, () => 0, new Vector3(0, 1, 0), light);

const lookingAlong = (z: number): TerrainPropView => {
  const camera = new PerspectiveCamera(49, 0.5, 0.1, 100);
  camera.position.set(0, 1, 0);
  camera.lookAt(0, 0, z);
  const view = new TerrainPropView();
  view.lookFrom(camera, new DirectionalLight());
  return view;
};

const tuftsDrawn = (meadow: ReturnType<typeof growMeadow>) => {
  const [matrix, at] = [new Matrix4(), new Vector3()];
  return new Map(
    Array.from({ length: meadow.count }, (_, index) => {
      meadow.getMatrixAt(index, matrix);
      return [meadow.geometry.getAttribute("tuft").getX(index), at.setFromMatrixPosition(matrix).toArray().join()];
    }),
  );
};

it("draws only the tufts the camera sees, each staying the same tuft where it grew", () => {
  const meadow = grow(false);
  const whole = tuftsDrawn(meadow);
  expect(whole.size).toBe(900);

  meadow.drawSeenFrom(lookingAlong(-10));
  const ahead = tuftsDrawn(meadow);
  meadow.drawSeenFrom(lookingAlong(10));
  const behind = tuftsDrawn(meadow);

  for (const seen of [ahead, behind]) {
    expect(seen.size).toBeGreaterThan(50);
    expect(seen.size).toBeLessThan(450);
    expect(nonEmpty([...seen]).every(([tuft, place]) => whole.get(tuft) === place)).toBe(true);
  }
});

it("grows a light tuft of the same nine blades in a third of the triangles", () => {
  const triangles = (light: boolean) => trianglesOf(grow(light).geometry);
  expect([triangles(false), triangles(true)]).toEqual([27, 9]);
});

it("thins only a light meadow's far tufts, so its near grass stays whole", () => {
  const seenFrom = (height: number, light: boolean) => {
    const camera = new PerspectiveCamera(90, 1, 0.1, 200);
    camera.position.set(0, height, 0);
    camera.lookAt(0, 0, 0.001);
    const view = new TerrainPropView();
    view.lookFrom(camera, new DirectionalLight());
    const meadow = grow(light);
    meadow.drawSeenFrom(view);
    return meadow.count;
  };
  expect(seenFrom(28, false)).toBe(900);
  expect(seenFrom(28, true)).toBeGreaterThan(180);
  expect(seenFrom(28, true)).toBeLessThan(230);
  expect(seenFrom(3, true)).toBe(seenFrom(3, false));
});
