import { Color, Texture } from "three";
import { describe, expect, it } from "vitest";

import { structureMeaning } from "@/ui/design-system/domain-icon-meaning";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { nonEmpty } from "@/testing/non-empty";
import { StructureType } from "@bibliothecadao/types";

import { STRATEGIC_MARKER_HEIGHT, StrategicMarkerLayer } from "./strategic-marker-layer";

const createLayer = () => {
  const loads: string[] = [];
  const layer = new StrategicMarkerLayer({
    loadTexture: (path) => {
      loads.push(path);
      return Promise.resolve(new Texture());
    },
  });
  return { layer, loads };
};

const meshNamed = (layer: StrategicMarkerLayer, name: string) => {
  const mesh = layer.object3d.children.find((child) => child.name === name);
  if (!mesh || !("instanceMatrix" in mesh)) throw new Error(`missing ${name}`);
  return mesh as import("three").InstancedMesh;
};

describe("StrategicMarkerLayer", () => {
  it("draws each far-view pool in its structure's own painting: a bank as the bank, never a chest", () => {
    const { layer, loads } = createLayer();
    expect(loads).toContain(iconUrl(structureMeaning(StructureType.Bank)));
    expect(loads).not.toContain(iconUrl("chest"));
    layer.dispose();
  });

  it("drops all old-layer markers and reuses the pools on a return crossing", () => {
    const { layer } = createLayer();
    const realms = meshNamed(layer, "strategic-structure:realm");
    layer.setStructure(7, "realm", 12, 3, new Color("red"));
    layer.setArmy(9, "T1", 13, 3, new Color("green"));
    layer.commit();
    layer.clear();
    expect(layer.metrics).toMatchObject({ structures: 0, armies: 0, drawCalls: 0 });
    expect(nonEmpty(layer.object3d.children).every((mesh) => (mesh as import("three").InstancedMesh).count === 0)).toBe(
      true,
    );
    layer.setStructure(7, "realm", 12, 3, new Color("red"));
    layer.commit();
    expect(meshNamed(layer, "strategic-structure:realm")).toBe(realms);
    expect(realms.count).toBe(1);
    expect(layer.metrics).toMatchObject({ structures: 1, armies: 0 });
    layer.dispose();
  });

  it("places one tinted instance per structure in its kind's pool and uploads only the touched range", () => {
    const { layer } = createLayer();
    layer.setStructure(7, "realm", 12.5, -3, new Color(0xff0000));
    layer.setStructure(8, "village", 1, 2, new Color(0x00ff00));
    layer.commit();

    const realms = meshNamed(layer, "strategic-structure:realm");
    expect(realms.count).toBe(1);
    const matrix = Array.from(realms.instanceMatrix.array.slice(12, 15));
    expect(matrix[0]).toBe(12.5);
    expect(matrix[1]).toBeCloseTo(STRATEGIC_MARKER_HEIGHT);
    expect(matrix[2]).toBe(-3);
    expect(Array.from(realms.instanceColor!.array.slice(0, 3))).toEqual([1, 0, 0]);
    expect(meshNamed(layer, "strategic-structure:village").count).toBe(1);
    expect(layer.metrics).toMatchObject({ structures: 2, armies: 0, uploadedInstances: 2, commits: 1 });
  });

  it("moves a structure between pools when its kind changes and swap-removes densely", () => {
    const { layer } = createLayer();
    layer.setStructure(1, "village", 0, 0, new Color(0xffffff));
    layer.setStructure(2, "village", 5, 5, new Color(0x0000ff));
    layer.setStructure(1, "realm", 0, 0, new Color(0xffffff));
    layer.commit();

    const villages = meshNamed(layer, "strategic-structure:village");
    expect(villages.count).toBe(1);
    const moved = Array.from(villages.instanceMatrix.array.slice(12, 15));
    expect([moved[0], moved[2]]).toEqual([5, 5]);
    expect(moved[1]).toBeCloseTo(STRATEGIC_MARKER_HEIGHT);
    expect(meshNamed(layer, "strategic-structure:realm").count).toBe(1);

    layer.removeStructure(2);
    layer.commit();
    expect(villages.count).toBe(0);
    expect(layer.metrics.structures).toBe(1);
  });

  it("keys army markers by tier and re-tilts every marker when the view pitch changes", () => {
    const { layer } = createLayer();
    layer.setArmy(40, "T2", 3, 4, new Color(0x123456));
    layer.commit();
    const tierTwo = meshNamed(layer, "strategic-army:T2");
    const before = Array.from(tierTwo.instanceMatrix.array.slice(0, 12));

    layer.setViewPitch(Math.PI / 2);
    layer.commit();
    const after = Array.from(tierTwo.instanceMatrix.array.slice(0, 12));
    expect(after).not.toEqual(before);
    expect(layer.metrics).toMatchObject({ armies: 1, uploadedInstances: 2 });

    layer.setArmy(40, "T3", 3, 4, new Color(0x123456));
    layer.commit();
    expect(tierTwo.count).toBe(0);
    expect(meshNamed(layer, "strategic-army:T3").count).toBe(1);
  });

  it("keeps a pool hidden until its texture lands and counts only textured pools as draws", async () => {
    const { layer, loads } = createLayer();
    layer.setStructure(1, "hyperstructure", 0, 0, new Color(0xffffff));
    layer.commit();
    expect(layer.metrics.drawCalls).toBe(0);
    await Promise.resolve();
    await Promise.resolve();
    layer.commit();
    expect(meshNamed(layer, "strategic-structure:hyperstructure").visible).toBe(true);
    expect(layer.metrics.drawCalls).toBe(1);
    expect(loads).toContain("/icons/facets/64/hyperstructure.webp");
  });

  it("grows every pool past any count, keeping each marker's place and colour and showing it once its texture lands", async () => {
    const { layer } = createLayer();
    const markerCount = 1500;
    const pools = layer.object3d.children.map((child) => child.name);
    pools.forEach((name, poolIndex) => {
      const [group, kind] = name.split(":");
      for (let index = 0; index < markerCount; index += 1) {
        const color = new Color(index / markerCount, poolIndex / pools.length, 0.5);
        if (group === "strategic-army")
          layer.setArmy(poolIndex * markerCount + index, kind as "T1", index, poolIndex, color);
        else layer.setStructure(poolIndex * markerCount + index, kind as "realm", index, poolIndex, color);
      }
    });
    layer.commit();
    await Promise.resolve();
    await Promise.resolve();

    expect(layer.object3d.children.map((child) => child.name).sort()).toEqual([...pools].sort());
    nonEmpty(pools).forEach((name, poolIndex) => {
      const pool = meshNamed(layer, name);
      expect(pool.count).toBe(markerCount);
      expect(pool.visible).toBe(true);
      for (const index of [0, 1023, 1024, markerCount - 1]) {
        expect([pool.instanceMatrix.array[index * 16 + 12], pool.instanceMatrix.array[index * 16 + 14]]).toEqual([
          index,
          poolIndex,
        ]);
        expect(pool.instanceColor!.array[index * 3]).toBeCloseTo(index / markerCount);
      }
    });
    expect(layer.metrics.structures + layer.metrics.armies).toBe(pools.length * markerCount);
    layer.dispose();
  });
});
