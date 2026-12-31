import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { Color, Texture } from "three";
import { describe, expect, it } from "vitest";

import { structureMeaning } from "@/ui/design-system/domain-icon-meaning";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { nonEmpty } from "@/testing/non-empty";
import { StructureType } from "@bibliothecadao/types";

import { StrategicMarkerLayer } from "./strategic-marker-layer";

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
    expect(loads.filter((url) => url.startsWith("data:image/svg"))).toEqual([
      courtIcon(structureMeaning(StructureType.Mine)),
      courtIcon(structureMeaning(StructureType.Village)),
      courtIcon("army"),
    ]);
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
