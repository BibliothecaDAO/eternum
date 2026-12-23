import { Mesh } from "three";
import { describe, expect, it } from "vitest";
import { TerrainBiomeMap } from "../terrain/terrain-biome-map";
import { clearActiveTerrainBiomeMap, setActiveTerrainBiomeMap } from "../terrain/terrain-ground-node";
import { compileWebGLShaders, findFloatArrayIndices } from "../test-utils/compile-webgl-shader";
import { createEssenceRiftKit } from "./rift-kit";

function riftMeshes(): Mesh[] {
  const meshes: Mesh[] = [];
  createEssenceRiftKit().scene.traverse((part) => {
    if (part instanceof Mesh) meshes.push(part);
  });
  return meshes;
}

describe("the rift kit standing on its carved tile", () => {
  it("dusts its rocks with the active biome and compiles both parts for the WebGL fallback", () => {
    const biomeMap = new TerrainBiomeMap();
    setActiveTerrainBiomeMap(biomeMap.texture);
    try {
      const meshes = riftMeshes();
      const rocks = compileWebGLShaders(meshes.find((mesh) => mesh.name === "essence-rift:rocks")!);
      const sparks = compileWebGLShaders(meshes.find((mesh) => mesh.name === "essence-rift:sparks")!);
      expect(rocks.textures).toContain(biomeMap.texture);
      expect(findFloatArrayIndices(rocks.fragmentShader)).toEqual([]);
      expect(sparks.fragmentShader).toContain("void main");
    } finally {
      clearActiveTerrainBiomeMap(biomeMap.texture);
      biomeMap.dispose();
    }
  });
});
