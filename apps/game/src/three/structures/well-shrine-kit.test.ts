import { MAP_SITES } from "@/config/map-sites";
import { Box3, Mesh, type Material } from "three";
import MeshStandardNodeMaterial from "three/src/materials/nodes/MeshStandardNodeMaterial.js";
import { describe, expect, it } from "vitest";
import InstancedModel from "../managers/instanced-model";
import { isProcgenMasonryMaterial } from "./procgen-masonry-material";
import {
  SHRINE_SITE_MODEL_PATH,
  WELL_SHRINE_PATHS,
  WELL_SITE_MODEL_PATH,
  createShrineKit,
  createWellKit,
  resolveProceduralWellShrineKit,
} from "./well-shrine-kit";

const HEX_APOTHEM = Math.sqrt(3) / 2;

function expectInsideGroundedHex(scene: ReturnType<typeof createWellKit>["scene"], maxHeight: number) {
  const box = new Box3().setFromObject(scene);
  expect(box.min.y).toBeGreaterThanOrEqual(-0.005);
  expect(box.min.y).toBeLessThanOrEqual(0.005);
  expect(box.max.y).toBeGreaterThan(0.75);
  expect(box.max.y).toBeLessThanOrEqual(maxHeight);
  expect(Math.abs(box.min.x)).toBeLessThan(HEX_APOTHEM);
  expect(Math.abs(box.max.x)).toBeLessThan(HEX_APOTHEM);
  expect(Math.abs(box.min.z)).toBeLessThan(HEX_APOTHEM);
  expect(Math.abs(box.max.z)).toBeLessThan(HEX_APOTHEM);
  scene.traverse((node) => {
    if (node instanceof Mesh) {
      expect(node.scale.toArray()).toEqual([1, 1, 1]);
    }
  });
}

function disposeScene(scene: ReturnType<typeof createWellKit>["scene"]) {
  scene.traverse((node) => {
    if (node instanceof Mesh) {
      node.geometry.dispose();
      (node.material as Material).dispose();
    }
  });
}

describe("procedural Well & Shrine map site kits", () => {
  it("resolves every MAP_SITES kind through WELL_SHRINE_PATHS and rejects unknown paths", () => {
    for (const site of MAP_SITES) {
      const path = WELL_SHRINE_PATHS[site.kind];
      const kit = resolveProceduralWellShrineKit(path);
      expect(kit, site.kind).not.toBeNull();
      disposeScene(kit!.scene);
    }
    expect(resolveProceduralWellShrineKit("procedural:well-shrine:unknown")).toBeNull();
    expect(resolveProceduralWellShrineKit("/models/outposts/well.glb")).toBeNull();
  });

  it("builds a grounded, floorless 3-mesh Well kit with shared procgen masonry, TSL caustic water, and glowing lantern", () => {
    const kit = createWellKit();
    expect(kit.animations).toEqual([]);
    expectInsideGroundedHex(kit.scene, 1.15);

    const meshes = kit.scene.children.filter((child): child is Mesh => child instanceof Mesh);
    expect(meshes.map((mesh) => mesh.name)).toEqual(["well:masonry", "well:water", "well:lantern"]);

    const [masonry, water, lantern] = meshes;
    expect(isProcgenMasonryMaterial(masonry!.material as Material)).toBe(true);
    const masonryPos = masonry!.geometry.getAttribute("position");
    let canopyAboveBasin = 0;
    for (let i = 0; i < masonryPos.count; i++) {
      if (masonryPos.getY(i) > 0.56 && Math.hypot(masonryPos.getX(i), masonryPos.getZ(i)) < 0.22) {
        canopyAboveBasin++;
      }
    }
    expect(canopyAboveBasin).toBe(0);
    const waterMaterial = water!.material as Material & {
      isNodeMaterial?: boolean;
      normalNode?: unknown;
      colorNode?: unknown;
      emissiveNode?: unknown;
      map?: unknown;
      customProgramCacheKey?: () => string;
    };
    expect(waterMaterial.isNodeMaterial).toBe(true);
    expect(waterMaterial.map ?? null).toBeNull();
    expect(waterMaterial.normalNode).toBeTruthy();
    expect(waterMaterial.colorNode).toBeTruthy();
    expect(waterMaterial.emissiveNode).toBeTruthy();
    expect(waterMaterial.customProgramCacheKey?.()).toBe("eternum-procgen-well-water-v2");

    const lanternMaterial = lantern!.material as Material & {
      isNodeMaterial?: boolean;
      emissiveNode?: unknown;
      map?: unknown;
    };
    expect(lanternMaterial.isNodeMaterial).toBe(true);
    expect(lanternMaterial.map ?? null).toBeNull();
    expect(lanternMaterial.emissiveNode).toBeTruthy();
    for (const mesh of meshes) {
      const cloned = (mesh.material as Material).clone();
      cloned.dispose();
    }

    const instanced = new InstancedModel(kit, 8, false, "Well");
    expect(instanced.instancedMeshes).toHaveLength(3);
    expect(instanced.instancedMeshes[0]!.material).toBe(masonry!.material);
    expect(instanced.instancedMeshes[1]!.material).toBe(water!.material);
    expect(instanced.instancedMeshes[2]!.material).toBe(lantern!.material);
    instanced.dispose();
  });

  it("builds a grounded, floorless 3-mesh Shrine kit with shared masonry, counter-rotating TSL rune rings, and celestial beam", () => {
    const kit = createShrineKit();
    expect(kit.animations).toEqual([]);
    expectInsideGroundedHex(kit.scene, 1.35);

    const meshes = kit.scene.children.filter((child): child is Mesh => child instanceof Mesh);
    expect(meshes.map((mesh) => mesh.name)).toEqual(["shrine:masonry", "shrine:aura", "shrine:beam"]);

    const [masonry, aura, beam] = meshes;
    expect(isProcgenMasonryMaterial(masonry!.material as Material)).toBe(true);
    const auraMaterial = aura!.material as Material & {
      isNodeMaterial?: boolean;
      setupPosition?: unknown;
      colorNode?: unknown;
      emissiveNode?: unknown;
      map?: unknown;
      customProgramCacheKey?: () => string;
    };
    expect(auraMaterial.isNodeMaterial).toBe(true);
    expect(auraMaterial.map ?? null).toBeNull();
    expect(auraMaterial.setupPosition).not.toBe(MeshStandardNodeMaterial.prototype.setupPosition);
    expect(auraMaterial.colorNode).toBeTruthy();
    expect(auraMaterial.emissiveNode).toBeTruthy();
    expect(auraMaterial.customProgramCacheKey?.()).toBe("eternum-procgen-shrine-aura-v2");
    expect(aura!.geometry.getAttribute("aSpin")).toBeTruthy();
    for (const mesh of meshes) {
      const cloned = (mesh.material as Material).clone();
      cloned.dispose();
    }

    const beamMaterial = beam!.material as Material & {
      isNodeMaterial?: boolean;
      transparent?: boolean;
      depthWrite?: boolean;
      opacityNode?: unknown;
      emissiveNode?: unknown;
      map?: unknown;
      customProgramCacheKey?: () => string;
    };
    expect(beamMaterial.isNodeMaterial).toBe(true);
    expect(beamMaterial.transparent).toBe(true);
    expect(beamMaterial.depthWrite).toBe(false);
    expect(beamMaterial.map ?? null).toBeNull();
    expect(beamMaterial.opacityNode).toBeTruthy();
    expect(beamMaterial.emissiveNode).toBeTruthy();
    expect(beamMaterial.customProgramCacheKey?.()).toBe("eternum-procgen-shrine-beam-v1");

    const instanced = new InstancedModel(kit, 8, false, "Shrine");
    expect(instanced.instancedMeshes).toHaveLength(3);
    expect(instanced.instancedMeshes[0]!.material).toBe(masonry!.material);
    expect(instanced.instancedMeshes[1]!.material).toBe(aura!.material);
    expect(instanced.instancedMeshes[2]!.material).toBe(beam!.material);
    instanced.dispose();
  });

  it("shares the exact same masonry program cache key across Well and Shrine", () => {
    const well = resolveProceduralWellShrineKit(WELL_SITE_MODEL_PATH)!;
    const shrine = resolveProceduralWellShrineKit(SHRINE_SITE_MODEL_PATH)!;
    const wellMat = (well.scene.children[0] as Mesh).material as Material & { customProgramCacheKey: () => string };
    const shrineMat = (shrine.scene.children[0] as Mesh).material as Material & { customProgramCacheKey: () => string };
    expect(wellMat.customProgramCacheKey()).toBe(shrineMat.customProgramCacheKey());
    disposeScene(well.scene);
    disposeScene(shrine.scene);
  });
});
