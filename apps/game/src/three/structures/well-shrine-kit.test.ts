import { MAP_SITES } from "@/config/map-sites";
import { Box3, DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3, type Material, type Object3D } from "three";
import { describe, expect, it } from "vitest";
import InstancedModel from "../managers/instanced-model";
import { resolveWorldmapCameraPitchRadians } from "../scenes/worldmap-camera-view-profile";
import {
  SHRINE_BOWL_HEIGHT,
  SHRINE_SIGIL_HEIGHT,
  SHRINE_STONE_FRONT,
  WELL_SHRINE_PATHS,
  WELL_WATER_LEVEL,
  WELL_WATER_RADIUS,
  createShrineKit,
  createWellKit,
  resolveProceduralWellShrineKit,
} from "./well-shrine-kit";

const HEX_APOTHEM = Math.sqrt(3) / 2;
const MAX_SITE_TRIANGLES = 6_000;
const MAP_ZOOMS = [10, 80];

type NodeLook = Material & {
  isNodeMaterial?: boolean;
  colorNode?: unknown;
  emissiveNode?: unknown;
  normalNode?: unknown;
  opacityNode?: unknown;
  setupPosition?: unknown;
  customProgramCacheKey?: () => string;
};

function meshesOf(scene: Object3D): Mesh[] {
  return scene.children.filter((child): child is Mesh => child instanceof Mesh);
}

function triangleCount(meshes: Mesh[]): number {
  return meshes.reduce((sum, mesh) => {
    const index = mesh.geometry.getIndex();
    return sum + (index ? index.count : mesh.geometry.getAttribute("position").count) / 3;
  }, 0);
}

function expectGroundedInsideHex(scene: Object3D, maxHeight: number) {
  const box = new Box3().setFromObject(scene);
  expect(box.min.y).toBeGreaterThanOrEqual(-0.005);
  expect(box.min.y).toBeLessThanOrEqual(0.005);
  expect(box.max.y).toBeLessThanOrEqual(maxHeight);
  const reach = Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z);
  expect(reach).toBeLessThan(HEX_APOTHEM - 0.05);
}

function solidsOf(meshes: Mesh[]): Mesh[] {
  return meshes
    .filter((mesh) => mesh.name.endsWith(":stone") || mesh.name.endsWith(":trim"))
    .map((mesh) => new Mesh(mesh.geometry, new MeshBasicMaterial({ side: DoubleSide })));
}

function isSeenFromMapCamera(point: Vector3, solids: Mesh[], zoom: number): boolean {
  const pitch = resolveWorldmapCameraPitchRadians(zoom);
  const toCamera = new Vector3(0, Math.sin(pitch), Math.cos(pitch));
  return new Raycaster(point, toCamera).intersectObjects(solids).length === 0;
}

describe("procedural Well & Shrine map site kits", () => {
  it("resolves every MAP_SITES kind through WELL_SHRINE_PATHS and rejects unknown paths", () => {
    for (const site of MAP_SITES) {
      expect(resolveProceduralWellShrineKit(WELL_SHRINE_PATHS[site.kind]), site.kind).not.toBeNull();
    }
    expect(resolveProceduralWellShrineKit("procedural:well-shrine:unknown")).toBeNull();
    expect(resolveProceduralWellShrineKit("/models/outposts/well.glb")).toBeNull();
  });

  it("stands a roofless Well on its tile whose glowing water is the only light", () => {
    const kit = createWellKit();
    expectGroundedInsideHex(kit.scene, 0.85);
    const meshes = meshesOf(kit.scene);
    expect(meshes.map((mesh) => mesh.name)).toEqual(["well:stone", "well:trim", "well:water"]);
    expect(triangleCount(meshes)).toBeLessThanOrEqual(MAX_SITE_TRIANGLES);

    const water = meshes[2]!.material as NodeLook;
    expect(water.isNodeMaterial).toBe(true);
    expect(water.normalNode).toBeTruthy();
    expect(water.emissiveNode).toBeTruthy();
    expect(water.customProgramCacheKey?.()).toBe("eternum-procgen-well-water-v2");
    for (const mesh of meshes.slice(0, 2)) {
      expect((mesh.material as NodeLook).emissiveNode ?? null).toBeNull();
    }
  });

  it("keeps the Well's water in the map camera's sight", () => {
    const solids = solidsOf(meshesOf(createWellKit().scene));
    const samples: Vector3[] = [];
    for (let ring = 1; ring <= 3; ring++) {
      for (let step = 0; step < 12; step++) {
        const angle = ((step + 0.5) / 12) * Math.PI * 2;
        const radius = (ring / 3.4) * WELL_WATER_RADIUS;
        samples.push(new Vector3(Math.cos(angle) * radius, WELL_WATER_LEVEL + 0.002, Math.sin(angle) * radius));
      }
    }
    for (const zoom of MAP_ZOOMS) {
      const seen = samples.filter((point) => isSeenFromMapCamera(point, solids, zoom)).length;
      expect(seen / samples.length, `zoom ${zoom}`).toBeGreaterThanOrEqual(0.85);
    }
  });

  it("stands an oath altar whose sigil and offering bowl glow in the map camera's sight", () => {
    const kit = createShrineKit();
    expectGroundedInsideHex(kit.scene, 1.35);
    const meshes = meshesOf(kit.scene);
    expect(meshes.map((mesh) => mesh.name)).toEqual(["shrine:stone", "shrine:trim", "shrine:glow", "shrine:beam"]);
    expect(triangleCount(meshes)).toBeLessThanOrEqual(MAX_SITE_TRIANGLES);
    expect((meshes[2]!.material as NodeLook).emissiveNode).toBeTruthy();
    const beam = meshes[3]!.material as NodeLook;
    expect(beam.transparent).toBe(true);
    expect(beam.depthWrite).toBe(false);
    expect(beam.opacityNode).toBeTruthy();

    const solids = solidsOf(meshes);
    const sigil = new Vector3(0, SHRINE_SIGIL_HEIGHT, SHRINE_STONE_FRONT + 0.012);
    const bowl = new Vector3(0, SHRINE_BOWL_HEIGHT + 0.002, 0.13);
    for (const zoom of MAP_ZOOMS) {
      expect(isSeenFromMapCamera(sigil, solids, zoom), `sigil at zoom ${zoom}`).toBe(true);
      expect(isSeenFromMapCamera(bowl, solids, zoom), `bowl at zoom ${zoom}`).toBe(true);
    }
  });

  it.each([
    ["Well", createWellKit],
    ["Shrine", createShrineKit],
  ])("instances every mesh of the %s with its own material", (name, build) => {
    const kit = build();
    const meshes = meshesOf(kit.scene);
    const instanced = new InstancedModel(kit, 8, false, name);
    expect(instanced.instancedMeshes.map((mesh) => mesh.material)).toEqual(meshes.map((mesh) => mesh.material));
    instanced.dispose();
  });
});
