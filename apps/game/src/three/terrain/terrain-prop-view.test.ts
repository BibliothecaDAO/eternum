import { DirectionalLight, PerspectiveCamera } from "three";
import { expect, it } from "vitest";

import { TerrainPropView } from "./terrain-prop-view";

const phoneAt = (x: number, z: number): PerspectiveCamera => {
  const camera = new PerspectiveCamera(49, 0.5, 0.1, 600);
  camera.position.set(x, 3, z);
  camera.lookAt(x, 0, z - 12);
  return camera;
};

const sunFrom = (x: number, y: number, z: number): DirectionalLight => {
  const sun = new DirectionalLight();
  sun.position.set(x, y, z);
  return sun;
};

it("holds the trees in the picture and drops those behind the camera and far to its sides", () => {
  const view = new TerrainPropView();
  expect(view.lookFrom(phoneAt(0, 12), sunFrom(0, 10, 0))).toBe(true);
  expect(view.shows(0, 0, 0, 1, true)).toBe(true);
  expect(view.shows(0, 0, 20, 1, true)).toBe(false);
  expect(view.shows(-14, 0, 0, 1, true)).toBe(false);
});

it("holds a tree beside the picture whose shadow falls into it, unless it casts none", () => {
  const view = new TerrainPropView();
  view.lookFrom(phoneAt(0, 12), sunFrom(-10, 2, 0));
  expect(view.shows(-8, 0, 0, 1, true)).toBe(true);
  expect(view.shows(-8, 0, 0, 1)).toBe(false);
});

it("looks again once the camera has travelled, not for a small move", () => {
  const view = new TerrainPropView();
  const sun = sunFrom(0, 10, 0);
  view.lookFrom(phoneAt(0, 12), sun);
  expect(view.lookFrom(phoneAt(0.5, 12), sun)).toBe(false);
  expect(view.lookFrom(phoneAt(-14, 12), sun)).toBe(true);
  expect(view.shows(-14, 0, 0, 1, true)).toBe(true);
  expect(view.shows(0, 0, 0, 1, true)).toBe(false);
});
