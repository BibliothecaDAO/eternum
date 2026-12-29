import { Mesh, PlaneGeometry } from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { positionWorld, vec3 } from "three/tsl";
import { groundAtPoint } from "../terrain/terrain-ground-node";
import { describe, expect, it } from "vitest";
import { TerrainBiomeMap } from "../terrain/terrain-biome-map";
import { clearActiveTerrainBiomeMap, setActiveTerrainBiomeMap } from "./structure-ground";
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

  it("reads the map that is active now, whichever stood when it was built", () => {
    const rocks = riftMeshes().find((mesh) => mesh.name === "essence-rift:rocks")!;
    const [first, second] = [new TerrainBiomeMap(), new TerrainBiomeMap()];
    try {
      setActiveTerrainBiomeMap(first.texture);
      setActiveTerrainBiomeMap(second.texture);
      expect(compileWebGLShaders(rocks).textures).toContain(second.texture);
      clearActiveTerrainBiomeMap(second.texture);
      expect(compileWebGLShaders(rocks).textures).toContain(first.texture);
    } finally {
      clearActiveTerrainBiomeMap(second.texture);
      clearActiveTerrainBiomeMap(first.texture);
      second.dispose();
      first.dispose();
    }
  });
});

it("samples the supplied terrain even while another map tints structures", () => {
  const surface = new TerrainBiomeMap();
  const other = new TerrainBiomeMap();
  const material = new MeshBasicNodeMaterial();
  const plane = new PlaneGeometry();
  setActiveTerrainBiomeMap(other.texture);
  try {
    const { biome, kind, border } = groundAtPoint(surface.texture, positionWorld.xz);
    material.colorNode = vec3(biome, kind, border);
    const { textures } = compileWebGLShaders(new Mesh(plane, material));
    expect(textures).toContain(surface.texture);
    expect(textures).not.toContain(other.texture);
  } finally {
    clearActiveTerrainBiomeMap(other.texture);
    plane.dispose();
    material.dispose();
    surface.dispose();
    other.dispose();
  }
});
