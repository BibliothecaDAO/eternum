import { TroopTier } from "@bibliothecadao/types";
import { type InstancedMesh, Vector3 } from "three";
import { describe, expect, it } from "vitest";

import { MeleeImpactSystem } from "./melee-impact-system";

describe("melee impact system", () => {
  it("pools impact presentations and releases them after their visual lifetime", () => {
    const system = new MeleeImpactSystem(2);
    const input = {
      direction: new Vector3(1, 0, 0),
      target: new Vector3(2, 0, 3),
      tier: TroopTier.T2,
    };

    expect(system.spawn(input)).toBe(true);
    expect(system.spawn(input)).toBe(true);
    expect(system.spawn(input)).toBe(false);
    expect(system.getStats()).toMatchObject({ activeCount: 2, droppedCount: 1, spawnedCount: 2 });

    for (let index = 0; index < 5; index += 1) system.update(0.1);
    expect(system.getStats().activeCount).toBe(0);
    system.dispose();
  });

  it("draws no arc or ring while no impact plays, and only the impacts in play while some do", () => {
    const system = new MeleeImpactSystem(128);
    const meshes = ["melee-slash-arcs", "melee-contact-rings"].map(
      (name) => system.group.getObjectByName(name) as InstancedMesh,
    );
    const hit = { direction: new Vector3(1, 0, 0), target: new Vector3(0, 0, 0), tier: TroopTier.T1 };
    const drawn = () => meshes.map((mesh) => mesh.count);
    expect(drawn()).toEqual([0, 0]);
    system.spawn(hit);
    for (let frame = 0; frame < 3; frame += 1) system.update(0.1);
    system.spawn(hit);
    system.update(0.1);
    expect(drawn()).toEqual([2, 2]);
    system.update(0.1);
    expect(drawn()).toEqual([1, 1]);
    for (let frame = 0; frame < 5; frame += 1) system.update(0.1);
    expect(drawn()).toEqual([0, 0]);
    expect(meshes.map((mesh) => mesh.visible)).toEqual([true, true]);
    system.dispose();
  });

  it("sends nothing to the GPU while no impact plays, and the frames of one that does", () => {
    const system = new MeleeImpactSystem(4);
    const slashes = system.group.getObjectByName("melee-slash-arcs") as InstancedMesh;
    const idle = slashes.instanceMatrix.version;
    for (let frame = 0; frame < 30; frame += 1) system.update(1 / 60);
    expect(slashes.instanceMatrix.version).toBe(idle);

    system.spawn({ direction: new Vector3(1, 0, 0), target: new Vector3(0, 0, 0), tier: TroopTier.T1 });
    system.update(1 / 60);
    expect(slashes.instanceMatrix.version).toBeGreaterThan(idle);
    system.dispose();
  });

  it("carries its instance colours before the first impact, so the first hit draws with the pipeline compiled at entry", () => {
    const system = new MeleeImpactSystem(4);
    const meshes = ["melee-slash-arcs", "melee-contact-rings"].map(
      (name) => system.group.getObjectByName(name) as InstancedMesh,
    );
    const colours = meshes.map((mesh) => mesh.instanceColor);

    system.spawn({ direction: new Vector3(1, 0, 0), target: new Vector3(0, 0, 0), tier: TroopTier.T3 });
    system.update(1 / 60);

    expect(colours.every((colour) => colour !== null)).toBe(true);
    expect(meshes.map((mesh) => mesh.instanceColor)).toEqual(colours);
    expect(meshes[0].instanceColor).toBe(colours[0]);
    system.dispose();
  });
});
