// @vitest-environment jsdom
import { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { configManager } from "@bibliothecadao/eternum";
import { BUILDINGS_CENTER, BuildingType, RealmLevels, StructureType } from "@bibliothecadao/types";
import { Box3, Group, Mesh, MeshStandardMaterial, BoxGeometry } from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { GAME_FAMILIES } from "../../../../../config/source/common/native-preset-modes";
import { baseRealmKitPath } from "@/three/structures/base-realm-kit";
import { realmBuildingKitPath } from "@/three/structures/realm-building-kit";
import { realmCastleKitPath, realmWallKitPath } from "@/three/structures/realm-view-kit";
import { setWorldOrigin } from "@/three/world-origin";

// A model as the loader hands it over: one mesh, standing for a building's file.
const loaded = vi.hoisted(() => ({ scene: null as unknown }));
vi.mock("@/three/utils/gltf-loader", () => ({
  gltfLoader: { loadAsync: async () => ({ scene: loaded.scene, animations: [] }) },
}));

const route = vi.hoisted(() => ({ tiles: null as unknown }));
vi.mock("@/play/navigation/play-route-target", () => ({
  resolvePlayRouteTarget: () => ({ hexRealmPosition: { col: 3, row: 4 }, routeWorldPosition: { col: 3, row: 4 } }),
}));
vi.mock("@/sync/active-game-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/sync/active-game-client")>()),
  requireActiveGameClient: () => ({ views: { buildingTiles: () => route.tiles } }),
}));

const { getGameModeConfig } = await import("@/config/game-modes");
const { default: HexceptionScene } = await import("./hexception");

beforeEach(() => {
  vi.spyOn(configManager, "getActiveGameId").mockReturnValue(1);
});
afterEach(() => vi.restoreAllMocks());

/**
 * A Frontier realm's board as the grid build lays it out, the scene recording each model file it asks for instead of
 * fetching it: what a player's first press of Realm downloads before the realm is shown.
 */
const realmBoard = (buildings: Array<{ col: number; row: number; category: BuildingType; tier?: number }>) => {
  const requested: string[] = [];
  const store = new NativeFactStore();
  const scene = Object.assign(Object.create(HexceptionScene.prototype), {
    game: { store },
    mode: getGameModeConfig(GAME_FAMILIES.frontier),
    state: { structureEntityId: 7 },
    structureStage: 0,
    tileManager: { showsWonder: () => false },
    buildings,
    models: {
      request: (path: string) => {
        requested.push(path);
        return Promise.resolve();
      },
    },
  });
  return { scene, requested, store };
};

it("loads the models a realm's keep and buildings draw, each once and at its tier, and no other", async () => {
  const board = realmBoard([
    { col: BUILDINGS_CENTER[0], row: BUILDINGS_CENTER[1], category: BuildingType.ResourceLabor },
    { col: BUILDINGS_CENTER[0] + 1, row: BUILDINGS_CENTER[1], category: BuildingType.ResourceWheat },
    { col: BUILDINGS_CENTER[0] - 1, row: BUILDINGS_CENTER[1], category: BuildingType.ResourceWheat },
    { col: BUILDINGS_CENTER[0], row: BUILDINGS_CENTER[1] + 1, category: BuildingType.ResourceWheat, tier: 3 },
    { col: BUILDINGS_CENTER[0], row: BUILDINGS_CENTER[1] - 1, category: BuildingType.ResourceKnightT1 },
  ]);

  await board.scene.loadLaidOutModels(StructureType.Realm);

  expect(board.requested.toSorted()).toEqual(
    [
      realmCastleKitPath(baseRealmKitPath(RealmLevels.Settlement)),
      realmWallKitPath(baseRealmKitPath(RealmLevels.Settlement), 1),
      realmBuildingKitPath("barracks", 1),
      realmBuildingKitPath("farm", 1),
      realmBuildingKitPath("farm", 3),
    ].toSorted(),
  );
});

it("compiles a loaded model's pipelines against the realm scene before it hands the model to the board", async () => {
  const mesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  loaded.scene = new Group().add(mesh);
  let finishCompile!: () => void;
  const compilation = new Promise<void>((resolve) => {
    finishCompile = resolve;
  });
  const compilePipelines = vi.fn(() => compilation);
  const scene = Object.assign(Object.create(HexceptionScene.prototype), {
    destroyed: false,
    scene: { name: "realm scene" },
    settlementPresentations: new Map(),
    compilePipelines,
  });

  let handedToBoard = false;
  const loading = scene
    .loadBuildingModel("/models/frontier/buildings/storeroom.glb")
    .then((building: { model: Group }) => {
      handedToBoard = true;
      return building;
    });
  await vi.waitFor(() => expect(compilePipelines).toHaveBeenCalledTimes(1));
  expect(handedToBoard).toBe(false);
  finishCompile();
  const building = await loading;

  expect(compilePipelines).toHaveBeenCalledWith(building.model, scene.scene);
  expect(building.model.getObjectById(mesh.id)).toBe(mesh);
  expect(new Box3().setFromObject(building.model, true).min.y).toBeCloseTo(0, 6);
});

it("asks for the route realm's models while the camera flies to it, the same ones its board then lays out", () => {
  const buildings = [
    { col: BUILDINGS_CENTER[0], row: BUILDINGS_CENTER[1], category: BuildingType.ResourceLabor },
    { col: BUILDINGS_CENTER[0] + 1, row: BUILDINGS_CENTER[1], category: BuildingType.ResourceWheat, tier: 3 },
    { col: BUILDINGS_CENTER[0], row: BUILDINGS_CENTER[1] - 1, category: BuildingType.ResourceKnightT1 },
  ];
  route.tiles = {
    existingBuildings: () => buildings.map((building) => ({ ...building })),
    structureType: () => StructureType.Realm,
    getRealmLevel: () => 0,
    showsWonder: () => false,
  };
  const board = realmBoard(buildings);
  board.scene.readRouteRealm = () => ({ tiles: route.tiles, realmId: 7, center: { col: 3, row: 4 }, stage: 0 });
  board.scene.preparePageAhead = () => undefined;

  board.scene.prepareWhileFlying();

  expect(board.requested.toSorted()).toEqual(
    [
      realmCastleKitPath(baseRealmKitPath(RealmLevels.Settlement)),
      realmWallKitPath(baseRealmKitPath(RealmLevels.Settlement), 1),
      realmBuildingKitPath("barracks", 1),
      realmBuildingKitPath("farm", 3),
    ].toSorted(),
  );
});

const realmAt = (center: { col: number; row: number }, realmId: number, buildingCol: number) => ({
  realmId,
  center,
  tiles: {
    getHexCoords: () => center,
    existingBuildings: () => [
      { facing: 0, col: buildingCol, row: BUILDINGS_CENTER[1], category: BuildingType.ResourceWheat },
    ],
    structureType: () => StructureType.Realm,
    getRealmLevel: () => 0,
  },
  stage: 0,
});

const realmA = realmAt({ col: 3, row: 4 }, 7, BUILDINGS_CENTER[0] + 1);
const realmB = realmAt({ col: 10, row: 4 }, 8, BUILDINGS_CENTER[0] - 1);

const sceneShowing = (realm: typeof realmA) => {
  vi.spyOn(configManager, "getBiomeClimateConfig").mockReturnValue(undefined as never);
  const preparePageAsync = vi.fn((request: { pageKey: string }) => Promise.resolve({ pageKey: request.pageKey }));
  const scene = Object.assign(Object.create(HexceptionScene.prototype), {
    game: { store: new NativeFactStore() },
    hexceptionRadius: 4,
    isInitialized: true,
    gridIsStale: false,
    lastRealmKey: `${realm.center.col},${realm.center.row}`,
    interactiveHexManager: { clearHexes: vi.fn(), addHex: vi.fn(), setBandBare: vi.fn(), applyPlotLook: vi.fn() },
    proceduralTerrain: { preparePageAsync },
  });
  const show = (shown: typeof realmA) =>
    Object.assign(scene, {
      tileManager: shown.tiles,
      shownRealmId: shown.realmId,
      centerColRow: [shown.center.col, shown.center.row],
      structureStage: shown.stage,
    });
  show(realm);
  const setUpGrid = (shown: typeof realmA) => show(shown).prepareShownPage(scene.layOutGridCells(4));
  return { scene, preparePageAsync, setUpGrid };
};

it("builds the ground of the realm the camera flies to, not the one on screen, and its setup takes that page", async () => {
  const { scene, preparePageAsync, setUpGrid } = sceneShowing(realmA);

  scene.preparePageAhead(realmB);
  const flown = preparePageAsync.mock.results[0].value;
  const shown = setUpGrid(realmB);

  expect(shown).toBe(flown);
  expect(preparePageAsync).toHaveBeenCalledTimes(1);
  expect(await shown).toEqual({ pageKey: "hexception:10,4" });
});

it("is ready ahead once its ground's shader is built, its page still building behind", async () => {
  const { scene, preparePageAsync } = sceneShowing(realmA);
  preparePageAsync.mockReturnValue(new Promise(() => {}));
  let built = () => {};
  const prepareGround = vi.fn(() => new Promise<void>((resolve) => (built = resolve)));
  Object.assign(scene.proceduralTerrain, { prepareGround });
  let isReady = false;

  const ready = scene.prepareGroundAhead(realmB).then(() => (isReady = true));
  expect(prepareGround).toHaveBeenCalledWith(expect.objectContaining({ pageKey: "hexception:10,4" }));
  expect(isReady).toBe(false);
  built();
  await ready;

  expect(preparePageAsync).toHaveBeenCalledTimes(1);
});

it("builds setup's own page when it shows another realm than the one flown to, never the page flown for that one", async () => {
  const { scene, preparePageAsync, setUpGrid } = sceneShowing(realmB);
  scene.isInitialized = false;

  scene.preparePageAhead(realmB);
  const flown = preparePageAsync.mock.results[0].value;
  const shown = setUpGrid(realmA);

  expect(shown).not.toBe(flown);
  expect(preparePageAsync).toHaveBeenCalledTimes(2);
  expect(await shown).toEqual({ pageKey: "hexception:3,4" });
});

it("builds a Kingdom realm's page ahead at the Kingdom's own stage, the page its setup then shows", async () => {
  const kingdom = {
    ...realmB,
    stage: RealmLevels.Kingdom,
    tiles: { ...realmB.tiles, getRealmLevel: () => RealmLevels.Kingdom },
  };
  const { scene, preparePageAsync, setUpGrid } = sceneShowing(realmA);

  scene.preparePageAhead(kingdom);
  const flown = preparePageAsync.mock.results[0].value;
  const shown = setUpGrid(kingdom);

  expect(shown).toBe(flown);
  expect(preparePageAsync).toHaveBeenCalledTimes(1);
});

it("keeps the page made ready behind the first screen when the realm is pressed, and its setup shows it", async () => {
  const { scene, preparePageAsync, setUpGrid } = sceneShowing(realmA);

  scene.preparePageAhead(realmB);
  scene.preparePageAhead(realmB);
  const shown = setUpGrid(realmB);

  expect(preparePageAsync).toHaveBeenCalledTimes(1);
  expect(shown).toBe(preparePageAsync.mock.results[0].value);
});

it("builds the page again on the press when the realm changed since it was made ready", () => {
  const { scene, preparePageAsync, setUpGrid } = sceneShowing(realmA);
  const raised = {
    ...realmB,
    stage: RealmLevels.Kingdom,
    tiles: { ...realmB.tiles, getRealmLevel: () => RealmLevels.Kingdom },
  };

  scene.preparePageAhead(realmB);
  scene.preparePageAhead(raised);
  const shown = setUpGrid(raised);

  expect(preparePageAsync).toHaveBeenCalledTimes(2);
  expect(shown).toBe(preparePageAsync.mock.results[1].value);
});

it("builds the page again when the map's origin moved since, and when the one made ready failed", async () => {
  const { scene, preparePageAsync } = sceneShowing(realmA);

  scene.preparePageAhead(realmB);
  setWorldOrigin({ col: 640, row: 640 });
  try {
    scene.preparePageAhead(realmB);
  } finally {
    setWorldOrigin({ col: 0, row: 0 });
  }
  expect(preparePageAsync).toHaveBeenCalledTimes(2);

  preparePageAsync.mockRejectedValueOnce(new Error("the worker stopped"));
  scene.preparePageAhead(realmB);
  await vi.waitFor(() => expect(scene.pageAhead).toBeNull());
  scene.preparePageAhead(realmB);
  expect(preparePageAsync).toHaveBeenCalledTimes(4);
});

it("asks for no page ahead when the realm shown is the one the camera flies to", () => {
  const { scene, preparePageAsync } = sceneShowing(realmA);

  scene.preparePageAhead(realmA);

  expect(preparePageAsync).not.toHaveBeenCalled();
});

it("preloads the new board's paddock and releases its joins when a Farm stands there", async () => {
  const { scene, requested } = realmBoard([]);
  const plot = { col: BUILDINGS_CENTER[0] + 1, row: BUILDINGS_CENTER[1], facing: 0 };
  const pasture = { ...plot, category: BuildingType.Pasture };
  scene.planVillage([pasture]);
  await scene.loadLaidOutModels(StructureType.Realm);
  const pen = scene.selectBuildingModel(pasture, StructureType.Realm);
  expect(requested).toEqual([scene.modelPath(pen)]);
  expect(pen.joins).toBeGreaterThan(0);
  requested.length = 0;
  scene.planVillage([{ ...plot, category: BuildingType.ResourceWheat }]);
  await scene.loadLaidOutModels(StructureType.Realm);
  expect(requested).toEqual([realmBuildingKitPath("farm", 1)]);
});
