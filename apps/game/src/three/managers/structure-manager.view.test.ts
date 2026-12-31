import { configManager, setBlockTimestampSource } from "@bibliothecadao/eternum";
import { WorldSpatialProjection } from "@bibliothecadao/eternum/game-sync";
import { FRAGMENT_MINE_KIND, StructureType, TileOccupier } from "@bibliothecadao/types";
import { hash } from "starknet";
import {
  BoxGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  PerspectiveCamera,
  Scene,
  Vector3,
} from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useChainTimeStore } from "@/hooks/store/use-chain-time-store";
import { FELT_CENTER } from "@/ui/config";
import { frontierDay } from "@/ui/features/frontier/deploy/deploy-fixture";

import { CAMP_KIT_PATHS, resolveProceduralCampKit } from "../structures/camp-kit";
import InstancedModel from "./instanced-model";
import type { MapPlateInput, MapPlateScope } from "../map-plates/map-plate-layer";
import type { PipelineCompiler } from "../pipeline-compiler";
import { CameraView } from "../scenes/camera-view";
import { FLAT_TERRAIN_SURFACE } from "../terrain/terrain-surface";
import { getWorldPositionForHex } from "../utils";
import { gltfLoader } from "../utils/gltf-loader";
import { StructureManager } from "./structure-manager";

type Hex = { col: number; row: number };

const GAME = 1;
const HOME_VIEW = "0,0";
const FAR_VIEW = "120,120";

let close: (() => void) | undefined;

beforeEach(() => {
  useChainTimeStore.setState({ nowMs: 350_000 });
  vi.spyOn(gltfLoader, "loadAsync").mockImplementation(async () => {
    const scene = new Group();
    scene.add(new Mesh(new BoxGeometry(), new MeshStandardMaterial()));
    return { scene, scenes: [scene], animations: [] } as never;
  });
});

afterEach(() => {
  close?.();
  close = undefined;
  setBlockTimestampSource(null);
  useChainTimeStore.setState({ nowMs: null });
  vi.restoreAllMocks();
});

const keyOf = (keys: (number | boolean)[]) => hash.computePoseidonHashOnElements(keys.map((key) => BigInt(key)));

const placeOf = ({ x, z }: { x: number; z: number }) => `${x.toFixed(1)},${z.toFixed(1)}`;

function placesOfBuildings(scene: Scene) {
  const places: string[] = [];
  const matrix = new Matrix4();
  scene.updateMatrixWorld(true);
  scene.traverseVisible((object) => {
    if (!(object instanceof InstancedMesh) || !object.castShadow) return;
    for (let index = 0; index < object.count; index++) {
      object.getMatrixAt(index, matrix);
      places.push(placeOf(new Vector3().setFromMatrixPosition(matrix)));
    }
  });
  return places.toSorted();
}

function openMap(compilePipelines?: PipelineCompiler) {
  const { store, row: home } = frontierDay();
  const projection = new WorldSpatialProjection({ store });
  projection.start();
  const scene = new Scene();
  const labels = new Map<number, string>();
  const plates = {
    setLabel: ({ entityId, position }: MapPlateInput) => labels.set(Number(entityId), placeOf(position)),
    setPosition: () => {},
    removeLabel: (id: number) => labels.delete(Number(id)),
    removeMany: (ids: Iterable<number>) => [...ids].forEach((id) => labels.delete(Number(id))),
    retainOnly: () => {},
    clear: () => labels.clear(),
    setHover: () => {},
    clearHover: () => {},
    dispose: () => {},
  } as unknown as MapPlateScope;
  const manager = new StructureManager(
    scene,
    { width: 48, height: 48 },
    projection,
    plates,
    {
      getCurrentCameraView: () => CameraView.Medium,
      getCamera: () => new PerspectiveCamera(),
      getShadowsEnabled: () => true,
      getTerrainSurface: () => FLAT_TERRAIN_SURFACE,
      getGroundLights: () => undefined,
      addCameraViewListener: () => {},
      removeCameraViewListener: () => {},
    } as never,
    { troopsBeforeBlow: () => undefined } as never,
    { store } as never,
    undefined,
    24,
    undefined,
    compilePipelines,
  );
  close = () => {
    manager.destroy();
    projection.dispose();
  };
  return {
    look: (view: string, transitionToken?: number) => manager.updateChunk(view, { transitionToken }),
    found: (id: number, hex: Hex) => {
      const tile = { game_id: GAME, alt: false, col: hex.col + FELT_CENTER(), row: hex.row + FELT_CENTER() };
      store.applyFacts([
        {
          model: "Structure",
          key: `0x${id.toString(16)}`,
          value: {
            ...home,
            entity_id: id,
            owner: 0n,
            base: { ...home.base, category: StructureType.Mine },
            metadata: { ...home.metadata, mine_kind: FRAGMENT_MINE_KIND },
          },
        },
        {
          model: "TileOccupancy",
          key: keyOf([GAME, false, tile.col, tile.row]),
          value: { ...tile, entity_id: id, category: TileOccupier.Mine, is_structure: true },
        },
      ]);
      projection.flush();
    },
    scene,
    labels: () => [...labels],
    buildings: () => placesOfBuildings(scene),
  };
}

const placeAt = (hex: Hex) => placeOf(getWorldPositionForHex(hex));

it("draws the mines where the player looks, each once: far across the map, and home again", async () => {
  const map = openMap();
  const near = { col: 2, row: 3 };
  const far = { col: 122, row: 123 };
  map.found(101, near);
  map.found(102, far);

  await map.look(HOME_VIEW);
  expect(map.labels()).toEqual([[101, placeAt(near)]]);
  expect(map.buildings()).toEqual([placeAt(near)]);

  await map.look(FAR_VIEW);
  expect(map.labels()).toEqual([[102, placeAt(far)]]);
  expect(map.buildings()).toEqual([placeAt(far)]);

  await map.look(HOME_VIEW);
  expect(map.labels()).toEqual([[101, placeAt(near)]]);
  expect(map.buildings()).toEqual([placeAt(near)]);
});

it("draws the latest view when the player moves while a building is still loading", async () => {
  const map = openMap();
  const far = { col: 122, row: 123 };
  map.found(101, { col: 2, row: 3 });
  map.found(102, far);
  const load = vi.mocked(gltfLoader.loadAsync).getMockImplementation()!;
  const started = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  vi.mocked(gltfLoader.loadAsync).mockImplementationOnce(async (...args) => {
    started.resolve();
    await resume.promise;
    return load(...args);
  });
  const first = map.look(HOME_VIEW, 1);
  await started.promise;
  const second = map.look(FAR_VIEW, 2);
  resume.resolve();
  await Promise.all([first, second]);
  expect(map.labels()).toEqual([[102, placeAt(far)]]);
  expect(map.buildings()).toEqual([placeAt(far)]);
});

it.each([
  { when: "while the map stands", leaves: false, told: 1 },
  { when: "after the player left the map", leaves: true, told: 0 },
])("tells of $told failed building when its model fails $when", async ({ leaves, told }) => {
  let refuse: (reason: Error) => void = () => {};
  vi.mocked(gltfLoader.loadAsync).mockImplementation(() => new Promise((_, reject) => (refuse = reject)));
  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  const { look, found } = openMap();
  found(7, { col: 2, row: 2 });
  const looked = look(HOME_VIEW);
  await vi.waitFor(() => expect(gltfLoader.loadAsync).toHaveBeenCalled());
  if (leaves) {
    close?.();
    close = undefined;
  }
  refuse(new Error("the model did not come"));
  await looked;
  expect(errors).toHaveBeenCalledTimes(told);
});

it.each([true, false])(
  "prepares only Frontier effects and never loads an unseen beast (Frontier %s)",
  async (frontier) => {
    vi.spyOn(configManager, "isFrontier").mockReturnValue(frontier);
    const materials: string[] = [];
    const compile = Object.assign(
      async (model: Object3D) => {
        model.traverse((part) => {
          if (part instanceof Mesh) materials.push(part.material.name);
        });
      },
      { blocksFrames: () => true },
    );
    const map = openMap(compile);
    await map.look(HOME_VIEW);
    if (frontier) await vi.waitFor(() => expect(materials).toContain("rigged-lightning"));
    expect(Boolean(map.scene.getObjectByName("rigged-beast-effects"))).toBe(frontier);
    expect(materials.includes("rigged-fire-body")).toBe(frontier);
    expect(materials.includes("rigged-lightning")).toBe(frontier);
    expect(gltfLoader.loadAsync).not.toHaveBeenCalledWith(expect.stringContaining("beast-"));
  },
);

it("casts the supply post’s solid walls but keeps moving flames out of the sun map", () => {
  const camp = resolveProceduralCampKit(CAMP_KIT_PATHS.freed)!;
  const model = new InstancedModel(camp, 1, false, "camp");
  const casters = model.instancedMeshes.map((mesh) => [mesh.geometry.hasAttribute("campMotion"), mesh.castShadow]);
  expect(casters).toEqual([
    [false, true],
    [true, false],
  ]);
  model.dispose();
});
