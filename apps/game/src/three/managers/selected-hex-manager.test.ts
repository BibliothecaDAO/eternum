import { PointLight, Scene } from "three";
import { describe, expect, it } from "vitest";

import { GroundLights } from "@/three/terrain/ground-lights";
import { FLAT_TERRAIN_SURFACE } from "@/three/terrain/terrain-surface";
import { SelectedHexManager } from "./selected-hex-manager";

describe("the selected hex", () => {
  it("warms the ground under it through the ground's lights while it is held, and leaves it dark once let go", () => {
    const scene = new Scene();
    const lights = new GroundLights();
    const selected = new SelectedHexManager(scene, FLAT_TERRAIN_SURFACE, lights);

    const atTexelMiddle = { x: 2.0625, z: 3.1875 };
    selected.setPosition(atTexelMiddle.x, atTexelMiddle.z);
    lights.follow(0, 0);
    const held = lights.read(atTexelMiddle.x, atTexelMiddle.z);
    expect(held.r).toBeCloseTo(0.31, 2);
    expect(held.g).toBeCloseTo(0.31, 2);
    expect(held.b).toBeCloseTo(0.06, 2);
    expect(lights.read(atTexelMiddle.x + 3.5, atTexelMiddle.z).r).toBe(0);

    selected.resetPosition();
    lights.follow(0, 0);
    expect(lights.read(atTexelMiddle.x, atTexelMiddle.z)).toEqual({ r: 0, g: 0, b: 0 });

    const pointLights: PointLight[] = [];
    scene.traverse((node) => {
      if (node instanceof PointLight) pointLights.push(node);
    });
    expect(pointLights).toEqual([]);
    selected.dispose();
  });
});
