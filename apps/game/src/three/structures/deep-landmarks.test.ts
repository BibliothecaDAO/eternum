import { deepSites } from "@bibliothecadao/types";
import { ASPECT_HEX } from "@/tokens";
import { Color, type InstancedMesh, MeshStandardMaterial, PlaneGeometry } from "three";
import { describe, expect, it, vi } from "vitest";
import { DEEP_EMPTY_GEM, DeepLandmarkModel, loadDeepLandmark } from "./deep-landmarks";
import { isGroundLight } from "./procgen-ground-light";

vi.mock("../utils/contact-shadow", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../utils/contact-shadow")>()),
  getContactShadowResources: () => ({ geometry: new PlaneGeometry(1, 1), material: new MeshStandardMaterial() }),
}));

const glowOf = (mesh: InstancedMesh, slot: number) => {
  const glow = mesh.geometry.getAttribute("landmarkGlow");
  return [glow.getX(slot), glow.getY(slot), glow.getZ(slot)];
};

const asStored = (hex: string) => new Color(hex).toArray().map((channel) => Math.fround(channel));

const stoneColour = async (key: (typeof deepSites)[number]["key"], activation: number) => {
  const landmark = await loadDeepLandmark(key, activation);
  let colour: Color | undefined;
  landmark.scene.traverse((node) => {
    const material = (node as { material?: { name?: string; color?: Color } }).material;
    if (material?.name === "Procgen stone") colour = material.color;
  });
  return colour!.r;
};

describe("Deep site landmarks", () => {
  it("lights each active site's held gem in its holder's Aspect colour and an empty one dark", async () => {
    for (const { key, name } of deepSites) {
      const model = new DeepLandmarkModel(await loadDeepLandmark(key, 1), 2, name, 1);
      const gems = model.instancedMeshes.filter((mesh) => mesh.geometry.getAttribute("landmarkGlow"));
      expect(gems, key).toHaveLength(1);
      model.setHolderColorAt(0, ASPECT_HEX[1]);
      model.setHolderColorAt(1, null);
      expect(glowOf(gems[0]!, 0)).toEqual(asStored(ASPECT_HEX[1]));
      expect(gems[0]!.geometry.getAttribute("landmarkLit").getX(0)).toBe(1);
      expect(glowOf(gems[0]!, 1)).toEqual(asStored(DEEP_EMPTY_GEM));
      expect(gems[0]!.geometry.getAttribute("landmarkLit").getX(1)).toBe(0);
      model.dispose();
    }
  });

  it("keeps a dormant site unlit: no held gem, no light on the ground and its stone dimmed", async () => {
    for (const { key, name } of deepSites) {
      const landmark = await loadDeepLandmark(key, 0);
      let groundLights = 0;
      landmark.scene.traverse((node) => {
        if ("isMesh" in node && isGroundLight(node as never)) groundLights += 1;
      });
      expect(groundLights, key).toBe(0);
      const model = new DeepLandmarkModel(landmark, 2, name, 0);
      expect(model.instancedMeshes.some((mesh) => mesh.geometry.getAttribute("landmarkGlow"))).toBe(false);
      model.dispose();
      expect(await stoneColour(key, 0)).toBeCloseTo((await stoneColour(key, 1)) * 0.58, 3);
    }
  });
});
