import { aspects } from "@bibliothecadao/types";
import {
  DirectionalLight,
  ImageLoader,
  InstancedMesh,
  Matrix4,
  Mesh,
  Object3D,
  PerspectiveCamera,
  Scene,
  Vector3,
} from "three";
import type { NodeMaterial } from "three/webgpu";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { BACKEND_LOOKS } from "@/three/backend-looks";
import type { GraphicsPreferences } from "@/three/graphics-preferences";
import { ClipTroopArmyLayer } from "@/three/characters/clip-troops/clip-troop-army-layer";
import { settleGraphics } from "@/three/render-profile";
import { isProceduralModelPath } from "@/three/structures/procedural-model-resolver";
import { buildTerrainFogMask } from "@/three/terrain/terrain-fog-mask";
import { prepareTerrainPage } from "@/three/terrain/terrain-page-builder";
import { SHIPPED_FLORA_SPECIES } from "@/three/terrain/terrain-prop-catalog";
import {
  createLowFloraFixture,
  createTerrainPropCatalogFixture,
} from "@/three/terrain/verification/terrain-prop-catalog-fixture";
import { gltfLoader } from "@/three/utils/gltf-loader";
import { modelPath } from "@/three/utils/model-url";
import { nonEmpty } from "@/testing/non-empty";
import { inLowFolder } from "@/three/utils/quality-model";

import { growthFile, landFile, packGrowth, packLand } from "./ground-file";
import { CameraFlight, OUTSIDE } from "./camera-flight";
import { setCameraToPose } from "./camera-pose";
import { HOME_ISLES, SPIRE_STOP } from "./home-isles";
import { groundRequest } from "./grounds";
import { homePlace } from "./home";
import { landPlace } from "./land";
import type { LandSet } from "./land-set";
import type { PlaceBuilding } from "./place";
import { seasonStop } from "./season";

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
const MOMENTS_TO_BUILD = 60;
const standingsAt = (height: number) =>
  aspects.map(({ id }) => ({ aspectId: id, height, finished: height >= GOAL, toCome: null }));

const stonesDrawn = (root: Object3D): number[] => {
  const drawn: number[] = [];
  root.traverseVisible((part) => {
    if (part instanceof Mesh && part.name === "tower stones") drawn.push(part.geometry.drawRange.count);
  });
  return drawn;
};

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

const MEADOW: LandSet = {
  ground: "first-stones",
  mood: "gold",
  pieces: [],
  troops: [],
  towers: [],
  spires: [],
  dress: async () => {},
};

const REST = { target: [0, 0, 0], distance: 12, tilt: 78, turn: 0, fov: 49 } as const;

type TestGround = "first-stones" | "home-phone" | "home-desktop";
const groundFiles = new Map<TestGround, Map<string, ArrayBuffer>>();

const packGround = async (ground: TestGround) => {
  const page = prepareTerrainPage({ ...groundRequest(ground), subdivisions: 1 });
  const land = await packLand(page);
  return new Map([
    [modelPath(landFile(ground)), land],
    [modelPath(inLowFolder(landFile(ground))), land],
    [modelPath(growthFile(ground)), await packGrowth(page)],
  ]);
};

const serveGround = async (ground: TestGround) => {
  const served = groundFiles.get(ground) ?? (await packGround(ground));
  groundFiles.set(ground, served);
  vi.stubGlobal("fetch", async (url: string) => new Response(served.get(url)));
};

const growFixtures = () => {
  const loadAsync = gltfLoader.loadAsync.bind(gltfLoader);
  vi.spyOn(gltfLoader, "loadAsync").mockImplementation(async (path) => {
    if (isProceduralModelPath(path)) return loadAsync(path);
    if (path === modelPath("terrain-flora/low.glb")) return { scene: createLowFloraFixture() } as unknown as GLTF;
    const [id] = Object.entries(SHIPPED_FLORA_SPECIES).find(([, species]) => species.path === path)!;
    const flora = createTerrainPropCatalogFixture().getObjectByName(id)!;
    flora.name = `${id}-a`;
    return { scene: new Scene().add(flora) } as unknown as GLTF;
  });
};

const drawNowhere = () => {
  const pen = new Proxy({}, { get: () => () => undefined });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(pen as never);
  vi.spyOn(ImageLoader.prototype, "loadAsync").mockResolvedValue(new Image());
};

const buildMeadow = async (chosen: GraphicsPreferences | null, stops?: LandSet["stops"]) => {
  onWebGL2(chosen);
  await serveGround("first-stones");
  growFixtures();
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

const standTheRace = async () => {
  const { stop, standIn } = seasonStop("phone");
  const land = await buildMeadow(null, { season: stop });
  await land.stops!.raise("season", building.breathe);
  land.stops!.standAt("season");
  const race = standIn(land);
  return {
    race,
    raise(height: number, leaderHeight = height) {
      const [leader, ...others] = standingsAt(height);
      race.standTowers([{ ...leader!, height: leaderHeight }, ...others], GOAL);
      race.advance(MOMENTS_TO_BUILD, REST);
    },
    isLeaderLit: () => race.scene.getObjectByName("leader-glow")!.visible,
  };
};

it.each([85, GOAL])("raises the Season towers to %s while the page is open on WebGL2", async (height) => {
  vi.spyOn(ClipTroopArmyLayer.prototype, "prewarmTemplates").mockResolvedValue();
  const [open, fresh] = [await standTheRace(), await standTheRace()];
  open.raise(40);
  const before = stonesDrawn(open.race.scene);
  open.raise(height);
  fresh.raise(height);
  expect(before).toHaveLength(aspects.length);
  nonEmpty(stonesDrawn(open.race.scene)).forEach((drawn, tower) => expect(drawn).toBeGreaterThan(before[tower]!));
  expect(stonesDrawn(open.race.scene)).toEqual(stonesDrawn(fresh.race.scene));
  expect(partsDrawn(open.race.scene)).toEqual(partsDrawn(fresh.race.scene));
  open.race.dispose();
  fresh.race.dispose();
});

it("stands bare feet until the standings are read, and lights a tower only when one Faction leads", async () => {
  vi.spyOn(ClipTroopArmyLayer.prototype, "prewarmTemplates").mockResolvedValue();
  const { race, raise, isLeaderLit } = await standTheRace();
  const unread = stonesDrawn(race.scene);
  const clear = { head: 150, foot: 500, left: 10, right: 380 };
  const seenFrom = () => {
    race.feet(building.screen(), clear);
    return race.stand(building.screen());
  };
  const seenUnread = seenFrom();
  const lit = [isLeaderLit()];
  raise(0);
  expect(stonesDrawn(race.scene)).toEqual(unread);
  lit.push(isLeaderLit());
  raise(40);
  nonEmpty(stonesDrawn(race.scene)).forEach((drawn, tower) => expect(drawn).toBeGreaterThan(unread[tower]!));
  lit.push(isLeaderLit());
  raise(40, 41);
  lit.push(isLeaderLit());
  expect(lit).toEqual([false, false, false, true]);
  expect(seenFrom()).toEqual(seenUnread);
  race.standTowers([], 0);
  expect(stonesDrawn(race.scene)).toHaveLength(1);
  expect(seenFrom()).toEqual(seenUnread);
  race.dispose();
});

it("stands the race again on a Home given back and built anew, and gives its troops back each time", async () => {
  vi.spyOn(ClipTroopArmyLayer.prototype, "prewarmTemplates").mockResolvedValue();
  const givenBack = vi.spyOn(ClipTroopArmyLayer.prototype, "dispose");
  onWebGL2();
  await serveGround("home-phone");
  growFixtures();
  drawNowhere();
  const troopsGivenBack: number[] = [];
  const raced: unknown[] = [];
  for (let visit = 0; visit < 2; visit += 1) {
    const home = await homePlace.build(building);
    await home.stops!.raise("season", building.breathe);
    home.standTowers(standingsAt(40), GOAL);
    expect(home.feet(building.screen(), { head: 150, foot: 500, left: 10, right: 380 })).toHaveLength(aspects.length);
    raced.push([partsDrawn(home.scene), stonesDrawn(home.scene)]);
    givenBack.mockClear();
    home.dispose();
    troopsGivenBack.push(givenBack.mock.calls.length);
  }
  expect(raced[1]).toEqual(raced[0]);
  expect(troopsGivenBack).toEqual([2, 2]);
});

it("stands a land without its stops, then raises one unseen and shows it only there", async () => {
  const statue = new Object3D();
  const turns = vi.fn();
  const land = await buildMeadow(null, {
    room: {
      view: () => ({ rest: REST }),
      dress: async (stage) => {
        stage.add(statue);
        stage.each(turns);
      },
    },
    lookout: { view: () => ({ rest: REST }) },
  });
  expect(land.stops!.toRaise).toEqual(["room"]);
  const isSeen = (object: Object3D): boolean => object.visible && (object.parent === null || isSeen(object.parent));
  expect(statue.parent).toBeNull();
  await land.stops!.raise("room", building.breathe);
  land.advance(0.016, REST);
  expect([isSeen(statue), turns.mock.calls.length]).toEqual([false, 0]);
  let seenWhileDrawn = false;
  land.stops!.drawUnseen("room", () => (seenWhileDrawn = isSeen(statue)));
  expect([seenWhileDrawn, isSeen(statue)]).toEqual([true, false]);
  turns.mockClear();
  land.stops!.standAt("room");
  land.advance(0.016, REST);
  expect([isSeen(statue), turns.mock.calls.length]).toEqual([true, 1]);
  land.dispose();
});

it.each([
  { width: 390, height: 844, phone: true },
  { width: 1440, height: 900, phone: false },
])("keeps the Games portal in view throughout the flight from Home at $width px", async (screen) => {
  vi.spyOn(ClipTroopArmyLayer.prototype, "prewarmTemplates").mockResolvedValue();
  onWebGL2();
  const size = screen.phone ? "phone" : "desktop";
  await serveGround(`home-${size}`);
  growFixtures();
  drawNowhere();
  const home = await homePlace.build({ ...building, screen: () => screen });
  try {
    const camera = new PerspectiveCamera(45, screen.width / screen.height);
    const flight = CameraFlight.from(OUTSIDE, SPIRE_STOP, home.stops!);
    const [x, z] = HOME_ISLES[size].spire;
    const target = new Vector3(x, home.stops!.view(SPIRE_STOP).rest.target[1], z);
    let furthest = 0;
    for (let frame = 0; frame < 150 && !flight.hasLanded; frame++) {
      flight.advance(1 / 60);
      setCameraToPose(camera, flight.pose);
      camera.updateMatrixWorld();
      const projected = target.clone().project(camera);
      furthest = Math.max(furthest, Math.abs(projected.x), Math.abs(projected.y));
    }
    expect(flight.hasLanded).toBe(true);
    expect(furthest).toBeLessThan(1);
  } finally {
    home.dispose();
  }
});
