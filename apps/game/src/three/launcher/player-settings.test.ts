import { aspects } from "@bibliothecadao/types";
import { DirectionalLight, InstancedMesh, Matrix4, Mesh, Object3D, Scene } from "three";
import type { NodeMaterial } from "three/webgpu";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { BACKEND_LOOKS } from "@/three/backend-looks";
import type { GraphicsPreferences } from "@/three/graphics-preferences";
import { settleGraphics } from "@/three/render-profile";
import { buildTerrainFogMask } from "@/three/terrain/terrain-fog-mask";
import { prepareTerrainPage } from "@/three/terrain/terrain-page-builder";
import { SHIPPED_FLORA_SPECIES } from "@/three/terrain/terrain-prop-catalog";
import {
  createLowFloraFixture,
  createTerrainPropCatalogFixture,
} from "@/three/terrain/verification/terrain-prop-catalog-fixture";
import { gltfLoader } from "@/three/utils/gltf-loader";
import { modelPath } from "@/three/utils/model-url";
import { inLowFolder } from "@/three/utils/quality-model";

import { growthFile, landFile, packGrowth, packLand } from "./ground-file";
import { groundRequest } from "./grounds";
import { landPlace } from "./land";
import type { LandSet } from "./land-set";
import type { PlaceBuilding } from "./place";
import { seasonPlace } from "./season";

vi.setConfig({ testTimeout: 30_000 });

class PageBuilderOnThisThread extends EventTarget {
  postMessage(asked: { id: number; kind: string; request: never; instances: never }) {
    const { id, kind, request, instances } = asked;
    const data =
      kind === "fog-mask"
        ? { id, kind, fogMask: buildTerrainFogMask(instances) }
        : { id, kind, page: prepareTerrainPage(request) };
    queueMicrotask(() => this.dispatchEvent(new MessageEvent("message", { data })));
  }
  terminate() {}
}

const building: PlaceBuilding = {
  compile: async () => {},
  screen: () => ({ width: 390, height: 844, phone: true }),
  emblemUrl: "",
  breathe: async () => {},
  isWanted: () => true,
  built: () => {},
};

const onWebGL2 = (chosen: GraphicsPreferences | null = null) => {
  vi.spyOn(Storage.prototype, "getItem").mockReturnValue(chosen && JSON.stringify(chosen));
  settleGraphics({ look: BACKEND_LOOKS["webgl2-fallback"], compilesShadersSynchronously: false, isPhone: true });
};

beforeEach(() => vi.stubGlobal("Worker", PageBuilderOnThisThread));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const GOAL = 100;
const standingsAt = (height: number) =>
  aspects.map(({ id }) => ({ aspectId: id, height, finished: height >= GOAL, toCome: null }));

const partsDrawn = (root: Object3D): string[] => {
  const drawn: string[] = [];
  const matrix = new Matrix4();
  root.traverse((part) => {
    if (!(part instanceof InstancedMesh)) return;
    for (let index = 0; index < part.count; index += 1) {
      part.getMatrixAt(index, matrix);
      if (matrix.determinant() !== 0) drawn.push(`${part.name} ${index}`);
    }
  });
  return drawn.sort();
};

it.each([85, GOAL])("raises the Season towers to %s while the page is open on WebGL2", async (height) => {
  onWebGL2();
  const [open, fresh] = [await seasonPlace.build(building), await seasonPlace.build(building)];
  open.standTowers(standingsAt(40), GOAL);
  const before = partsDrawn(open.scene);
  open.standTowers(standingsAt(height), GOAL);
  fresh.standTowers(standingsAt(height), GOAL);
  expect(partsDrawn(open.scene).length).toBeGreaterThan(before.length);
  expect(partsDrawn(open.scene)).toEqual(partsDrawn(fresh.scene));
  open.dispose();
  fresh.dispose();
});

const MEADOW: LandSet = {
  ground: "hall",
  mood: "gold",
  pieces: [],
  troops: [],
  towers: [],
  spires: [],
  dress: async () => {},
};

const REST = { target: [0, 0, 0], distance: 12, tilt: 78, turn: 0, fov: 49 } as const;

const serveMeadow = async () => {
  const page = prepareTerrainPage(groundRequest("hall"));
  const land = await packLand(page);
  const served = new Map([
    [modelPath(landFile("hall")), land],
    [modelPath(inLowFolder(landFile("hall"))), land],
    [modelPath(growthFile("hall")), await packGrowth(page)],
  ]);
  vi.stubGlobal("fetch", async (url: string) => new Response(served.get(url)));
};

const buildMeadow = async (chosen: GraphicsPreferences | null, stops?: LandSet["stops"]) => {
  onWebGL2(chosen);
  await serveMeadow();
  vi.spyOn(gltfLoader, "loadAsync").mockImplementation(async (path) => {
    if (path === modelPath("terrain-flora/low.glb")) return { scene: createLowFloraFixture() } as unknown as GLTF;
    const [id] = Object.entries(SHIPPED_FLORA_SPECIES).find(([, species]) => species.path === path)!;
    const flora = createTerrainPropCatalogFixture().getObjectByName(id)!;
    flora.name = `${id}-a`;
    return { scene: new Scene().add(flora) } as unknown as GLTF;
  });
  return landPlace({ ...MEADOW, stops }, () => REST).build(building);
};

const sunOver = async (chosen: GraphicsPreferences | null) => {
  const land = await buildMeadow(chosen);
  const sun = land.scene.children.find((child) => child instanceof DirectionalLight)!;
  land.dispose();
  return { casts: sun.castShadow, map: sun.shadow.mapSize.x };
};

it("casts no shadow in a land place with Shadows off", async () => {
  expect((await sunOver({ quality: "balanced", shadows: false })).casts).toBe(false);
  expect((await sunOver({ quality: "balanced", shadows: true })).casts).toBe(true);
});

it("draws a land place's shadows smaller at Low than on a first visit", async () => {
  const [low, usual] = [await sunOver({ quality: "low", shadows: true }), await sunOver(null)];
  expect(low.casts).toBe(true);
  expect(low.map).toBeLessThan(usual.map);
});

it("builds nothing for the effects a land place does not show, nor a clearing of the fog it never holds", async () => {
  const compiled = vi.spyOn(building, "compile");
  const land = await buildMeadow(null);
  const drawn = new Set<Mesh>();
  for (const [object] of compiled.mock.calls) object.traverse((part) => void (part instanceof Mesh && drawn.add(part)));
  const names = [...drawn].map(({ name }) => name);
  const clearedWithFog = [...drawn].flatMap(({ material }) => material).filter((one) => (one as NodeMaterial).maskNode);
  land.dispose();

  expect(names).toContain("procedural-terrain-land");
  expect(names).not.toContain("terrain-water-interaction-pool");
  expect(names).not.toContain("terrain-dust-interaction-pool");
  expect(names).not.toContain("terrain-exploration-fog-field");
  expect(clearedWithFog).toEqual([]);
});

it("stands a land without its stops, then raises one unseen and shows it only there", async () => {
  const [statue, veil] = [new Object3D(), new Object3D()];
  const turns = vi.fn();
  const land = await buildMeadow(null, {
    room: {
      view: () => ({ rest: REST }),
      hidesTheRest: true,
      dress: async (stage) => {
        stage.add(statue);
        stage.overAll(veil);
        stage.each(turns);
      },
    },
    lookout: { view: () => ({ rest: REST }) },
  });
  expect(land.stops!.toRaise).toEqual(["room"]);
  const isSeen = (object: Object3D): boolean => object.visible && (object.parent === null || isSeen(object.parent));
  expect(statue.parent).toBeNull();
  await land.stops!.raise("room", building.breathe, () => {});
  land.advance(0.016, REST);
  expect([isSeen(statue), isSeen(veil), turns.mock.calls.length]).toEqual([false, true, 0]);
  let seenWhileDrawn = false;
  land.stops!.drawUnseen("room", () => (seenWhileDrawn = isSeen(statue)));
  expect([seenWhileDrawn, isSeen(statue)]).toEqual([true, false]);
  turns.mockClear();
  land.stops!.standAt("room");
  land.advance(0.016, REST);
  expect([isSeen(statue), turns.mock.calls.length]).toEqual([true, 1]);
  land.dispose();
});
