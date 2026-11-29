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
import {
  PROCEDURAL_CHEST_PATH,
  PROCEDURAL_RIFT_PATH,
  REWARD_CHEST_HEIGHT,
  REWARD_RIFT_HEIGHT,
  createArcaneChestKit,
  createEssenceRiftKit,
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
    expect(chestMeshes.some((mesh) => isProcgenMasonryMaterial(firstMaterial(mesh)))).toBe(true);
  });

  it("grounds both kits inside the unit hex and clears overhead plates", () => {
    const rift = createEssenceRiftKit();
    rift.scene.updateMatrixWorld(true);
    const riftBox = new Box3().setFromObject(rift.scene);
    expect(riftBox.min.y).toBeGreaterThanOrEqual(-0.01);
    expect(riftBox.min.y).toBeLessThanOrEqual(0.01);
    expect(riftBox.max.y).toBeGreaterThan(0.32);
    expect(riftBox.max.y).toBeLessThanOrEqual(REWARD_RIFT_HEIGHT + 0.05);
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
    const vortex = riftModel.instancedMeshes.find((mesh) => mesh.name === "essence-rift:vortex")!;
    const nightUniform = (vortex.material as { userData?: { nightAmount?: { value: number } } }).userData?.nightAmount;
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

  it("meshes the Essence Rift cleft rim to the active biome with no center floor slab and compiles WebGL fallback cleanly", () => {
    const biomeMap = new TerrainBiomeMap();
    setActiveTerrainBiomeMap(biomeMap.texture);
    const rift = createEssenceRiftKit();
    try {
      const meshes = collectMeshes(rift.scene);
      const rim = meshes.find((mesh) => mesh.name === "essence-rift:masonry")!;
      const vortex = meshes.find((mesh) => mesh.name === "essence-rift:vortex")!;
      expect(rim).toBeDefined();
      expect(vortex).toBeDefined();

      const rimPos = rim.geometry.getAttribute("position");
      const rimNormal = rim.geometry.getAttribute("normal");
      const rimMeta = rim.geometry.getAttribute("aRiftRim");
      expect(rimMeta).toBeDefined();
      let centerFloorVertices = 0;
      let outerBiomeVertices = 0;
      let outerUpwardVertices = 0;
      let innerWallUnderglow = 0;
      for (let i = 0; i < rimPos.count; i++) {
        const radius = Math.hypot(rimPos.getX(i), rimPos.getZ(i));
        if (radius < 0.14) centerFloorVertices++;
        if (rimPos.getY(i) <= 0.001 && rimMeta.getX(i) >= 0.95) {
          outerBiomeVertices++;
          if (rimNormal.getY(i) > 0.2) outerUpwardVertices++;
        }
        if (rimMeta.getY(i) >= 0.8) innerWallUnderglow++;
      }
      expect(centerFloorVertices).toBe(0);
      expect(outerBiomeVertices).toBeGreaterThanOrEqual(32);
      expect(outerUpwardVertices).toBe(outerBiomeVertices);
      expect(innerWallUnderglow).toBeGreaterThanOrEqual(32);

      const partAttr = vortex.geometry.getAttribute("aRiftPart");
      const vortexPos = vortex.geometry.getAttribute("position");
      expect(partAttr).toBeDefined();
      const partTypes = new Set<number>();
      let minAlong = Number.POSITIVE_INFINITY;
      let maxAlong = Number.NEGATIVE_INFINITY;
      let particleCount = 0;
      const cosA = Math.cos(-0.52);
      const sinA = Math.sin(-0.52);
      for (let i = 0; i < partAttr.count; i++) {
        const kind = Math.round(partAttr.getX(i));
        partTypes.add(kind);
        if (kind === 0) {
          const along = vortexPos.getX(i) * cosA + vortexPos.getZ(i) * sinA;
          minAlong = Math.min(minAlong, along);
          maxAlong = Math.max(maxAlong, along);
        } else if (kind === 2) {
          particleCount++;
        }
      }
      expect(partTypes).toEqual(new Set([0, 1, 2]));
      expect(maxAlong - minAlong).toBeGreaterThan(1.55);
      expect(particleCount).toBeGreaterThan(100);

      const rimMat = firstMaterial(rim) as { vertexColors?: boolean };
      expect(rimMat.vertexColors).toBe(false);
      expect(rim.geometry.getAttribute("color")).toBeUndefined();
      expect(rim.geometry.getAttribute("aRiftFallback")).toBeDefined();

      const secondBiomeMap = new TerrainBiomeMap();
      const firstCompile = compileWebGLShaders(rim);
      expect(firstCompile.textures).toContain(biomeMap.texture);

      setActiveTerrainBiomeMap(secondBiomeMap.texture);
      const secondCompile = compileWebGLShaders(rim);
      expect(secondCompile.textures).toContain(secondBiomeMap.texture);
      expect(secondCompile.textures).not.toContain(biomeMap.texture);

      clearActiveTerrainBiomeMap(secondBiomeMap.texture);
      secondBiomeMap.dispose();
      const restoredCompile = compileWebGLShaders(rim);
      expect(restoredCompile.textures).toContain(biomeMap.texture);
      expect(restoredCompile.textures).not.toContain(secondBiomeMap.texture);

      const rimGlsl = restoredCompile.fragmentShader;
      const vortexGlsl = compileWebGLShaders(vortex).fragmentShader;
      expect(rimGlsl).toMatch(/\bbuffer\d+\s*\[/);
      expect(rimGlsl).not.toMatch(/\bcolor\b/);
      expect(findFloatArrayIndices(rimGlsl)).toEqual([]);
      expect(vortexGlsl.length).toBeGreaterThan(0);
      expect(countFrostMix(vortexGlsl)).toBe(0);
      expect(findFloatArrayIndices(vortexGlsl)).toEqual([]);

      clearActiveTerrainBiomeMap(biomeMap.texture);
      const fallbackCompile = compileWebGLShaders(rim);
      expect(fallbackCompile.textures).not.toContain(biomeMap.texture);
      expect(fallbackCompile.textures.some((tex) => tex.name === "terrain-biome-map-fallback")).toBe(true);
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
