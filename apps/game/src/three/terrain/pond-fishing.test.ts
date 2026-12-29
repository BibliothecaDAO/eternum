import { nonEmpty } from "@/testing/non-empty";
import { FISH } from "@bibliothecadao/types";
import { Box3, BoxGeometry, InstancedMesh, Line, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { it, expect } from "vitest";
import { fishGeometry, fishScale } from "../structures/pond-fish";
import { POND_JETTY, POND_WATER_Y } from "../structures/nature-kit";
import { realmWallKitPath } from "../structures/realm-view-kit";
import { latticeToWorld } from "../utils/hex-lattice";
import { Cast } from "./pond-fishing";
import { FLAT_TERRAIN_SURFACE } from "./terrain-surface";

const pond = { col: 10, row: 10 };
const fish = FISH.map((_, i) => ({ species: i + 1, size: i * 5, shimmer: i % 2 === 0 }));

it("casts across touching water only, skipping a separate Pond", () => {
  const near = { ...pond, col: 11 };
  const lake = [pond, near, { ...pond, col: 14 }];
  const cast = (plots: (typeof pond)[], reach: number) => {
    const scene = new Scene();
    const fishing = new Cast(scene, FLAT_TERRAIN_SURFACE, plots, pond);
    fishing.step({ pond, phase: { kind: "waiting", reach }, elapsed: 1 }, true);
    const float = scene.children[0]!.children.find((c) => c.visible && c.children.length)!;
    const at = float.position.clone();
    fishing.dispose();
    return at;
  };
  const end = cast(lake, 1);
  expect(end.x).toBeCloseTo(latticeToWorld(11, 10).x + 0.35);
  expect(end.z).toBeCloseTo(latticeToWorld(11, 10).z);
  expect(end.y).toBe(POND_WATER_Y);
  expect(cast(lake, 0)).toEqual(cast([pond], 0));
  expect(cast(lake, 0.5).x).toBeLessThan(end.x);
});

it("draws every catalog fish on the line", () => {
  expect(fishScale(0)).toBeCloseTo(0.8);
  expect(fishScale(63)).toBeCloseTo(1.2);
  for (const caught of nonEmpty(fish)) {
    const body = fishGeometry(caught);
    expect(body.boundingBox!.max.x).toBeGreaterThan(0.4);
    expect(body.boundingBox!.min.x).toBeLessThan(-0.5);
    body.dispose();
  }
});

it("ends the arc at the bobber, splashes only with motion, and clears the cast on exit", () => {
  const scene = new Scene();
  const fishing = new Cast(scene, FLAT_TERRAIN_SURFACE, [pond], pond);
  const reach = 0.6;
  fishing.step({ pond, phase: { kind: "aiming", reach }, elapsed: 1 }, false);
  const group = scene.children[0]!;
  const arc = group.children.find((c) => c instanceof Line) as Line;
  const path = arc.geometry.getAttribute("position");
  const end = { x: path.getX(path.count - 1), z: path.getZ(path.count - 1) };
  expect(path.getY(0)).toBeCloseTo(POND_JETTY.postHeight);
  expect(arc.geometry.drawRange.count).toBe(path.count);
  fishing.step({ pond, phase: { kind: "waiting", reach }, elapsed: 12 }, false);
  const float = group.children.find((c) => c.visible && c.children.length)!;
  expect(float.position.x).toBeCloseTo(end.x);
  expect(float.position.z).toBeCloseTo(end.z);
  expect(arc.visible).toBe(true);
  expect(arc.geometry.drawRange.count).toBe(2);
  expect(path.getX(1)).toBeCloseTo(float.position.x);
  expect(path.getY(1)).toBeCloseTo(float.position.y);
  expect(path.getZ(1)).toBeCloseTo(float.position.z);
  expect(arc.geometry.getAttribute("lineDistance").getX(1)).toBe(0);
  const splash = group.children.find((c) => c instanceof InstancedMesh)!;
  for (const reduced of [false, true]) {
    fishing.step({ pond, phase: { kind: "bite", reach }, elapsed: 0.2 }, reduced);
    expect(splash.visible).toBe(!reduced);
    expect(float.visible).toBe(false);
  }
  fishing.step({ pond, phase: { kind: "landed", reach, fish: fish[0]! }, elapsed: 1 }, false);
  expect(arc.visible).toBe(false);
  expect(group.children.at(-1)?.scale.x).toBeCloseTo(0.45 * fishScale(fish[0]!.size));
  fishing.dispose();
  expect(scene.children).toEqual([]);
});

it("keeps the portrait float legible and reduces its width and dip on a wide screen", () => {
  const scene = new Scene();
  const fishing = new Cast(scene, FLAT_TERRAIN_SURFACE, [pond], pond);
  const camera = new PerspectiveCamera();
  for (const [width, height, scale] of [
    [390, 844, 1],
    [1440, 900, 0.7],
  ] as const) {
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    fishing.frameJetty(camera);
    fishing.step({ pond, phase: { kind: "nibble", reach: 0.6 }, elapsed: 0.225 }, false);
    const float = scene.children[0]!.children.find((c) => c.visible && c.children.length)!;
    const bounds = new Box3().setFromObject(float);
    expect(bounds.max.x - bounds.min.x).toBeCloseTo(0.068 * scale, 4);
    expect(float.position.y).toBeCloseTo(POND_WATER_Y - 0.018 * scale, 4);
  }
  fishing.dispose();
});

it("draws only the wall facing the jetty and restores the shared wall when the view changes or closes", () => {
  const scene = new Scene();
  const near = new BoxGeometry(1, 1, 1, 4, 4, 4);
  const far = near.clone().translate(10, 0, 0);
  const full = mergeGeometries([near, far]);
  const wall = new Mesh(full, new MeshBasicMaterial());
  wall.userData.settlementModelPath = realmWallKitPath("keep", 3);
  scene.add(wall);
  const fishing = new Cast(scene, FLAT_TERRAIN_SURFACE, [pond], pond);
  const camera = new PerspectiveCamera(45, 1);
  camera.position.z = 4;
  fishing.frameJetty(camera);
  expect(wall.geometry.index!.array).toEqual(near.index!.array);
  expect(full.index!.count).toBe(near.index!.count + far.index!.count);
  camera.aspect = 8;
  camera.updateProjectionMatrix();
  fishing.frameJetty(camera);
  expect(wall.geometry).toBe(full);
  camera.position.x = 40;
  fishing.frameJetty(camera);
  expect(wall.visible).toBe(false);
  fishing.dispose();
  expect(wall.visible).toBe(true);
  expect(wall.geometry).toBe(full);
  near.dispose();
  far.dispose();
  full.dispose();
  wall.material.dispose();
});
