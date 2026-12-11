import MeshStandardNodeMaterial from "three/src/materials/nodes/MeshStandardNodeMaterial.js";
import { describe, it, expect } from "vitest";
import { MeshStandardMaterial, Texture } from "three";
import { DEEP_BEASTS } from "@bibliothecadao/types";
import { FRONTIER_BEAST_SPECIES } from "./frontier-beast";
import { createRiggedBeastLayerMaterial } from "./beast-layer-material";

const layerMaterialOf = (species: (typeof FRONTIER_BEAST_SPECIES)[number], emissiveMap: Texture | null = null) =>
  createRiggedBeastLayerMaterial(
    new MeshStandardMaterial({ map: new Texture(), normalMap: new Texture(), emissiveMap }),
    3,
    species,
  ) as MeshStandardNodeMaterial;

describe("rigged beast layer material", () => {
  it("repaints every Deep beast in its own colours and leaves every other beast's own paint", () => {
    const deepModels = new Set<string>(Object.values(DEEP_BEASTS).map((row) => row.model));
    const repainted = FRONTIER_BEAST_SPECIES.filter((species) => layerMaterialOf(species).colorNode !== null);
    expect(new Set(repainted)).toEqual(deepModels);
  });

  it("keeps the beast's own paint, normals and glowing parts under its layer's light", () => {
    const emissiveMap = new Texture();
    const material = layerMaterialOf("golem", emissiveMap);
    expect(material.map).not.toBeNull();
    expect(material.normalMap).not.toBeNull();
    const textures: unknown[] = [];
    material.emissiveNode!.traverse((node) => textures.push((node as { value?: unknown }).value));
    expect(textures).toContain(emissiveMap);
  });
});
