import { Box3, Matrix4, Mesh, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { RewardTileModel } from "../rewards/reward-tile-model";
import { TerrainBiomeMap } from "../terrain/terrain-biome-map";
import { clearActiveTerrainBiomeMap, setActiveTerrainBiomeMap } from "../terrain/terrain-ground-node";
import { compileWebGLShaders, findFloatArrayIndices } from "../test-utils/compile-webgl-shader";
import { RIFT_DEPTH } from "../terrain/terrain-rift";
import { createEssenceRiftKit } from "./rift-kit";
import { PROCEDURAL_RIFT_TILE_PATH, resolveProceduralRewardTileKit } from "./reward-tile-kit";

const HEX_APOTHEM = Math.sqrt(3) / 2;

function riftMeshes(): Mesh[] {
  const meshes: Mesh[] = [];
  createEssenceRiftKit().scene.traverse((part) => {
    if (part instanceof Mesh) meshes.push(part);
  });
  return meshes;
}

describe("the rift kit standing on its carved tile", () => {
  it("keeps its rocks and sparks low and inside its own tile, the breach being the tile's ground", () => {
    const rift = createEssenceRiftKit();
    rift.scene.updateMatrixWorld(true);
    expect(new Box3().setFromObject(rift.scene).max.y).toBeLessThan(0.15);
    const point = new Vector3();
    rift.scene.traverse((part) => {
      if (!(part instanceof Mesh)) return;
      const positions = part.geometry.getAttribute("position");
      for (let index = 0; index < positions.count; index++) {
        point.fromBufferAttribute(positions, index).applyMatrix4(part.matrixWorld);
        expect(Math.abs(point.x)).toBeLessThanOrEqual(HEX_APOTHEM);
        expect(Math.abs(point.x) * 0.5 + Math.abs(point.z) * HEX_APOTHEM).toBeLessThanOrEqual(HEX_APOTHEM);
      }
    });
  });

  it("brightens its sparks at night through the reward tile model", () => {
    const model = new RewardTileModel(createEssenceRiftKit(), 4);
    model.setMatrixAt(0, new Matrix4());
    model.setCount(1);
    const sparks = model.instancedMeshes.find((mesh) => mesh.name === "essence-rift:sparks")!;
    const material = Array.isArray(sparks.material) ? sparks.material[0] : sparks.material;
    const night = material.userData.nightAmount as { value: number };
    model.updatePresentation(1);
    expect(night.value).toBe(1);
    model.updatePresentation(0);
    expect(night.value).toBe(0);
    model.dispose();
  });

  it("dusts its rocks with the active biome and compiles both parts for the WebGL fallback", () => {
    const biomeMap = new TerrainBiomeMap();
    setActiveTerrainBiomeMap(biomeMap.texture);
    try {
      const meshes = riftMeshes();
      const rocks = compileWebGLShaders(meshes.find((mesh) => mesh.name === "essence-rift:rocks")!);
      const sparks = compileWebGLShaders(meshes.find((mesh) => mesh.name === "essence-rift:sparks")!);
      expect(rocks.textures).toContain(biomeMap.texture);
      expect(findFloatArrayIndices(rocks.fragmentShader)).toEqual([]);
      expect(findFloatArrayIndices(sparks.fragmentShader)).toEqual([]);
    } finally {
      clearActiveTerrainBiomeMap(biomeMap.texture);
      biomeMap.dispose();
    }
  });

  it("brings its own carved ground where no terrain carves it: the realm board and the construction card", () => {
    const meshes: Mesh[] = [];
    resolveProceduralRewardTileKit(PROCEDURAL_RIFT_TILE_PATH)!.scene.traverse((part) => {
      if (part instanceof Mesh) meshes.push(part);
    });
    expect(meshes.map((mesh) => mesh.name).sort()).toEqual([
      "essence-rift:rocks",
      "essence-rift:sparks",
      "essence-rift:tile",
    ]);
    const tile = meshes.find((mesh) => mesh.name === "essence-rift:tile")!;
    const positions = tile.geometry.getAttribute("position");
    let deepest = Infinity;
    for (let index = 0; index < positions.count; index++) {
      if (Math.hypot(positions.getX(index), positions.getZ(index)) < 0.3)
        deepest = Math.min(deepest, positions.getY(index));
    }
    expect(deepest).toBeCloseTo(-RIFT_DEPTH, 2);
  });
});
