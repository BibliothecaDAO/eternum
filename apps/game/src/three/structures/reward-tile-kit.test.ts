import { Box3, BoxGeometry, Material, Matrix4, Mesh, Vector3 } from "three";
import { vec3 } from "three/tsl";
import { describe, expect, it } from "vitest";
import { applyEndgameFrost } from "../effects/endgame/field";
import { FrostedStandardNodeMaterial } from "../effects/game-map-material-library";
import { ChestPresentation } from "../rewards/chest-presentation";
import { RewardTileModel } from "../rewards/reward-tile-model";
import { TerrainBiomeMap } from "../terrain/terrain-biome-map";
import { clearActiveTerrainBiomeMap, setActiveTerrainBiomeMap } from "../terrain/terrain-ground-node";
import { compileWebGLShaders, findFloatArrayIndices } from "../test-utils/compile-webgl-shader";
import { isProcgenMasonryMaterial } from "./procgen-masonry-material";
import { isProceduralModelPath, resolveProceduralModel } from "./procedural-model-resolver";
import { createEssenceRiftKit } from "./rift-kit";
import {
  PROCEDURAL_CHEST_PATH,
  PROCEDURAL_RIFT_PATH,
  REWARD_CHEST_HEIGHT,
  createArcaneChestKit,
  isProceduralRewardTilePath,
  resolveProceduralRewardTileKit,
} from "./reward-tile-kit";

const HEX_APOTHEM = Math.sqrt(3) / 2;

function collectMeshes(root: { traverse: (cb: (obj: unknown) => void) => void }): Mesh[] {
  const meshes: Mesh[] = [];
  root.traverse((obj) => {
    if (obj instanceof Mesh) meshes.push(obj);
  });
  return meshes;
}

function firstMaterial(mesh: Mesh): Material {
  return Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
}

function assertInsideUnitHex(root: { traverse: (cb: (obj: unknown) => void) => void }): void {
  const point = new Vector3();
  for (const mesh of collectMeshes(root)) {
    mesh.updateMatrixWorld(true);
    const pos = mesh.geometry.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      point.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      expect(Math.abs(point.x)).toBeLessThanOrEqual(HEX_APOTHEM + 0.02);
      expect(Math.abs(point.x) + Math.sqrt(3) * Math.abs(point.z)).toBeLessThanOrEqual(2 * HEX_APOTHEM + 0.04);
    }
  }
}

describe("procedural reward tile kits", () => {
  it("resolves both reward tile paths through the unified procedural kit registry with <= 3 draws and zero textures", () => {
    expect(isProceduralRewardTilePath(PROCEDURAL_RIFT_PATH)).toBe(true);
    expect(isProceduralRewardTilePath(PROCEDURAL_CHEST_PATH)).toBe(true);
    expect(isProceduralRewardTilePath("/models/reward-tiles/rift.glb")).toBe(false);
    expect(isProceduralModelPath(PROCEDURAL_RIFT_PATH)).toBe(true);
    expect(isProceduralModelPath(PROCEDURAL_CHEST_PATH)).toBe(true);
    expect(resolveProceduralRewardTileKit("/models/other.glb")).toBeNull();
    expect(resolveProceduralModel("/models/other.glb")).toBeNull();

    const rift = resolveProceduralModel(PROCEDURAL_RIFT_PATH)!;
    const chest = resolveProceduralModel(PROCEDURAL_CHEST_PATH)!;
    const riftMeshes = collectMeshes(rift.scene);
    const chestMeshes = collectMeshes(chest.scene);

    expect(riftMeshes.length).toBe(2);
    expect(chestMeshes.length).toBe(1);
    expect(riftMeshes.length + chestMeshes.length).toBeLessThanOrEqual(3);

    for (const mesh of [...riftMeshes, ...chestMeshes]) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        for (const value of Object.values(mat)) {
          expect(Boolean(value && typeof value === "object" && "isTexture" in value)).toBe(false);
        }
      }
    }

    expect(riftMeshes.some((mesh) => firstMaterial(mesh) instanceof FrostedStandardNodeMaterial)).toBe(true);
    expect(riftMeshes.map((mesh) => mesh.name).sort()).toEqual(["essence-rift:rocks", "essence-rift:sparks"]);
    expect(chestMeshes.some((mesh) => isProcgenMasonryMaterial(firstMaterial(mesh)))).toBe(true);
  });

  it("keeps the rift's rocks and sparks low on its own tile, the breach being the tile's ground", () => {
    const rift = createEssenceRiftKit();
    rift.scene.updateMatrixWorld(true);
    const riftBox = new Box3().setFromObject(rift.scene);
    expect(riftBox.max.y).toBeLessThan(0.15);
    assertInsideUnitHex(rift.scene);

    const chest = createArcaneChestKit();
    chest.scene.updateMatrixWorld(true);
    const chestBox = new Box3().setFromObject(chest.scene);
    expect(chestBox.min.y).toBeGreaterThanOrEqual(-0.01);
    expect(chestBox.min.y).toBeLessThanOrEqual(0.01);
    expect(chestBox.max.y).toBeGreaterThan(0.75);
    expect(chestBox.max.y).toBeLessThanOrEqual(REWARD_CHEST_HEIGHT + 0.05);
    assertInsideUnitHex(chest.scene);
  });

  it("integrates Essence Rift with RewardTileModel night presentation and Arcane Chest with ChestPresentation", () => {
    const riftModel = new RewardTileModel(createEssenceRiftKit(), 4);
    expect(riftModel.instancedMeshes.length).toBe(2);
    riftModel.setMatrixAt(0, new Matrix4());
    riftModel.setCount(1);
    riftModel.updatePresentation(1);
    const sparks = riftModel.instancedMeshes.find((mesh) => mesh.name === "essence-rift:sparks")!;
    const nightUniform = (sparks.material as { userData?: { nightAmount?: { value: number } } }).userData?.nightAmount;
    expect(nightUniform?.value).toBe(1);
    riftModel.updatePresentation(0);
    expect(nightUniform?.value).toBe(0);
    riftModel.dispose();

    const chest = createArcaneChestKit();
    const body = chest.scene.getObjectByName("ChestBody")!;
    const bodyMesh = collectMeshes(body)[0];
    const originalMaterial = firstMaterial(bodyMesh);
    const presentation = new ChestPresentation(chest.scene);
    const cameraPos = new Vector3(-1.8, 1.55, 2.1);
    presentation.faceCamera(cameraPos);

    expect(firstMaterial(bodyMesh)).toBe(originalMaterial);
    expect(body.scale.x).toBeCloseTo(0.7, 5);
    expect(body.parent).not.toBe(chest.scene);
    expect(body.parent!.rotation.y).toBeCloseTo(Math.atan2(cameraPos.x, cameraPos.z), 5);
    presentation.dispose();
  });

  it("dusts the rift's rocks with the active biome and compiles both rift parts for the WebGL fallback", () => {
    const biomeMap = new TerrainBiomeMap();
    setActiveTerrainBiomeMap(biomeMap.texture);
    try {
      const meshes = collectMeshes(createEssenceRiftKit().scene);
      const rocks = meshes.find((mesh) => mesh.name === "essence-rift:rocks")!;
      const sparks = meshes.find((mesh) => mesh.name === "essence-rift:sparks")!;
      const rockCompile = compileWebGLShaders(rocks);
      const sparkCompile = compileWebGLShaders(sparks);
      expect(rockCompile.textures).toContain(biomeMap.texture);
      expect(findFloatArrayIndices(rockCompile.fragmentShader)).toEqual([]);
      expect(findFloatArrayIndices(sparkCompile.fragmentShader)).toEqual([]);
      expect(countFrostMix(sparkCompile.fragmentShader)).toBe(0);
    } finally {
      clearActiveTerrainBiomeMap(biomeMap.texture);
      biomeMap.dispose();
    }
  });

  it("prevents FrostedStandardNodeMaterial from applying endgame frost twice to an already-frosted colorNode", () => {
    const geometry = new BoxGeometry(1, 1, 1);
    const plain = new FrostedStandardNodeMaterial();
    plain.colorNode = vec3(0.53, 0.27, 0.8);
    const plainGlsl = compileWebGLShaders(new Mesh(geometry, plain)).fragmentShader;

    const prefrosted = new FrostedStandardNodeMaterial();
    prefrosted.colorNode = applyEndgameFrost(vec3(0.53, 0.27, 0.8));
    const prefrostedGlsl = compileWebGLShaders(new Mesh(geometry, prefrosted)).fragmentShader;

    expect(countFrostMix(plainGlsl)).toBeGreaterThan(0);
    expect(countFrostMix(prefrostedGlsl)).toBe(countFrostMix(plainGlsl));

    plain.dispose();
    prefrosted.dispose();
    geometry.dispose();
  });
});

function countFrostMix(glsl: string): number {
  return (glsl.match(/0\.4232\d*,\s*0\.6938\d*,\s*0\.8468\d*/g) ?? []).length;
}
