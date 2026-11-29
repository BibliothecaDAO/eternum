import { layerName } from "@bibliothecadao/types";
import {
  AdditiveBlending,
  Box3,
  Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Texture,
  Vector3,
} from "three";
import { describe, expect, it, vi } from "vitest";
import { compileWebGLShaders, findFloatArrayIndices } from "../test-utils/compile-webgl-shader";
import { FrostedStandardNodeMaterial } from "../effects/game-map-material-library";
import { isProceduralModelPath, resolveProceduralModel } from "./procedural-model-resolver";
import { createSpireKit, isSpireModelPath, parseSpireModelPath, SPIRE_MODEL_PATH, spireModelPath } from "./spire-kit";
import { SPIRE_LAYER_VARIANTS, spireLayerForDepth, spireLayerLabel } from "./spire-layer";
import { SpireModel } from "./spire-model";

vi.mock("../utils/contact-shadow", () => ({
  getContactShadowResources: () => ({ geometry: new PlaneGeometry(), material: new MeshBasicMaterial() }),
}));

function collectMeshes(root: ReturnType<typeof createSpireKit>["scene"]): Mesh[] {
  const meshes: Mesh[] = [];
  root.traverse((node) => {
    if (node instanceof Mesh) meshes.push(node);
  });
  return meshes;
}

describe("procedural dimensional spire kit", () => {
  it("exposes exactly Surface, Veil, and Hollow variants (no Deep Spire) with zero textures", () => {
    expect(SPIRE_LAYER_VARIANTS).toEqual(["surface", "veil", "hollow"]);
    expect(SPIRE_MODEL_PATH).toBe("procedural:spire");
    expect(parseSpireModelPath("procedural:spire:deep")).toBeNull();
    expect(isSpireModelPath("procedural:spire:deep")).toBe(false);
    expect(spireLayerForDepth(0)).toBe("surface");
    expect(spireLayerForDepth(1)).toBe("veil");
    expect(spireLayerForDepth(2)).toBe("hollow");
    expect(spireLayerForDepth(3)).toBeNull();
    expect(spireLayerForDepth(99)).toBeNull();
    for (const depth of [0, 1, 2]) {
      expect(spireLayerLabel(spireLayerForDepth(depth)!)).toBe(layerName(depth));
    }

    const cacheKeys = new Set<string>();
    for (const layer of SPIRE_LAYER_VARIANTS) {
      const path = spireModelPath(layer);
      expect(isProceduralModelPath(path)).toBe(true);
      expect(resolveProceduralModel(path)).not.toBeNull();

      const kit = createSpireKit(layer);
      const meshes = collectMeshes(kit.scene);
      expect(meshes).toHaveLength(5);

      const outcrop = meshes.find((mesh) => mesh.userData.spirePart === "outcrop");
      const spire = meshes.find((mesh) => mesh.userData.spirePart === "spire");
      const portalCore = meshes.find(
        (mesh) => mesh.userData.spirePart === "portal" && mesh.userData.trueSphereRadius > 0,
      );
      const portalAura = meshes.find((mesh) => mesh.userData.spirePart === "portal" && !mesh.userData.trueSphereRadius);
      expect(outcrop).toBeDefined();
      expect(spire).toBeDefined();
      expect(portalCore).toBeDefined();
      expect(portalAura).toBeDefined();

      expect(outcrop!.name.startsWith("OUTCROP")).toBe(true);
      expect(outcrop!.material).toBeInstanceOf(FrostedStandardNodeMaterial);
      expect(spire!.material).toBeInstanceOf(FrostedStandardNodeMaterial);
      const groundLight = meshes.find((mesh) => mesh.userData.spirePart === "ground-light")!;
      expect((groundLight.material as Material).blending).toBe(AdditiveBlending);
      expect(portalCore!.userData.trueSphereRadius).toBe(0.3);

      for (const mesh of meshes) {
        const material = mesh.material as Material & Record<string, unknown>;
        if (typeof material.customProgramCacheKey === "function") {
          cacheKeys.add(material.customProgramCacheKey());
        }
        for (const value of Object.values(material)) {
          expect(value instanceof Texture).toBe(false);
        }
        expect(mesh.scale.toArray()).toEqual([1, 1, 1]);
      }
    }
    expect(cacheKeys.size).toBe(5);
  });

  it("encodes animated tile motion on the outcrop and orbiting shards + glowing veins on the spire", () => {
    const kit = createSpireKit("surface");
    kit.scene.updateMatrixWorld(true);
    const meshes = collectMeshes(kit.scene);
    const outcrop = meshes.find((mesh) => mesh.userData.spirePart === "outcrop")!;
    const spire = meshes.find((mesh) => mesh.userData.spirePart === "spire")!;
    const portal = meshes.find((mesh) => mesh.userData.trueSphereRadius > 0)!;

    const outcropBounds = new Box3().setFromObject(outcrop);
    expect(outcropBounds.min.y).toBeCloseTo(-0.006, 3);
    expect(outcropBounds.max.y).toBeGreaterThan(0.1);
    expect(outcropBounds.max.y).toBeLessThan(0.18);
    expect(outcropBounds.max.x - outcropBounds.min.x).toBeGreaterThan(1.45);
    expect(outcropBounds.max.x - outcropBounds.min.x).toBeLessThan(Math.sqrt(3));
    expect(outcropBounds.max.z - outcropBounds.min.z).toBeGreaterThan(1.65);
    expect(outcropBounds.max.z - outcropBounds.min.z).toBeLessThanOrEqual(2.0);

    const tileMotion = outcrop.geometry.getAttribute("aTileMotion");
    expect(tileMotion).toBeDefined();
    let anchoredBottom = 0;
    let movingCap = 0;
    let ringThreeVertices = 0;
    for (let i = 0; i < tileMotion.count; i++) {
      if (tileMotion.getW(i) === 0) anchoredBottom++;
      else if (tileMotion.getW(i) === 1) movingCap++;
      if (Math.round(tileMotion.getX(i)) === 3) ringThreeVertices++;
    }
    expect(anchoredBottom).toBeGreaterThan(100);
    expect(movingCap).toBeGreaterThan(200);
    expect(ringThreeVertices).toBeGreaterThan(100);

    const outcropCompiled = compileWebGLShaders(outcrop);
    expect(outcropCompiled.vertexShader.length).toBeGreaterThan(0);
    expect(outcropCompiled.fragmentShader.length).toBeGreaterThan(0);
    expect(findFloatArrayIndices(outcropCompiled.fragmentShader)).toEqual([]);

    const spireBounds = new Box3().setFromObject(spire);
    expect(spireBounds.min.y).toBeGreaterThan(0.53 + 0.3 + 0.08);
    expect(spireBounds.max.y).toBeCloseTo(3.959, 3);

    const portalCenter = new Vector3().setFromMatrixPosition(portal.matrixWorld);
    expect(portalCenter.y).toBeCloseTo(0.53, 4);

    const veinAttr = spire.geometry.getAttribute("aSpireVein");
    const orbitAttr = spire.geometry.getAttribute("aSpireOrbit");
    expect(veinAttr).toBeDefined();
    expect(orbitAttr).toBeDefined();
    let glowingVertices = 0;
    let stoneVertices = 0;
    let orbitingVertices = 0;
    for (let i = 0; i < veinAttr.count; i++) {
      const energy = veinAttr.getX(i) + veinAttr.getY(i) + veinAttr.getZ(i);
      if (energy > 0.1) glowingVertices++;
      else stoneVertices++;
      if (orbitAttr.getX(i) > 0.5) orbitingVertices++;
    }
    expect(glowingVertices).toBeGreaterThan(20);
    expect(stoneVertices).toBeGreaterThan(glowingVertices);
    expect(orbitingVertices).toBeGreaterThan(40);

    const outcropPos = outcrop.geometry.getAttribute("position");
    const outcropNorm = outcrop.geometry.getAttribute("normal");
    let signedVolume = 0;
    const index = outcrop.geometry.getIndex()!;
    const a = new Vector3();
    const b = new Vector3();
    const c = new Vector3();
    const cross = new Vector3();
    for (let i = 0; i < index.count; i += 3) {
      a.fromBufferAttribute(outcropPos, index.getX(i));
      b.fromBufferAttribute(outcropPos, index.getX(i + 1));
      c.fromBufferAttribute(outcropPos, index.getX(i + 2));
      signedVolume += a.dot(cross.crossVectors(b, c)) / 6;
    }
    expect(signedVolume).toBeGreaterThan(0);
    let upwardTopVertices = 0;
    for (let i = 0; i < outcropPos.count; i++) {
      if (outcropPos.getY(i) > 0.04 && outcropNorm.getY(i) > 0.5) upwardTopVertices++;
    }
    expect(upwardTopVertices).toBeGreaterThan(19);
  });

  it("provides distinct silhouette geometry for Veil flanking fins and Hollow crown + runic halo", () => {
    const surface = createSpireKit("surface");
    const veil = createSpireKit("veil");
    const hollow = createSpireKit("hollow");

    const vertexCount = (kit: ReturnType<typeof createSpireKit>) =>
      collectMeshes(kit.scene)
        .find((m) => m.userData.spirePart === "spire")!
        .geometry.getAttribute("position").count;

    expect(vertexCount(veil)).toBeGreaterThan(vertexCount(surface));
    expect(vertexCount(hollow)).toBeGreaterThan(vertexCount(surface));
    expect(collectMeshes(hollow.scene).some((m) => m.name === "PORTAL / runic halo")).toBe(true);
    expect(collectMeshes(veil.scene).some((m) => m.name === "PORTAL / mist ribbon")).toBe(true);

    const outcropHex = (kit: ReturnType<typeof createSpireKit>) => {
      const mat = collectMeshes(kit.scene).find((m) => m.userData.spirePart === "outcrop")!.material as Material & {
        spireSeamA: { getHexString(): string };
      };
      const cloned = mat.clone() as typeof mat;
      expect(cloned.customProgramCacheKey()).toBe(mat.customProgramCacheKey());
      return cloned.spireSeamA.getHexString();
    };
    const basaltSpeed = (kit: ReturnType<typeof createSpireKit>) => {
      const mat = collectMeshes(kit.scene).find((m) => m.userData.spirePart === "spire")!.material as Material & {
        spirePulseSpeed: number;
      };
      const cloned = mat.clone() as typeof mat;
      expect(cloned.customProgramCacheKey()).toBe(mat.customProgramCacheKey());
      return cloned.spirePulseSpeed;
    };
    const portalHex = (kit: ReturnType<typeof createSpireKit>) => {
      const mat = collectMeshes(kit.scene).find((m) => m.userData.trueSphereRadius > 0)!.material as Material & {
        portalCoronaA: { getHexString(): string };
      };
      const cloned = mat.clone() as typeof mat;
      expect(cloned.customProgramCacheKey()).toBe(mat.customProgramCacheKey());
      return cloned.portalCoronaA.getHexString();
    };
    const auraMode = (kit: ReturnType<typeof createSpireKit>) => {
      const mat = collectMeshes(kit.scene).find(
        (m) => m.userData.spirePart === "portal" && !m.userData.trueSphereRadius,
      )!.material as Material & { auraRuneMode: number };
      const cloned = mat.clone() as typeof mat;
      expect(cloned.customProgramCacheKey()).toBe(mat.customProgramCacheKey());
      return cloned.auraRuneMode;
    };

    expect(new Set([outcropHex(surface), outcropHex(veil), outcropHex(hollow)]).size).toBe(3);
    expect(new Set([portalHex(surface), portalHex(veil), portalHex(hollow)]).size).toBe(3);
    expect(basaltSpeed(hollow)).toBeGreaterThan(basaltSpeed(surface));
    expect(auraMode(surface)).toBe(0);
    expect(auraMode(veil)).toBe(0);
    expect(auraMode(hollow)).toBe(1);
    const warmth = (hex: string) => parseInt(hex.slice(0, 2), 16) - parseInt(hex.slice(4, 6), 16);
    expect(warmth(outcropHex(veil))).toBeGreaterThan(0);
    expect(warmth(outcropHex(hollow))).toBeLessThan(0);
  });

  it("provides a seamless eight-second hover loop compatible with SpireModel active and dormant placements", () => {
    const kit = createSpireKit("surface");
    expect(kit.animations).toHaveLength(1);
    const [clip] = kit.animations;
    expect(clip.name).toBe("Spire_Loop");
    expect(clip.duration).toBe(8);
    expect(clip.tracks).toHaveLength(1);
    const values = clip.tracks[0].values;
    expect(Math.abs(values[0] - values[values.length - 1])).toBeLessThan(1e-6);

    const model = new SpireModel(kit, 2);
    expect(model.instancedMeshes).toHaveLength(2);
    expect(model.labelHeight).toBeCloseTo(3.959 + 0.25, 2);

    model.placeSpire(0, new Matrix4().makeTranslation(2, 0, 3), false);
    model.placeSpire(1, new Matrix4().makeTranslation(-2, 0, 3), true);
    model.setCount(2);
    model.updateAnimations(1.25);

    const activeAttr = model.instancedMeshes[0].geometry.getAttribute("aSpireActive");
    expect(activeAttr.getX(0)).toBe(1);
    expect(activeAttr.getX(1)).toBe(0);

    const orbTransform = new Matrix4();
    expect(model.getOrbTransform(0, orbTransform)).toBe(true);
    expect(new Vector3().setFromMatrixPosition(orbTransform).y).toBeCloseTo(0.53, 4);

    const portalGroups = model.group.children.filter((child) => child.name === "Spire dimensional portal");
    expect(portalGroups).toHaveLength(1);

    model.setOrbScale(0, 0.25);
    model.setOrbScale(0, 1);
    const meshes = collectMeshes(kit.scene);
    const geometrySpies = meshes.map((mesh) => vi.spyOn(mesh.geometry, "dispose"));
    const materialSpies = meshes.map((mesh) => vi.spyOn(mesh.material as Material, "dispose"));
    model.dispose();
    model.dispose();
    for (const spy of geometrySpies) expect(spy).toHaveBeenCalledOnce();
    for (const spy of materialSpies) expect(spy).toHaveBeenCalledOnce();
  });
});
