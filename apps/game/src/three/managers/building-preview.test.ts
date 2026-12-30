import { BUILDINGS_GROUPS } from "@/three/constants";
import { BuildingType, ResourceMiningTypes } from "@bibliothecadao/types";
import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import MeshStandardNodeMaterial from "three/src/materials/nodes/MeshStandardNodeMaterial.js";
import { applyPendingBuildingMaterials, BuildingPreview, disposeClonedBuildingMaterials } from "./building-preview";

vi.mock("@/three/sound/hover-sound", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/three/sound/hover-sound")>()),
  HoverSound: class {
    play() {}
  },
}));

function createTemplate(): {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
  model: THREE.Group;
} {
  const geometry = new THREE.BufferGeometry();
  const material = new THREE.MeshStandardMaterial({ color: "#ffffff" });
  const model = new THREE.Group();
  model.add(new THREE.Mesh(geometry, material));
  return { geometry, material, model };
}

const compileNow = async () => {};

describe("BuildingPreview", () => {
  it.each([
    [BuildingType.ResourceCopper, ResourceMiningTypes.Forge],
    [BuildingType.ResourceWood, ResourceMiningTypes.LumberMill],
    [BuildingType.ResourceCoal, ResourceMiningTypes.Mine],
  ])("stands the model the placed mine has, building %i", (type, model) => {
    const asked: unknown[] = [];
    const preview = new BuildingPreview(
      new THREE.Scene(),
      (group, building) => {
        asked.push([group, building]);
        return null;
      },
      compileNow,
    );
    preview.setPreviewBuilding({ type });
    expect(asked.at(-1)).toEqual([BUILDINGS_GROUPS.RESOURCES_MINING, model]);
    preview.dispose();
  });

  it("does not attach a stale model after the selection changes", async () => {
    const scene = new THREE.Scene();
    const workers = createTemplate();
    const storehouse = createTemplate();
    let resolveWorkers: ((model: THREE.Group) => void) | undefined;
    const workersLoad = new Promise<THREE.Group>((resolve) => {
      resolveWorkers = resolve;
    });
    const preview = new BuildingPreview(
      scene,
      (group, building) => {
        expect(group).toBe(BUILDINGS_GROUPS.BUILDINGS);
        return building === BuildingType.WorkersHut
          ? { cacheKey: "workers.glb", load: () => workersLoad }
          : { cacheKey: "storehouse.glb", load: () => Promise.resolve(storehouse.model) };
      },
      compileNow,
    );

    preview.setPreviewBuilding({ type: BuildingType.WorkersHut });
    preview.setPreviewBuilding({ type: BuildingType.Storehouse });
    await vi.waitFor(() => expect(scene.children).toHaveLength(1));

    resolveWorkers!(workers.model);
    await Promise.resolve();
    await Promise.resolve();

    expect(scene.children).toHaveLength(1);
    expect(((scene.children[0] as THREE.Group).children[0] as THREE.Mesh).geometry).toBe(storehouse.geometry);
    preview.dispose();
  });

  it("stands one ghost on each place of a drag, and takes a ghost away with its place", async () => {
    const scene = new THREE.Scene();
    const template = createTemplate();
    const preview = new BuildingPreview(
      scene,
      () => ({ cacheKey: "farm.glb", load: () => Promise.resolve(template.model) }),
      compileNow,
    );
    const places = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(2, 0, 0), new THREE.Vector3(3, 0, 0)];

    preview.setPreviewBuilding({ type: BuildingType.WorkersHut });
    preview.setBuildingPlaces(places.map((position) => ({ position, turnY: 0 })));
    await vi.waitFor(() => expect(scene.children).toHaveLength(3));
    expect(scene.children.map((ghost) => ghost.position.x)).toEqual([1, 2, 3]);

    preview.setBuildingPlaces(places.slice(0, 2).map((position) => ({ position, turnY: 0 })));
    expect(scene.children.map((ghost) => ghost.position.x)).toEqual([1, 2]);

    preview.clearPreviewBuilding();
    expect(scene.children).toHaveLength(0);
    preview.dispose();
  });
});

it("takes the short turn through south, turns its lane with it, and snaps with reduced motion", async () => {
  const scene = new THREE.Scene();
  const { model } = createTemplate();
  const preview = new BuildingPreview(scene, () => ({ cacheKey: "farm", load: async () => model }), compileNow);
  const position = new THREE.Vector3();
  const turn = (facing: number) => preview.setBuildingPlaces([{ position, turnY: (-facing * Math.PI) / 3 }]);
  preview.setPreviewBuilding({ type: BuildingType.ResourceWheat });
  turn(5);
  await vi.waitFor(() => expect(scene.children).toHaveLength(1));
  const ghost = scene.children[0]!;
  const front = () => new THREE.Vector3(0, 0, -1).applyQuaternion(ghost.quaternion);
  turn(0);
  preview.step(0.1, false);
  expect(front().x).toBeCloseTo(0.5);
  expect(front().z).toBeCloseTo(Math.sqrt(3) / 2);
  preview.step(0.1, false);
  expect(front().z).toBeCloseTo(1);
  turn(1);
  preview.step(0, true);
  expect(front().x).toBeCloseTo(-Math.sqrt(3) / 2);
  const stones = ghost.children[1] as THREE.Mesh;
  const lane = new THREE.Box3().setFromObject(stones);
  expect(lane.getCenter(new THREE.Vector3()).x).toBeCloseTo((-0.75 * Math.sqrt(3)) / 2);
  preview.dispose();
  expect(scene.children).toEqual([]);
});

it("shows the ground through painted buildings during preview and submission, keeping the original opaque", async () => {
  const scene = new THREE.Scene();
  const model = new THREE.Group();
  const masonry = new MeshStandardNodeMaterial();
  model.add(new THREE.Mesh(new THREE.BoxGeometry(), masonry));
  const preview = new BuildingPreview(scene, () => ({ cacheKey: "workshop", load: async () => model }), compileNow);
  preview.setPreviewBuilding({ type: BuildingType.ResourceLabor });
  await vi.waitFor(() => expect(scene.children).toHaveLength(1));
  const ghost = scene.children[0]!.children[0] as THREE.Mesh;
  expect(ghost.material).toMatchObject({ transparent: true, opacity: 0.6 });
  const pending = model.clone();
  applyPendingBuildingMaterials(pending);
  expect((pending.children[0] as THREE.Mesh).material).toMatchObject({ transparent: true, opacity: 0.55 });
  expect(masonry).toMatchObject({ transparent: false, opacity: 1 });
  disposeClonedBuildingMaterials(pending);
  preview.dispose();
});
