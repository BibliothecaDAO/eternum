import MeshStandardNodeMaterial from "three/src/materials/nodes/MeshStandardNodeMaterial.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BoxGeometry,
  Color,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NoColorSpace,
  PlaneGeometry,
  SRGBColorSpace,
  Texture,
  Vector2,
} from "three";
import type Node from "three/src/nodes/core/Node.js";
import { createPooledInstancedMaterial, releasePooledInstancedMaterial } from "../managers/army-model-materials";
import InstancedModel from "../managers/instanced-model";
import { compileWebGLShaders } from "../test-utils/compile-webgl-shader";
import { MaterialPool } from "../utils/material-pool";
import {
  createTripoModelMaterial,
  isTripoModelMaterial,
  isTripoModelMesh,
  isTripoTroopMaterial,
  repaintTroopMaterial,
} from "./tripo-model-material";
import spec from "./tripo-model-material.json";
import { resolveTripoPbr } from "./tripo-pbr-rules.mjs";

vi.mock("../utils/contact-shadow", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../utils/contact-shadow")>()),
  disposeContactShadowResources: vi.fn(),
  getContactShadowResources: () => ({
    geometry: new PlaneGeometry(1, 1),
    material: new MeshBasicMaterial({ color: 0x000000 }),
  }),
}));

describe("Tripo unified model material setup", () => {
  afterEach(() => {
    MaterialPool.getInstance().dispose();
  });

  it("enforces colour spaces, PBR bounds, doubleSided and bloom-safe emissive rules", () => {
    const baseMap = new Texture();
    baseMap.colorSpace = NoColorSpace;
    const emissiveMap = new Texture();
    emissiveMap.colorSpace = NoColorSpace;
    const normalMap = new Texture();
    normalMap.colorSpace = SRGBColorSpace;
    const aoMap = new Texture();
    aoMap.colorSpace = SRGBColorSpace;
    const roughnessMap = new Texture();
    roughnessMap.colorSpace = SRGBColorSpace;
    const metalnessMap = new Texture();
    metalnessMap.colorSpace = SRGBColorSpace;

    const structuralSource = new MeshStandardMaterial({
      map: baseMap,
      roughness: 0.9,
      metalness: 0,
      emissive: new Color(0x040404),
      emissiveIntensity: 1,
    });
    const structural = createTripoModelMaterial(structuralSource);

    expect(structural).toBeInstanceOf(MeshStandardNodeMaterial);
    expect(isTripoModelMaterial(structural)).toBe(true);
    expect(baseMap.colorSpace).toBe(SRGBColorSpace);
    expect(structural.side).toBe(DoubleSide);
    expect(structural.roughness).toBe(spec.roughness.default);
    expect(structural.metalness).toBe(spec.metalness.default);
    expect(
      resolveTripoPbr(
        {
          roughness: 0.9,
          metalness: 0,
          hasRoughnessMap: false,
          hasMetalnessMap: false,
          hasNormalMap: false,
          normalScaleX: 1,
          normalScaleY: 1,
          hasEmissiveMap: false,
          emissivePeak: 0.01,
          emissiveIntensity: 1,
        },
        spec,
      ),
    ).toMatchObject({
      doubleSided: spec.doubleSided,
      roughness: spec.roughness.default,
      metalness: spec.metalness.default,
      hasEmissiveAccent: false,
      emissiveIntensity: 0,
    });
    expect(structural.emissive.getHex()).toBe(0x000000);
    expect(structural.emissiveIntensity).toBe(0);
    expect(structural.colorNode).not.toBeNull();
    expect(structural.aoNode).not.toBeNull();
    expect(structural.roughnessNode).not.toBeNull();
    expect(structural.metalnessNode).not.toBeNull();
    expect(structural.normalNode).not.toBeNull();
    structural.dispose();

    const authoredSource = new MeshStandardMaterial({
      map: baseMap,
      normalMap,
      normalScale: new Vector2(1.6, 1.6),
      aoMap,
      roughnessMap,
      metalnessMap,
      roughness: 0.1,
      metalness: 0.95,
      emissiveMap,
      emissive: new Color(0xff6622),
      emissiveIntensity: 8,
    });
    const authored = createTripoModelMaterial(authoredSource);

    expect(emissiveMap.colorSpace).toBe(SRGBColorSpace);
    expect(normalMap.colorSpace).toBe(NoColorSpace);
    expect(aoMap.colorSpace).toBe(NoColorSpace);
    expect(roughnessMap.colorSpace).toBe(NoColorSpace);
    expect(metalnessMap.colorSpace).toBe(NoColorSpace);
    expect(authored.roughness).toBe(spec.roughness.min);
    expect(authored.metalness).toBe(spec.metalness.max);
    expect(authored.normalScale.x).toBe(spec.normal.scale);
    expect(authored.normalScale.y).toBe(spec.normal.scale);
    expect(authored.aoMapIntensity).toBe(spec.ambientOcclusion.mapIntensity);
    expect(authored.emissiveIntensity).toBe(spec.emissive.maxIntensity);
    expect(authored.normalNode).toBeNull();
    expect(authored.roughnessNode).toBeNull();
    expect(authored.metalnessNode).toBeNull();
    authored.dispose();
  });

  it("shares shading across maps and keeps each troop's relief under its own paint", () => {
    const troop = (map: Texture) => {
      const source = new MeshStandardMaterial({ map });
      source.userData.ownershipCloth = true;
      return createTripoModelMaterial(source);
    };
    const first = troop(new Texture());
    const second = troop(new Texture());
    expect(first.customProgramCacheKey()).toBe(second.customProgramCacheKey());
    const paint = new Texture();
    const painted = repaintTroopMaterial(first, paint, { dyed: false });
    const mesh = new Mesh(new PlaneGeometry(), painted);
    const { textures } = compileWebGLShaders(mesh);
    expect(painted.map).toBe(paint);
    expect(painted.bumpMap).toBe(first.map);
    expect(textures).toContain(paint);
    expect(textures).toContain(first.map);
    mesh.material = second;
    const next = compileWebGLShaders(mesh);
    expect(next.textures).toContain(second.map);
    expect(next.textures).not.toContain(first.map);
    expect(next.textures).not.toContain(paint);
  });

  it("shades from the base texture as the material colour already holds it, never from a second sample of it", () => {
    const baseMap = new Texture();
    const material = createTripoModelMaterial(new MeshStandardMaterial({ map: baseMap, roughness: 0.9, metalness: 0 }));
    const samplesOfBaseMap = (node: Node | null) => {
      let samples = 0;
      node?.traverse((child) => {
        if ((child as Node & { isTextureNode?: boolean; value?: unknown }).isTextureNode && "value" in child) {
          if (child.value === baseMap) samples += 1;
        }
      });
      return samples;
    };

    expect(material.colorNode).not.toBeNull();
    expect(samplesOfBaseMap(material.colorNode)).toBe(0);
    expect(samplesOfBaseMap(material.roughnessNode)).toBe(0);
    expect(samplesOfBaseMap(material.metalnessNode)).toBe(0);
    material.dispose();
  });

  it("routes shipped Tripo meshes through the unified material in InstancedModel while leaving legacy meshes pooled", () => {
    const tripoMesh = new Mesh(
      new BoxGeometry(0.5, 0.5, 0.5),
      new MeshStandardMaterial({ map: new Texture(), roughness: 0.9, metalness: 0 }),
    );
    tripoMesh.userData.assetKind = "building";
    expect(isTripoModelMesh(tripoMesh)).toBe(true);

    const tripoScene = new Group();
    tripoScene.add(tripoMesh);
    const tripoModel = new InstancedModel({ scene: tripoScene, animations: [] }, 4, false, "Storeroom");
    const resolvedTripo = tripoModel.instancedMeshes[0].material as MeshStandardNodeMaterial;
    expect(resolvedTripo).toBeInstanceOf(MeshStandardNodeMaterial);
    expect(isTripoModelMaterial(resolvedTripo)).toBe(true);
    expect(MaterialPool.getInstance().isManagedMaterial(resolvedTripo)).toBe(false);
    tripoModel.dispose();

    const legacyMesh = new Mesh(new BoxGeometry(0.5, 0.5, 0.5), new MeshStandardMaterial({ roughness: 0.85 }));
    expect(isTripoModelMesh(legacyMesh)).toBe(false);
    const legacyScene = new Group();
    legacyScene.add(legacyMesh);
    const legacyModel = new InstancedModel({ scene: legacyScene, animations: [] }, 4, false, "Legacy");
    const resolvedLegacy = legacyModel.instancedMeshes[0].material as MeshStandardMaterial;
    expect(MaterialPool.getInstance().isManagedMaterial(resolvedLegacy)).toBe(true);
    legacyModel.dispose();
  });

  it("keeps Tripo troop materials lit with selective ownership cloth tinting and disposes them cleanly", () => {
    const source = new MeshStandardMaterial({ map: new Texture(), roughness: 0.9, metalness: 0 });
    source.userData.tripoMaterial = true;
    source.userData.ownershipCloth = true;

    const { material, usesInstanceColor } = createPooledInstancedMaterial(source);
    expect(material).toBeInstanceOf(MeshStandardNodeMaterial);
    expect(isTripoModelMaterial(material as MeshStandardNodeMaterial)).toBe(true);
    expect(isTripoTroopMaterial(material as MeshStandardNodeMaterial)).toBe(true);
    expect(usesInstanceColor).toBe(true);

    const disposeSpy = vi.fn();
    (material as MeshStandardNodeMaterial).addEventListener("dispose", disposeSpy);
    releasePooledInstancedMaterial(material);
    expect(disposeSpy).toHaveBeenCalledTimes(1);
  });
});
