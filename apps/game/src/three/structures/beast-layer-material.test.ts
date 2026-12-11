import MeshStandardNodeMaterial from "three/src/materials/nodes/MeshStandardNodeMaterial.js";
import { describe, it, expect } from "vitest";
import { MeshStandardMaterial, Texture } from "three";
import { createRiggedBeastLayerMaterial } from "./beast-layer-material";

describe("rigged beast layer material", () => {
  it("keeps the beast's own paint, normals and glowing parts under its layer's light", () => {
    const map = new Texture();
    const emissiveMap = new Texture();
    const material = createRiggedBeastLayerMaterial(
      new MeshStandardMaterial({ map, normalMap: new Texture(), emissiveMap }),
      3,
    ) as MeshStandardNodeMaterial;
    expect(material.map).toBe(map);
    expect(material.colorNode).toBeNull();
    expect(material.normalMap).not.toBeNull();
    const textures: unknown[] = [];
    material.emissiveNode!.traverse((node) => textures.push((node as { value?: unknown }).value));
    expect(textures).toContain(emissiveMap);
  });
});
