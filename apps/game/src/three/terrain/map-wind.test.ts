import { Scene, InstancedMesh, MeshBasicMaterial, Matrix4 } from "three";
import { windAppearance } from "../effects/weather-nodes";
import { WindPlanes } from "../effects/wind-planes";
import { nonEmpty } from "@/testing/non-empty";
import { getHexesWithinRadius } from "@bibliothecadao/types";
import { expeditionCenter, expeditionRing } from "@bibliothecadao/eternum/expeditions";
import { nativeRingConstants } from "@bibliothecadao/eternum/game-client";
import { float, vec2 } from "three/tsl";
import { afterEach, expect, it } from "vitest";
import { evaluateTsl } from "@/testing/terrain/tsl-evaluate";
import { underworldLight } from "../materials/figure-light";
import { latticeToWorld } from "../utils/hex-lattice";
import { groundNumber } from "./terrain-biome-map";
import type { TerrainGround } from "./terrain-palette";
import { crossRings, MAP_RINGS, ringExposure, ringLight, windyCell } from "./map-rings";

afterEach(() => {
  MAP_RINGS.on.value = 0;
  MAP_RINGS.centre.value.set(0, 0);
  underworldLight.value = 0;
});

it.each([false, true])("keeps dust on sand and ring wind cool on green ground and snow (high %s)", (high) => {
  const sample = (ground: TerrainGround, stream: number) => {
    const { color, opacity } = windAppearance(float(groundNumber(ground)), float(stream), float(1), high);
    return { color: evaluateTsl(color), opacity: evaluateTsl(opacity)[0] };
  };
  const breeze = high ? 0.07 : 0.11;
  for (const ground of ["grass", "forest"] as const) {
    expect(sample(ground, 0).opacity).toBe(0);
    expect(sample(ground, 1)).toEqual({ color: [0.55, 0.65, 0.7], opacity: breeze });
  }
  expect(sample("snow", 1)).toEqual({ color: [0.73, 0.85, 0.98], opacity: breeze });
  expect(sample("sand", 0)).toEqual({
    color: high ? [0.85, 0.75, 0.55] : [0.7, 0.6, 0.4],
    opacity: high ? 0.4 : 0.52,
  });
});

it.each([0, 1, 2])("lights and bends every tile by its actual expedition ring at depth %i", (depth) => {
  const { DARK, RING_COUNT, RING_WIDTH_STEPS } = nativeRingConstants;
  const rules = { spacing: 100 };
  const middle = expeditionCenter(rules, { col: 0, row: depth * rules.spacing });
  const origin = latticeToWorld(middle.col, middle.row);
  MAP_RINGS.on.value = 1;
  MAP_RINGS.centre.value.set(origin.x, origin.z);
  underworldLight.value = Number(depth !== 0);
  const reach = RING_COUNT * RING_WIDTH_STEPS;
  const tiles = getHexesWithinRadius(middle.col, middle.row, reach);
  for (const { col, row } of nonEmpty([middle, ...tiles])) {
    const ring = expeditionRing(rules, { col, row });
    expect(ring).not.toBe(DARK);
    const expected = (ring - 1) / (RING_COUNT - 1);
    const { x, z } = latticeToWorld(col, row);
    expect(ringExposure(x, z)).toBe(expected);
    const light = evaluateTsl(ringLight(vec2(x, z)).danger)[0]!;
    expect(1 + Math.round(light * (RING_COUNT - 1))).toBe(ring);
    if (expected > 0) expect(windyCell(x, z, 0)).toBe(true);
  }
});

it("leaves unringed ground unchanged", () => {
  const at = latticeToWorld(14, 0);
  expect(ringExposure(at.x, at.z)).toBe(0);
  expect(evaluateTsl(ringLight(vec2(at.x, at.z)).danger)).toEqual([0]);
});

it("moves both sheets from the outer belt to the centre even at the same camera position", () => {
  const scene = new Scene();
  const wind = new WindPlanes(
    scene,
    () => 0,
    () => new MeshBasicMaterial(),
  );
  const atCentre = () =>
    scene.children.map((sheet) => {
      if (!(sheet instanceof InstancedMesh)) throw new Error("Missing wind mesh");
      const matrix = new Matrix4();
      for (let i = 0; i < sheet.count; i++) {
        sheet.getMatrixAt(i, matrix);
        if (matrix.elements[12] === 0 && matrix.elements[14] === 0) return true;
      }
      return false;
    });
  MAP_RINGS.on.value = 1;
  wind.update(windyCell);
  expect(atCentre()).toEqual([false, false]);
  underworldLight.value = 1;
  wind.update(windyCell);
  expect(atCentre()).toEqual([true, true]);
  MAP_RINGS.centre.value.set(60, 0);
  wind.update(windyCell);
  expect(atCentre()).toEqual([false, false]);
  wind.hide();
  expect(scene.children.map((sheet) => (sheet as InstancedMesh).count)).toEqual([0, 0]);
  wind.dispose();
  expect(scene.children).toHaveLength(0);
});

it("sends a gust on entering greater danger and leaves it there when another army returns", () => {
  const { on, gust } = MAP_RINGS;
  const previous = gust.value.clone();
  try {
    on.value = 1;
    const edge = nativeRingConstants.RING_WIDTH_STEPS;
    const home = latticeToWorld(edge, 0);
    const beyond = latticeToWorld(edge + 1, 0);
    crossRings(ringExposure(home.x, home.z), beyond);
    crossRings(ringExposure(beyond.x, beyond.z), home);
    expect([gust.value.x, gust.value.y]).toEqual([beyond.x, beyond.z]);
    underworldLight.value = 1;
    crossRings(ringExposure(beyond.x, beyond.z), home);
    expect([gust.value.x, gust.value.y]).toEqual([home.x, home.z]);
  } finally {
    gust.value.copy(previous);
  }
});
