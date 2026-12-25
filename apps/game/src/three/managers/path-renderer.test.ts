import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as THREE from "three";
import Renderer from "three/src/renderers/common/Renderer.js";
import LightsNode from "three/src/nodes/lighting/LightsNode.js";
import { nonEmpty } from "@/testing/non-empty";
import { PathRenderer } from "./path-renderer";

// The node environment has no animation frames: the renderer rebuilds on update() instead.
beforeEach(() => {
  globalThis.requestAnimationFrame = (() => 1) as typeof globalThis.requestAnimationFrame;
  globalThis.cancelAnimationFrame = () => undefined;
});
afterEach(() => {
  delete (globalThis as Record<string, unknown>).requestAnimationFrame;
  delete (globalThis as Record<string, unknown>).cancelAnimationFrame;
});

const RED = new THREE.Color("#ff7b6b");
const GREEN = new THREE.Color("#66ddab");
/** A walk of four tiles east along a flat row: the army stands at x 0, its end at x ≈ 5.2. */
const walkEast = (fromZ = 0) => [0, 1, 2, 3].map((tile) => new THREE.Vector3(tile * Math.sqrt(3), 0, fromZ));

/** What the renderer leaves in the scene: its chevrons and its flat marks (rings, pins, arrows). */
const drawn = (scene: THREE.Scene) => {
  const trail = scene.getObjectByName("army-path-trail") as THREE.InstancedMesh;
  const marks = scene.getObjectByName("army-path-marks") as THREE.Mesh;
  const count = marks.geometry.drawRange.count;
  const position = marks.geometry.getAttribute("position");
  const color = marks.geometry.getAttribute("color");
  const markPoints = Array.from({ length: count }, (_, index) =>
    new THREE.Vector3().fromBufferAttribute(position, index),
  );
  const markColours = Array.from({ length: count }, (_, index) => new THREE.Color().fromBufferAttribute(color, index));
  const chevrons = Array.from({ length: trail.count }, (_, index) => {
    const matrix = new THREE.Matrix4();
    trail.getMatrixAt(index, matrix);
    const colour = new THREE.Color();
    trail.getColorAt(index, colour);
    return { at: new THREE.Vector3().setFromMatrixPosition(matrix), colour };
  });
  return { chevrons, markPoints, markColours };
};

/**
 * The passes the renderer submits for what the paths left visible: Three's own Renderer.renderObject, which draws a
 * transparent double-sided material twice (back, then front) unless it is forced to one pass, run with a backend
 * that only counts what it is handed.
 */
const dispatchedPasses = (scene: THREE.Scene) => {
  let passes = 0;
  const backend = { _handleObjectFunction: () => (passes += 1) };
  const camera = new THREE.PerspectiveCamera();
  const lights = new LightsNode();
  scene.traverseVisible((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    Renderer.prototype.renderObject.call(
      backend,
      object,
      scene,
      camera,
      object.geometry,
      object.material,
      null,
      lights,
    );
  });
  return passes;
};

const renderer = () => {
  const scene = new THREE.Scene();
  const paths = new PathRenderer();
  paths.initialize(scene);
  return { scene, paths, frame: () => paths.update(0) };
};

/** Two colours alike, as float32 buffers hold them. */
const same = (a: THREE.Color, b: THREE.Color) =>
  Math.abs(a.r - b.r) < 1e-4 && Math.abs(a.g - b.g) < 1e-4 && Math.abs(a.b - b.b) < 1e-4;

const nearEnd = (points: THREE.Vector3[], end: THREE.Vector3, radius: number) =>
  points.every((point) => Math.hypot(point.x - end.x, point.z - end.z) <= radius + 1e-6);

describe("an army's aim on the map", () => {
  const [from, , , foe] = walkEast();

  it("draws a still line from the army and an edge on its foe's tile, the edge alone while it strikes, and nothing once the fight is over", () => {
    const { scene, paths, frame } = renderer();
    paths.showAims([{ army: 7, from, to: foe, isStriking: false }], RED);
    frame();
    const { chevrons, markPoints, markColours } = drawn(scene);
    expect(chevrons).toHaveLength(0);
    const red = markPoints.filter((_, index) => same(markColours[index], RED));
    const onTheFoe = red.filter((point) => Math.hypot(point.x - foe.x, point.z - foe.z) > 0.7 && point.x > 4.2);
    expect(onTheFoe.length).toBeGreaterThanOrEqual(18);
    expect(red.some((point) => point.x > 0.3 && point.x < 1.5)).toBe(true);
    paths.update(3);
    expect(drawn(scene).markPoints).toEqual(markPoints);

    paths.showAims([{ army: 7, from, to: foe, isStriking: true }], RED);
    frame();
    const struck = drawn(scene).markPoints;
    expect(struck).toHaveLength(onTheFoe.length);
    expect(nearEnd(struck, foe, 1)).toBe(true);

    paths.showAims([], RED);
    frame();
    expect(drawn(scene).markPoints).toHaveLength(0);
  });
});

describe("the marks sent to the screen", () => {
  it("sends every point's place and whole colour, its opacity with it", () => {
    const { scene, paths, frame } = renderer();
    paths.showAims([{ army: 7, from: walkEast()[0], to: walkEast()[1], isStriking: false }], RED);
    frame();
    const { geometry } = scene.getObjectByName("army-path-marks") as THREE.Mesh;
    const points = geometry.drawRange.count;
    const sent = (name: string) => (geometry.getAttribute(name) as THREE.BufferAttribute).updateRanges;
    expect(points).toBeGreaterThan(36);
    expect(sent("position")).toEqual([{ start: 0, count: points * 3 }]);
    expect(sent("color")).toEqual([{ start: 0, count: points * 4 }]);
  });

  it("keeps the arrow's dark rim slim all round its head", () => {
    const { scene, paths, frame } = renderer();
    paths.showAims([{ army: 7, from: walkEast()[0], to: walkEast()[1], isStriking: false }], RED);
    frame();
    const { markPoints, markColours } = drawn(scene);
    const arrow = markPoints.map((point, index) => ({ point, red: same(markColours[index], RED) })).slice(0, -36);
    const reach = (red: boolean, of: (point: THREE.Vector3) => number) =>
      Math.max(...nonEmpty(arrow.filter((mark) => mark.red === red)).map(({ point }) => of(point)));
    const rimAcross = reach(false, ({ z }) => z) - reach(true, ({ z }) => z);
    const rimAhead = reach(false, ({ x }) => x) - reach(true, ({ x }) => x);
    for (const rim of [rimAcross, rimAhead]) {
      expect(rim).toBeGreaterThan(0.02);
      expect(rim).toBeLessThan(0.08);
    }
  });
});

describe("an army's path on the map", () => {
  it("draws only a pin on a walking army's end while it is neither selected nor under the pointer", () => {
    const { scene, paths, frame } = renderer();
    paths.createPath(7, walkEast(), RED);
    frame();
    const { chevrons, markPoints, markColours } = drawn(scene);
    expect(chevrons).toHaveLength(0);
    expect(markPoints.length).toBeGreaterThan(0);
    expect(nearEnd(markPoints, walkEast()[3], 0.3)).toBe(true);
    expect(nonEmpty(markColours).every((colour) => same(colour, RED))).toBe(true);
  });

  it("draws the selected army's walk as chevrons along it, in its colour, and a ring on its end tile", () => {
    const { scene, paths, frame } = renderer();
    // Selected before its walk starts, as the map selects an army and then orders it.
    paths.setSelectedPath(7);
    paths.createPath(7, walkEast(), GREEN);
    frame();
    const { chevrons, markPoints, markColours } = drawn(scene);
    expect(chevrons.length).toBeGreaterThanOrEqual(8);
    const xs = chevrons.map(({ at }) => at.x);
    expect(xs).toEqual(xs.toSorted((a, b) => a - b));
    expect(xs[0]).toBeGreaterThan(0.4);
    expect(xs.at(-1)!).toBeLessThan(walkEast()[3].x - 0.5);
    expect(nonEmpty(chevrons).every(({ colour }) => same(colour, GREEN))).toBe(true);
    // The ring: a hex around the end tile, inside its edge, not a pin at its centre.
    expect(nearEnd(markPoints, walkEast()[3], 0.8)).toBe(true);
    expect(markPoints.some((point) => Math.hypot(point.x - walkEast()[3].x, point.z) > 0.6)).toBe(true);
    expect(nonEmpty(markColours).every((colour) => same(colour, GREEN))).toBe(true);
  });

  it("follows the selection and the pointer as they move: a path let go of goes back to its pin", () => {
    const { scene, paths, frame } = renderer();
    paths.createPath(1, walkEast(0), GREEN);
    paths.createPath(2, walkEast(6), RED);
    paths.setSelectedPath(1);
    frame();
    expect(nonEmpty(drawn(scene).chevrons).every(({ at }) => at.z === 0)).toBe(true);
    paths.setSelectedPath(2);
    frame();
    const { chevrons, markPoints } = drawn(scene);
    expect(chevrons.length).toBeGreaterThan(0);
    expect(nonEmpty(chevrons).every(({ at }) => at.z === 6)).toBe(true);
    // The first army's walk is a pin again.
    expect(
      nearEnd(
        markPoints.filter((point) => point.z < 3),
        walkEast(0)[3],
        0.3,
      ),
    ).toBe(true);
  });

  it("draws Blitz's many walking armies in two render passes, as the renderer dispatches them, and nothing once they arrive", () => {
    const { scene, paths, frame } = renderer();
    for (let army = 0; army < 20; army += 1) paths.createPath(army, walkEast(army * 3), army % 2 ? RED : GREEN);
    paths.setSelectedPath(0);
    paths.setHoveredPath(1);
    frame();
    expect(paths.getStats()).toMatchObject({ activePaths: 20, meshes: 2 });
    expect(dispatchedPasses(scene)).toBe(2);
    for (let army = 0; army < 20; army += 1) paths.removePath(army);
    frame();
    expect(paths.getStats()).toMatchObject({ activePaths: 0, chevrons: 0, markVertices: 0, meshes: 0 });
    expect(dispatchedPasses(scene)).toBe(0);
  });
});
