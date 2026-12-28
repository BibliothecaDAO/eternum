import { nonEmpty } from "@/testing/non-empty";
import { FISH } from "@bibliothecadao/types";
import { InstancedMesh, Line, Scene } from "three";
import { it, expect } from "vitest";
import { fishGeometry, fishScale } from "../structures/pond-fish";
import { POND_WATER_Y } from "../structures/nature-kit";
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
  fishing.step({ pond, phase: { kind: "waiting", reach }, elapsed: 12 }, false);
  const float = group.children.find((c) => c.visible && c.children.length)!;
  expect(float.position.x).toBeCloseTo(path.getX(path.count - 1));
  expect(float.position.z).toBeCloseTo(path.getZ(path.count - 1));
  const splash = group.children.find((c) => c instanceof InstancedMesh)!;
  for (const reduced of [false, true]) {
    fishing.step({ pond, phase: { kind: "bite", reach }, elapsed: 0.2 }, reduced);
    expect(splash.visible).toBe(!reduced);
    expect(float.visible).toBe(false);
  }
  fishing.step({ pond, phase: { kind: "landed", reach, fish: fish[0]! }, elapsed: 1 }, false);
  expect(group.children.at(-1)?.scale.x).toBeCloseTo(0.45 * fishScale(fish[0]!.size));
  fishing.dispose();
  expect(scene.children).toEqual([]);
});
