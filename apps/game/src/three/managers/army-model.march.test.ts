// @vitest-environment jsdom
import { BiomeType, TroopTier, TroopType } from "@bibliothecadao/types";
import { GroundContacts } from "../terrain/ground-contacts";
import { DirectionalLight, Group, Euler, type InstancedMesh, Matrix4, Scene, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";

import { ArmyModel } from "./army-model";
import { worldYawBetween } from "../utils/unit-facing";

vi.mock("@/ui/config", async (importOriginal) => ({ ...(await importOriginal<object>()), FELT_CENTER: () => 0 }));

const ARMY = 7;
const GROUND = 0.03;
const tile = (column: number) => new Vector3(column * Math.sqrt(3), GROUND, 0);

const placedArmy = (scene = new Scene()) => {
  const model = new ArmyModel(scene, () => BiomeType.Grassland);
  model.updateInstance(ARMY, 0, tile(0), new Vector3(1, 1, 1), new Euler());
  return model;
};

// Plays frames until the march ends, returning the height the army is drawn at on each frame.
const marchHeights = (model: ArmyModel, frames = 600) => {
  const heights: number[] = [];
  for (let frame = 0; frame < frames && model.isEntityMoving(ARMY); frame++) {
    model.updateMovements(1 / 60);
    heights.push(model.getInstanceData(ARMY)!.position.y);
  }
  return heights;
};

describe("a marching army", () => {
  it("stands on its ground on every frame of its march and stops at its tile's centre", () => {
    const model = placedArmy();
    model.startMovement(ARMY, [tile(0), tile(1), tile(2)], 0, TroopType.Knight, TroopTier.T1);

    const heights = marchHeights(model);

    expect(model.isEntityMoving(ARMY)).toBe(false);
    expect(heights.length).toBeGreaterThan(30);
    expect(Math.max(...heights.map((height) => Math.abs(height - GROUND)))).toBeLessThan(1e-6);
    const rest = model.getInstanceData(ARMY)!.position;
    expect(rest.distanceTo(tile(2))).toBeLessThan(1e-9);
  });

  it("turns a standing army to face its combat opponent and keeps that yaw", () => {
    const model = placedArmy();
    const opponent = new Vector3(-Math.sqrt(3), GROUND, -2);
    model.setEntityFacing(ARMY, opponent);
    const expectedYaw = worldYawBetween(tile(0), opponent);
    const facing = model.getInstanceData(ARMY)!.rotation!;
    expect(facing.x).toBe(0);
    expect(facing.z).toBe(0);
    expect(facing.y).toBeCloseTo(expectedYaw);
  });

  it("has its ring and shadow under its figure while it steps up to a foe, and on its tile once it is back", () => {
    const scene = new Scene();
    const model = placedArmy(scene);
    const marks = scene.getObjectByName("army-foot-marks") as InstancedMesh;
    const ground = new Group();
    const contacts = new GroundContacts(ground, () => ({
      biome: BiomeType.Grassland,
      height: GROUND,
      normal: [0, 1, 0],
    }));
    const sun = new DirectionalLight();
    sun.castShadow = true;
    sun.position.set(-1, 1, 0);
    const markX = () => {
      contacts.begin(null, sun);
      model.drawContacts(contacts);
      contacts.finish();
      const batch = ground.children[0] as InstancedMesh;
      expect(batch.count).toBe(1);
      const projected = new Matrix4();
      batch.getMatrixAt(0, projected);
      const matrix = new Matrix4();
      marks.getMatrixAt(0, matrix);
      const x = matrix.elements[12];
      expect(projected.elements[12] + projected.elements[8] / 2).toBeCloseTo(x + 1);
      return x;
    };
    model.standMarksWith(new Map([[ARMY, new Vector3(0.85, 0, 0)]]));
    expect(markX()).toBeCloseTo(0.85);
    model.updateInstance(ARMY, 0, tile(1), new Vector3(1, 1, 1), new Euler());
    expect(markX()).toBeCloseTo(Math.sqrt(3) + 0.85);
    model.standMarksWith(new Map());
    expect(markX()).toBeCloseTo(Math.sqrt(3));
    contacts.dispose();
  });
});
