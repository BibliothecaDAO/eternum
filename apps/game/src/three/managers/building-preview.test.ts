import { BUILDINGS_GROUPS } from "@/three/constants";
import { BuildingType, ResourceMiningTypes } from "@bibliothecadao/types";
import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { BUILDING_TURN_LIMIT, buildingTurnY, prepareBuildingModel } from "../scenes/hexception-models";
import { BuildingPreview } from "./building-preview";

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
  it("loads lazily, dedupes by source, and only owns cloned materials", async () => {
    const scene = new THREE.Scene();
    const template = createTemplate();
    const load = vi.fn().mockResolvedValue(template.model);
    const preview = new BuildingPreview(scene, () => ({ cacheKey: "building/shared.glb", load }), compileNow);
    const sourceGeometryDispose = vi.spyOn(template.geometry, "dispose");

    expect(load).not.toHaveBeenCalled();

    preview.setPreviewBuilding({ type: BuildingType.WorkersHut });
    await vi.waitFor(() => expect(scene.children).toHaveLength(1));

    const firstModel = scene.children[0] as THREE.Group;
    const firstMesh = firstModel.children[0] as THREE.Mesh;
    const clonedMaterial = firstMesh.material as THREE.MeshStandardMaterial;
    const clonedMaterialDispose = vi.spyOn(clonedMaterial, "dispose");

    expect(load).toHaveBeenCalledTimes(1);
    expect(firstMesh.geometry).toBe(template.geometry);
    expect(clonedMaterial).not.toBe(template.material);

    preview.clearPreviewBuilding();
    preview.setPreviewBuilding({ type: BuildingType.WorkersHut });
    await vi.waitFor(() => expect(scene.children).toHaveLength(1));
    expect(load).toHaveBeenCalledTimes(1);

    preview.dispose();

    expect(clonedMaterialDispose).toHaveBeenCalledTimes(1);
    expect(sourceGeometryDispose).not.toHaveBeenCalled();
  });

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

  it("releases a late material clone when teardown wins the load race", async () => {
    const scene = new THREE.Scene();
    const template = createTemplate();
    let finishLoad: ((model: THREE.Group) => void) | undefined;
    const load = new Promise<THREE.Group>((resolve) => {
      finishLoad = resolve;
    });
    const preview = new BuildingPreview(scene, () => ({ cacheKey: "late.glb", load: () => load }), compileNow);
    const cloneSpy = vi.spyOn(template.material, "clone");
    const disposeSpy = vi.spyOn(THREE.MeshStandardMaterial.prototype, "dispose");

    preview.setPreviewBuilding({ type: BuildingType.WorkersHut });
    preview.dispose();
    finishLoad!(template.model);
    await vi.waitFor(() => expect(cloneSpy).toHaveBeenCalledTimes(1));

    expect(scene.children).toHaveLength(0);
    expect(disposeSpy).toHaveBeenCalledTimes(1);
  });

  it("prepares a ghost's pipelines before it joins the scene", async () => {
    const scene = new THREE.Scene();
    const template = createTemplate();
    let compiled: (() => void) | undefined;
    const compile = vi.fn(() => new Promise<void>((resolve) => (compiled = resolve)));
    const preview = new BuildingPreview(
      scene,
      () => ({ cacheKey: "farm.glb", load: () => Promise.resolve(template.model) }),
      compile,
    );

    preview.setPreviewBuilding({ type: BuildingType.WorkersHut });
    await vi.waitFor(() => expect(compile).toHaveBeenCalledOnce());
    expect(compile).toHaveBeenCalledWith(expect.any(THREE.Group), scene);
    expect(scene.children).toHaveLength(0);

    compiled!();
    await vi.waitFor(() => expect(scene.children).toHaveLength(1));
    preview.dispose();
  });

  it.each([
    ["after its model loaded", false],
    ["while its model still loads", true],
  ])("stands the ghost on its plot turned as the placed building will be, %s", async (_case, early) => {
    const scene = new THREE.Scene();
    const source = new THREE.Group();
    source.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()));
    const template = prepareBuildingModel(source);
    const preview = new BuildingPreview(
      scene,
      () => ({ cacheKey: "farm", load: () => Promise.resolve(template) }),
      compileNow,
    );
    const plot = { col: 7, row: 3 };
    const ground = new THREE.Vector3(1, 0.2, -2);

    preview.setPreviewBuilding({ type: BuildingType.WorkersHut });
    if (early) preview.setBuildingPlaces([{ position: ground, turnY: buildingTurnY(plot) }]);
    await vi.waitFor(() => expect(scene.children).toHaveLength(1));
    if (!early) preview.setBuildingPlaces([{ position: ground, turnY: buildingTurnY(plot) }]);

    const ghost = scene.children[0] as THREE.Group;
    const placed = template.clone();
    placed.applyMatrix4(
      new THREE.Matrix4().compose(
        ground,
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), buildingTurnY(plot)),
        new THREE.Vector3(1, 1, 1),
      ),
    );
    expect(ghost.position.toArray()).toEqual(ground.toArray());
    expect(ghost.quaternion.angleTo(placed.quaternion)).toBeLessThan(1e-6);
    expect(ghost.quaternion.angleTo(template.quaternion)).toBeLessThanOrEqual(BUILDING_TURN_LIMIT + 1e-9);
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

  it("turns each plot's building at most 30 degrees from facing the camera, not every plot alike", () => {
    const turns = Array.from({ length: 64 }, (_, index) =>
      buildingTurnY({ col: index % 8, row: Math.floor(index / 8) }),
    );
    for (const turn of turns) expect(Math.abs(turn)).toBeLessThanOrEqual(Math.PI / 6);
    expect(new Set(turns.map((turn) => Math.round(turn * 100))).size).toBeGreaterThan(8);
    expect(buildingTurnY({ col: 5, row: 2 })).toBe(buildingTurnY({ col: 5, row: 2 }));
  });
});
