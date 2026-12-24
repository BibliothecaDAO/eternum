import { DirectionalLight, PerspectiveCamera } from "three";
import { expect, it } from "vitest";

import { TerrainPropView } from "./terrain-prop-view";
import type { TerrainPropInstance } from "./terrain-types";

const treeAt = (worldX: number, worldZ: number): TerrainPropInstance => ({
  appearance: { glow: [0, 0, 0], moss: 0, snow: 0, tint: [1, 1, 1], windAmplitude: 0 },
  archetype: "broadleaf",
  ownerCol: 0,
  ownerRow: 0,
  pageKey: "home",
  scale: 1,
  worldX,
  worldY: 0,
  worldZ,
  yaw: 0,
});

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
  expect(view.holds(treeAt(0, 0), 1, true)).toBe(true);
  expect(view.holds(treeAt(0, 20), 1, true)).toBe(false);
  expect(view.holds(treeAt(-14, 0), 1, true)).toBe(false);
});

it("holds a tree beside the picture whose shadow falls into it, unless it casts none", () => {
  const view = new TerrainPropView();
  view.lookFrom(phoneAt(0, 12), sunFrom(-10, 2, 0));
  const beside = treeAt(-8, 0);
  expect(view.holds(beside, 1, true)).toBe(true);
  expect(view.holds(beside, 1, false)).toBe(false);
});

it("looks again once the camera has travelled, not for a small move", () => {
  const view = new TerrainPropView();
  const sun = sunFrom(0, 10, 0);
  view.lookFrom(phoneAt(0, 12), sun);
  expect(view.lookFrom(phoneAt(0.5, 12), sun)).toBe(false);
  expect(view.lookFrom(phoneAt(-14, 12), sun)).toBe(true);
  expect(view.holds(treeAt(-14, 0), 1, true)).toBe(true);
  expect(view.holds(treeAt(0, 0), 1, true)).toBe(false);
});
