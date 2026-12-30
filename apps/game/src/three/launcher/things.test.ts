import {
  Box3,
  BoxGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Scene,
  Vector3,
} from "three";
import type { NodeFrame } from "three/webgpu";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { nonEmpty } from "@/testing/non-empty";
import { isTerrainWaterBiome } from "@/three/terrain/terrain-water";
import { worldHexToWorld } from "@/three/world-origin";

import { setCameraToPose } from "./camera-pose";
import { groundRequest, islandsFor } from "./grounds";
import { HOME_ISLES, type HomeIsles, homeStand, outOfIsle, RACE_ISLES, outOfLongIsle } from "./home-isles";
import { standThings } from "./things";

const soundPoint = vi.fn();
beforeEach(() => vi.useFakeTimers({ toFake: ["performance"] }));
afterEach(() => {
  vi.useRealTimers();
  soundPoint.mockClear();
});

const SCREEN = { width: 1000, height: 1000, phone: false };
const POSE = { target: [0, 0, 0], distance: 20, tilt: 90, turn: 0, fov: 50 } as const;

const boxAt = (x: number, z: number) => {
  const box = new Mesh(new BoxGeometry(2, 2, 2), new MeshBasicMaterial());
  box.position.set(x, 0, z);
  return box;
};

it("answers a point with the nearest place under it, and open sea with none", () => {
  const things = standThings(
    new Scene(),
    new Map([
      ["castle", [boxAt(0, 0)]],
      ["shop", [boxAt(0, 6)]],
      ["season", [boxAt(6, 0)]],
    ]),
    soundPoint,
  );
  const at = (x: number, y: number) => things.at(x, y, POSE, SCREEN);
  expect(at(500, 500)).toBe("shop");
  expect(at(820, 500)).toBe("season");
  expect(at(100, 100)).toBeNull();
  things.dispose();
});

it.each(["desktop", "phone"] as const)("picks every shore of the %s Home islands and leaves the sea clear", (size) => {
  const ground = `home-${size}` as const;
  const isles = HOME_ISLES[size];
  const names = Object.keys(isles) as (keyof HomeIsles)[];
  const objects = new Map(names.map((name) => [name, [new Group()]] as const));
  const things = standThings(new Scene(), objects, soundPoint, islandsFor(ground));
  const picked = new Set();
  for (const { col, row, biome } of nonEmpty(groundRequest(ground).cells)) {
    const { x, z } = worldHexToWorld(col, row);
    if (outOfLongIsle(x, z, RACE_ISLES[size]) < 1) continue;
    const nearest = names.toSorted((a, b) => outOfIsle(x, z, isles[a]) - outOfIsle(x, z, isles[b]))[0];
    const hit = things.at(500, 500, { ...POSE, tilt: 55, target: [x, 0, z] }, SCREEN);
    expect(hit).toBe(isTerrainWaterBiome(biome) ? null : nearest);
    if (hit) picked.add(hit);
  }
  expect(picked).toEqual(new Set(names));
  things.dispose();
});

const standTwo = () => {
  const things = standThings(
    new Scene(),
    new Map([
      ["castle", [boxAt(0, 0)]],
      ["shop", [boxAt(0, 6)]],
    ]),
    soundPoint,
  );
  things.advance(0.016, POSE);
  return things;
};

it("sounds once as the pointer comes on a thing, not while it stays or trembles at its edge", () => {
  const things = standTwo();
  const pointFor = (name: "castle" | "shop" | null) => {
    things.point(name);
    things.advance(0.016, POSE);
    vi.advanceTimersByTime(16);
    return soundPoint.mock.calls.length;
  };
  expect([pointFor("castle"), pointFor("castle")]).toEqual([1, 1]);
  expect([pointFor(null), pointFor("castle"), pointFor(null), pointFor("castle")]).toEqual([1, 1, 1, 1]);
  expect(pointFor("shop")).toBe(2);
  pointFor(null);
  vi.advanceTimersByTime(1000);
  expect(pointFor("shop")).toBe(3);
  things.dispose();
});

it("stays silent under a finger, and while the camera flies", () => {
  const things = standTwo();
  things.light("castle");
  things.advance(0.016, POSE);
  things.light(null);
  things.point("shop");
  things.advance(0.016, { ...POSE, distance: 18 });
  things.advance(0.016, { ...POSE, distance: 18 });
  expect(soundPoint.mock.calls).toEqual([]);
  things.point("castle");
  things.advance(0.016, { ...POSE, distance: 18 });
  expect(soundPoint.mock.calls).toEqual([[]]);
  things.dispose();
});

it("answers for a thing that came later only while its room is seen", () => {
  const things = standTwo();
  const room = new Group().add(boxAt(6, 0));
  room.visible = false;
  things.take(new Map([["season", room.children]]));
  const pressed = () => things.at(820, 500, POSE, SCREEN);
  expect(pressed()).toBeNull();
  room.visible = true;
  expect(pressed()).toBe("season");
  things.dispose();
});

it("answers a press on any soldier with the army, between two of them with the castle behind", () => {
  const things = standThings(new Scene(), new Map([["castle", [boxAt(0, 0)]]]), soundPoint);
  const soldierAt = (x: number) => new Box3().setFromCenterAndSize(new Vector3(x, 0, 2), new Vector3(0.4, 2, 0.4));
  things.put("army", [boxAt(0, 2)], [soldierAt(-0.8), soldierAt(0.8)]);
  const FRONT = { ...POSE, distance: 60, fov: 10 };
  const across = (x: number) => 500 + (x * 500) / (58 * Math.tan((5 * Math.PI) / 180));
  expect([-0.8, 0, 0.8].map((x) => things.at(across(x), 500, FRONT, SCREEN))).toEqual(["army", "castle", "army"]);
  things.dispose();
});

it("tells where a thing's top stands on the screen, and nowhere for one that is not there", () => {
  const things = standTwo();
  const [x, y] = things.signAt("castle", POSE, SCREEN)!;
  expect(x).toBeCloseTo(500);
  expect(y).toBeCloseTo(500 - 500 / (21 * Math.tan((25 * Math.PI) / 180)));
  expect(things.signAt("season", POSE, SCREEN)).toBeNull();
  things.dispose();
});

it.each(["desktop", "phone"] as const)(
  "keeps %s shoreline signs and taps on the built islands through a tablet turn",
  (size) => {
    const isles = HOME_ISLES[size];
    const names = Object.keys(isles) as (keyof HomeIsles)[];
    const things = standThings(
      new Scene(),
      new Map(names.map((name) => [name, [new Group()]] as const)),
      soundPoint,
      islandsFor(`home-${size}`),
    );
    for (const name of nonEmpty(names)) {
      const [x, z] = isles[name];
      for (const screen of [
        { width: 820, height: 1100, phone: true },
        { width: 1100, height: 820, phone: false },
      ]) {
        const { width, height } = screen;
        const pose = homeStand(size)(screen);
        const camera = new PerspectiveCamera(pose.fov, width / height);
        setCameraToPose(camera, pose);
        camera.updateMatrixWorld();
        const shore = new Vector3(x, 0, z).project(camera);
        const cx = ((1 + shore.x) * width) / 2;
        const cy = ((1 - shore.y) * height) / 2;
        expect(things.at(cx, cy, pose, screen)).toBe(name);
        if (name === "castle" && size === "desktop") continue;
        const [left, top, edge] = things.signAt(name, pose, screen)!;
        if (edge === "left") expect(left).toBeLessThan(cx);
        else if (edge === "right") expect(left).toBeGreaterThan(cx);
        else expect(top).toBeGreaterThan(cy);
        expect(things.at((left + cx) / 2, (top + cy) / 2, pose, screen)).toBe(name);
      }
    }
    things.dispose();
  },
);

interface LineNode {
  isWarming?: boolean;
  traverse(visit: (node: LineNode) => void): void;
  updateBefore(frame: NodeFrame): void;
}

const drawnInTheLine = (scene: Scene) => {
  const outline = scene.getObjectByName("thing outline") as Mesh;
  const drawn: { parts: readonly unknown[]; side: unknown }[] = [];
  const draw = ({ children, overrideMaterial }: Scene) =>
    void drawn.push({ parts: [...children], side: overrideMaterial?.side });
  const renderer = new Proxy({}, { get: (_, asked) => (asked === "render" ? draw : () => null) });
  const nodes = new Set<LineNode>();
  (outline.material as unknown as { colorNode: LineNode }).colorNode.traverse((node) => {
    if (node.isWarming !== undefined) nodes.add(node);
  });
  for (const node of nodes) node.updateBefore({ renderer, camera: new PerspectiveCamera() } as unknown as NodeFrame);
  return drawn;
};

it("draws the line round both sides of what is shown now, and never round a hidden part", () => {
  const [cup, shield] = [boxAt(0, 0), boxAt(2, 0)];
  const shelf = new Group().add(shield);
  const room = new Group().add(new Group().add(cup, shelf));
  const scene = new Scene();
  const things = standThings(scene, new Map([["seasons", [room.children[0]!]]]), soundPoint);
  things.light("seasons");
  expect(drawnInTheLine(scene)).toEqual([{ parts: [cup, shield], side: DoubleSide }]);
  shelf.visible = false;
  expect(drawnInTheLine(scene)).toEqual([{ parts: [cup], side: DoubleSide }]);
  shelf.visible = true;
  expect(drawnInTheLine(scene)).toEqual([{ parts: [cup, shield], side: DoubleSide }]);
  room.visible = false;
  expect(drawnInTheLine(scene)).toEqual([{ parts: [], side: DoubleSide }]);
  things.dispose();
});
