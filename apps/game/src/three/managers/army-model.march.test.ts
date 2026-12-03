// @vitest-environment jsdom
import { BiomeType, TroopTier, TroopType } from "@bibliothecadao/types";
import { Euler, Scene, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";

import { ArmyModel } from "./army-model";
import { armyGroundSpeedOf } from "../characters/clip-troops/clip-troop-army-layer";
import { TROOP_CLIPS } from "../characters/clip-troops/clip-troop-models";
import { worldYawBetween } from "../utils/unit-facing";
import { getHexForWorldPosition } from "../utils";
import { resolveTerrainSpeedMultiplier } from "../utils/spline-path";
import { nonEmpty } from "@/testing/non-empty";

vi.mock("@/ui/config", async (importOriginal) => ({ ...(await importOriginal<object>()), FELT_CENTER: () => 0 }));

const ARMY = 7;
const GROUND = 0.03;
const tile = (column: number) => new Vector3(column * Math.sqrt(3), GROUND, 0);

const placedArmy = () => {
  const model = new ArmyModel(new Scene(), () => BiomeType.Grassland);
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

  it("stays on its ground when a new order replaces its march halfway", () => {
    const model = placedArmy();
    model.startMovement(ARMY, [tile(0), tile(1), tile(2)], 0, TroopType.Knight, TroopTier.T1);
    const firstHalf = marchHeights(model, 30);

    // The army manager walks a replaced march on from where the army is drawn.
    const walkingFrom = model.getEntityWorldPosition(ARMY)!;
    model.startMovement(ARMY, [walkingFrom, tile(3)], 0, TroopType.Knight, TroopTier.T1);
    const secondHalf = marchHeights(model);

    expect(model.isEntityMoving(ARMY)).toBe(false);
    expect(Math.max(...[...firstHalf, ...secondHalf].map((height) => Math.abs(height - GROUND)))).toBeLessThan(1e-6);
    expect(model.getInstanceData(ARMY)!.position.y).toBe(GROUND);
  });

  it("reports its ground speed as fast as its body walks, slowing into its start and its stop on a long march", () => {
    const model = placedArmy();
    model.startMovement(ARMY, nonEmpty([0, 1, 2, 3, 4, 5, 6, 7, 8]).map(tile), 0, TroopType.Knight, TroopTier.T1);
    const cruise = armyGroundSpeedOf(TroopType.Knight, TroopTier.T1, false);
    const misses: number[] = [];
    let at = model.getInstanceData(ARMY)!.position.clone();
    for (let frame = 0; frame < 1200 && model.isEntityMoving(ARMY); frame++) {
      const reported = model.getEntityGroundSpeed(ARMY) ?? 0;
      model.updateMovements(1 / 60);
      const next = model.getInstanceData(ARMY)!.position.clone();
      if (next.distanceTo(tile(8)) > 0.1) misses.push(Math.abs(reported - next.distanceTo(at) * 60));
      at = next;
    }
    expect(model.isEntityMoving(ARMY)).toBe(false);
    expect(Math.max(...nonEmpty(misses))).toBeLessThan(cruise * 0.15);
  });

  it("gathers and sheds its speed smoothly on a long march, and takes as long as its length at its stride", () => {
    const model = placedArmy();
    const path = nonEmpty([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]).map(tile);
    model.startMovement(ARMY, path, 0, TroopType.Knight, TroopTier.T1);
    const stride =
      armyGroundSpeedOf(TroopType.Knight, TroopTier.T1, false) * resolveTerrainSpeedMultiplier(BiomeType.Grassland);
    const speeds: number[] = [];
    let at = model.getInstanceData(ARMY)!.position.clone();
    let frames = 0;
    for (; frames < 2400 && model.isEntityMoving(ARMY); frames++) {
      model.updateMovements(1 / 60);
      const next = model.getInstanceData(ARMY)!.position.clone();
      if (next.distanceTo(path.at(-1)!) > 0.1) speeds.push(next.distanceTo(at) * 60);
      at = next;
    }
    const jumps = nonEmpty(speeds.slice(1)).map((speed, index) => Math.abs(speed - speeds[index]!));
    expect(Math.max(...jumps)).toBeLessThan(stride * 0.05);
    const walkSeconds = path.at(-1)!.distanceTo(path[0]!) / stride;
    expect(frames / 60).toBeGreaterThan(walkSeconds);
    expect(frames / 60).toBeLessThan(walkSeconds + 0.5);
  });

  it("runs its march at no less than 30% of its stride's pace, and settles into rest for its first and last steps instead of freezing mid-stride", () => {
    const model = placedArmy();
    model.startMovement(ARMY, nonEmpty([0, 1, 2, 3, 4, 5]).map(tile), 0, TroopType.Knight, TroopTier.T1);
    const frames: { motion: string; speed: number; step: number }[] = [];
    let at = model.getInstanceData(ARMY)!.position.clone();
    for (let frame = 0; frame < 1200 && model.isEntityMoving(ARMY); frame++) {
      const motion = model.getEntityMotion(ARMY);
      const speed = model.getEntityGroundSpeed(ARMY) ?? 0;
      model.updateMovements(1 / 60);
      const next = model.getInstanceData(ARMY)!.position.clone();
      frames.push({ motion, speed, step: next.distanceTo(at) });
      at = next;
    }
    const cruise = Math.max(...nonEmpty(frames).map(({ speed }) => speed));
    const running = nonEmpty(frames.filter(({ motion }) => motion === TROOP_CLIPS.run));
    const firstRun = frames.findIndex(({ motion }) => motion === TROOP_CLIPS.run);
    const lastRun = frames.findLastIndex(({ motion }) => motion === TROOP_CLIPS.run);
    const glide = (span: typeof frames) => span.reduce((sum, { step }) => sum + step, 0);
    expect(Math.min(...running.map(({ speed }) => speed))).toBeGreaterThan(cruise * 0.29);
    expect(lastRun).toBeLessThan(frames.length - 1);
    const tenthOfATile = tile(1).x / 10;
    expect(glide(frames.slice(0, firstRun))).toBeLessThan(tenthOfATile);
    expect(glide(frames.slice(lastRun + 1))).toBeLessThan(tenthOfATile);
    expect(model.getEntityMotion(ARMY)).toBe(TROOP_CLIPS.rest);
  });

  it("sails at a ship's speed once it boards, not at the stride its march started with", () => {
    const shore = getHexForWorldPosition(tile(4)).col;
    const biomeAt = (col: number) => (col < shore ? BiomeType.Grassland : BiomeType.Ocean);
    const model = new ArmyModel(new Scene(), (col) => biomeAt(col));
    model.updateInstance(ARMY, 0, tile(0), new Vector3(1, 1, 1), new Euler());
    const path = Array.from({ length: 9 }, (_, column) => tile(column));
    model.startMovement(ARMY, path, 0, TroopType.Knight, TroopTier.T1);
    const speedNear = (column: number) => {
      while (model.isEntityMoving(ARMY) && model.getInstanceData(ARMY)!.position.x < tile(column).x) {
        model.updateMovements(1 / 60);
      }
      return model.getEntityGroundSpeed(ARMY)!;
    };
    const onLand = speedNear(3);
    const atSea = speedNear(6);
    const stride = (sailing: boolean, biome: BiomeType) =>
      armyGroundSpeedOf(TroopType.Knight, TroopTier.T1, sailing) * resolveTerrainSpeedMultiplier(biome);
    expect(atSea / onLand).toBeCloseTo(stride(true, BiomeType.Ocean) / stride(false, BiomeType.Grassland), 1);
  });

  it("faces its movement direction on every frame from anticipation through settlement across hex directions", () => {
    const destinations = [
      new Vector3(Math.sqrt(3) * 2, GROUND, 0),
      new Vector3(0, GROUND, 3),
      new Vector3(-Math.sqrt(3) * 2, GROUND, 0),
      new Vector3(0, GROUND, -3),
      new Vector3(Math.sqrt(3), GROUND, 1.5),
    ];

    for (const destination of destinations) {
      const model = new ArmyModel(new Scene(), () => BiomeType.Grassland);
      const start = new Vector3(0, GROUND, 0);
      model.updateInstance(99, 1, new Vector3(10, GROUND, 10), new Vector3(1, 1, 1), new Euler(0, 2.3, 0));
      model.updateInstance(ARMY, 0, start, new Vector3(1, 1, 1), new Euler());
      model.startMovement(ARMY, [start, destination], 0, TroopType.Knight, TroopTier.T1);

      const expectedYaw = worldYawBetween(start, destination);
      expect(model.getInstanceData(ARMY)!.rotation!.y).toBeCloseTo(expectedYaw);
      for (let frame = 0; frame < 600 && model.isEntityMoving(ARMY); frame++) {
        model.updateMovements(1 / 60);
        const yaw = model.getInstanceData(ARMY)!.rotation!.y;
        const delta = Math.atan2(Math.sin(yaw - expectedYaw), Math.cos(yaw - expectedYaw));
        expect(Math.abs(delta)).toBeLessThan(1e-3);
      }
      expect(model.isEntityMoving(ARMY)).toBe(false);
      const stoppedRotation = model.getInstanceData(ARMY)!.rotation!;
      expect(stoppedRotation.x).toBe(0);
      expect(stoppedRotation.z).toBe(0);
      const stoppedDelta = Math.atan2(
        Math.sin(stoppedRotation.y - expectedYaw),
        Math.cos(stoppedRotation.y - expectedYaw),
      );
      expect(Math.abs(stoppedDelta)).toBeLessThan(1e-3);
    }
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
});
