// @vitest-environment jsdom
import { realmDrawingRules } from "./realm-drawing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { BUILDINGS_CENTER, BuildingType, RealmLevels } from "@bibliothecadao/types";
import { nativeResearchConstants as research } from "@bibliothecadao/eternum/game-client";
import { researchedFact } from "@/ui/features/frontier/research/research-fixture";
import { realmBuildingKitPath } from "../structures/realm-building-kit";
import type { GameClient } from "@bibliothecadao/eternum";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { disposeGameSyncSession, installActiveGameClient } from "@/sync/active-game-client";

const { TileManager, structureMapPosition } = await import("@bibliothecadao/eternum");
const { frontierDay } = await import("@/ui/features/frontier/deploy/deploy-fixture");
const { default: HexceptionScene } = await import("./hexception");
const { localCameraMaxDistance } = await import("./local-camera-reach");
const { SceneName } = await import("../types");

/** The scene the game shows now: the realm view unless a test has gone to the map. */
const shown = { scene: SceneName.Hexception as string };

const REALM = 7;
const REALM_TILE = { col: 5, row: 5 };

type Fixture = ReturnType<typeof frontierDay>;

/**
 * The realm view as a player holds it: realm 7 selected before the scene exists (as Frontier's one realm is from
 * entry), the scene following the game's facts as its constructor wires it, and each grid build recorded with the
 * castle level it was laid out for instead of drawn.
 */
const realmView = ({ store }: Fixture) => {
  const builds: { level: number; raising: boolean }[] = [];
  const scene = Object.assign(Object.create(HexceptionScene.prototype), {
    game: { store },
    state: { structureEntityId: REALM, setSelectedBuildingHex: () => {} },
    playerStructures: [],
    shownRealmId: REALM,
    shownRealmBuildingsScoped: true,
    activeRealmGeneration: 0,
    buildings: [],
    structureStage: 0,
    raisingCastle: false,
    isEntered: true,
    isInitialized: true,
    destroyed: false,
    lastRealmKey: `${REALM_TILE.col},${REALM_TILE.row}`,
    hexceptionRadius: 4,
    shownMapHexes: new Set(),
    mode: { id: "frontier", ui: { showBuildMenus: true } },
    highlights: [],
    words: { drop: () => {}, hide: () => {} },
    buildingInstances: new Map(),
    wonderAuras: new Map(),
    buildingMixers: new Map(),
    scene: { add: () => {}, remove: () => {} },
    controls: {} as { maxDistance?: number },
    // A phone held upright: the castle's reach decides how far the camera may pull back.
    camera: { aspect: 390 / 844, fov: 45 },
    sceneManager: { getCurrentScene: () => shown.scene },
    inputManager: { activate: () => {} },
    tileManager: TileManager.forStructure(store, {} as never, REALM),
    gridBuilds: {
      start: () => builds.push({ level: scene.structureStage, raising: scene.raisingCastle }),
    },
    // Entering the realm view again: the route names the realm, and the scene's presentation is already prepared.
    proceduralTerrain: { groundLights: { set: vi.fn() }, tintWhatStandsOnIt: () => {} },
    startLocalAssets: () => {},
    selectRouteStructure: () => ({
      structure: store.require("Structure", { game_id: 1, entity_id: REALM }),
      position: REALM_TILE,
    }),
    bootstrapSceneOwnership: () => {},
    moveCameraToURLLocation: () => {},
    standCameraAtPreferredZoom: () => {},
    localPresentation: Promise.resolve(),
    presentation: Promise.resolve(),
    reconcileAllBuildingInstances: () => {},
  });
  const stop = store.subscribe((changes) => scene.answerFactChanges(changes));
  return { scene, builds, stop };
};

/** The contract's level_up, as Herald delivers it: realm 7's row with its level one higher. */
const raiseCastle = ({ store }: Fixture) => {
  const realm = store.require("Structure", { game_id: 1, entity_id: REALM });
  store.applyFacts([
    { model: "Structure", key: "0x7", value: { ...realm, base: { ...realm.base, level: realm.base.level + 1 } } },
  ] as never);
};

let view: ReturnType<typeof realmView> | undefined;
beforeEach(() => window.history.replaceState(null, "", "/g/0x1/1/hex?col=5&row=5"));
afterEach(() => {
  view?.stop();
  shown.scene = SceneName.Hexception;
});

const preparationAhead = () => {
  const fixture = frontierDay();
  useUIStore.setState({ structureEntityId: REALM });
  installActiveGameClient({
    setup: { store: fixture.store },
    views: { buildingTiles: (realmId: number) => TileManager.forStructure(fixture.store, {} as never, realmId) },
    connect: vi.fn(),
    disconnect: vi.fn(),
    dispose: vi.fn(),
  } as unknown as GameClient);
  const modelsFor: unknown[] = [];
  const pagesFor: unknown[] = [];
  const scene = Object.assign(Object.create(HexceptionScene.prototype), {
    game: { store: fixture.store },
    startLocalAssets: () => {},
    loadRealmModels: (realm: unknown) => modelsFor.push(realm),
    prepareGroundAhead: async (realm: unknown) => void pagesFor.push(realm),
  });
  try {
    scene.prepareAhead();
  } finally {
    disposeGameSyncSession();
  }
  const site = structureMapPosition(
    fixture.store,
    fixture.store.require("Structure", { game_id: 1, entity_id: REALM }),
  );
  return { modelsFor, pagesFor, center: { col: site!.x, row: site!.y } };
};

it("prepares the selected realm ahead of its first press: realm 7 at its map site, models and page", () => {
  const { modelsFor, pagesFor, center } = preparationAhead();

  expect(pagesFor).toEqual([expect.objectContaining({ realmId: REALM, center })]);
  expect(modelsFor).toEqual(pagesFor);
});

it("redraws an open realm view for a castle raised to City: its grid laid out at City", () => {
  const fixture = frontierDay();
  view = realmView(fixture);
  raiseCastle(fixture);
  expect(view.builds).toEqual([{ level: 1, raising: true }]);
  // City's second ring fits on the phone: the camera may now pull back that far.
  expect(view.scene.controls.maxDistance).toBe(
    localCameraMaxDistance({ plotRadius: 2, aspect: 390 / 844, fovDegrees: 45 }),
  );
});

it("shows a castle raised while the player was on the map once they come back to the realm view", async () => {
  const fixture = frontierDay();
  view = realmView(fixture);
  view.scene.onSwitchOff();
  raiseCastle(fixture);
  expect(view.builds).toEqual([]);
  await view.scene.setup();
  expect(view.builds).toEqual([{ level: 1, raising: true }]);
});

it("leaves the grid alone when the realm's row changes but its level does not", () => {
  const fixture = frontierDay();
  view = realmView(fixture);
  const realm = fixture.store.require("Structure", { game_id: 1, entity_id: REALM });
  fixture.store.applyFacts([{ model: "Structure", key: "0x7", value: { ...realm, resources_packed: "0x1" } }] as never);
  expect(view.builds).toEqual([]);
});

it("fits the farthest zoom again when the phone turns in the realm view, at Kingdom and at Empire", () => {
  for (const [level, plotRadius] of [
    [2, 3],
    [3, 4],
  ] as const) {
    const fixture = frontierDay();
    const realm = fixture.store.require("Structure", { game_id: 1, entity_id: REALM });
    fixture.store.applyFacts([
      { model: "Structure", key: "0x7", value: { ...realm, base: { ...realm.base, level } } },
    ] as never);
    view = realmView(fixture);
    // Entered with the phone on its side: the board already fits at the view's own limit.
    view.scene.camera.aspect = 844 / 390;
    view.scene.updateCastleLevel();
    expect(view.scene.controls.maxDistance).toBe(
      localCameraMaxDistance({ plotRadius, aspect: 844 / 390, fovDegrees: 45 }),
    );
    // Turned upright, as the renderer's resize reports it: the whole board fits again, with no leaving and no level up.
    view.scene.camera.aspect = 390 / 844;
    view.scene.followScreenShape();
    expect(view.scene.controls.maxDistance).toBe(
      localCameraMaxDistance({ plotRadius, aspect: 390 / 844, fovDegrees: 45 }),
    );
    view.stop();
  }
});

it("leaves the zoom limit alone when the screen turns while the map is shown, whose controls these are then", () => {
  view = realmView(frontierDay());
  view.scene.controls.maxDistance = 65;
  shown.scene = SceneName.WorldMap;
  view.scene.camera.aspect = 844 / 390;
  view.scene.followScreenShape();
  expect(view.scene.controls.maxDistance).toBe(65);
});

it("fits the farthest zoom to a phone turned while the realm was still being entered, once the realm is shown", () => {
  const fixture = frontierDay();
  const realm = fixture.store.require("Structure", { game_id: 1, entity_id: REALM });
  fixture.store.applyFacts([
    { model: "Structure", key: "0x7", value: { ...realm, base: { ...realm.base, level: 2 } } },
  ] as never);
  view = realmView(fixture);
  // Entry has begun from the map with the phone on its side: setup fits the Kingdom to landscape, its presentation pending.
  shown.scene = SceneName.WorldMap;
  view.scene.camera.aspect = 844 / 390;
  view.scene.updateCastleLevel();
  expect(view.scene.controls.maxDistance).toBe(
    localCameraMaxDistance({ plotRadius: 3, aspect: 844 / 390, fovDegrees: 45 }),
  );
  // The phone turns upright before the realm is shown: the renderer's resize reaches a scene the map still owns.
  view.scene.camera.aspect = 390 / 844;
  view.scene.followScreenShape();
  expect(view.scene.controls.maxDistance).toBe(
    localCameraMaxDistance({ plotRadius: 3, aspect: 844 / 390, fovDegrees: 45 }),
  );
  // Entry completes: the scene manager makes the realm current and activates it, and the limit is the upright Kingdom's.
  shown.scene = SceneName.Hexception;
  view.scene.activateInputSurface();
  expect(view.scene.controls.maxDistance).toBe(
    localCameraMaxDistance({ plotRadius: 3, aspect: 390 / 844, fovDegrees: 45 }),
  );
});

it("redraws a visited realm view when its Building rows enter scope with the visit snapshot", () => {
  const fixture = frontierDay();
  const rivalRealmId = 88;
  const ownRealm = fixture.store.require("Structure", { game_id: 1, entity_id: REALM });
  fixture.store.applyFacts([
    {
      model: "Structure",
      key: "0x58",
      value: { ...ownRealm, entity_id: rivalRealmId, owner: "0x222", metadata: { ...ownRealm.metadata, realm_id: 9 } },
    },
  ] as never);
  view = realmView(fixture);
  view.scene.shownRealmId = rivalRealmId;
  view.scene.shownRealmBuildingsScoped = false;
  view.scene.tileManager = TileManager.forStructure(fixture.store, {} as never, rivalRealmId);
  expect(view.scene.tileManager.existingBuildings()).toEqual([]);

  fixture.store.applyFacts([
    {
      model: "Building",
      key: "0x5801",
      value: {
        game_id: 1,
        structure_id: rivalRealmId.toString(),
        inner_col: BUILDINGS_CENTER[0],
        inner_row: BUILDINGS_CENTER[1],
        category: BuildingType.ResourceLabor,
        paused: false,
        labor_paid: "0",
      },
    },
    {
      model: "Building",
      key: "0x5802",
      value: {
        game_id: 1,
        structure_id: rivalRealmId.toString(),
        inner_col: BUILDINGS_CENTER[0] + 1,
        inner_row: BUILDINGS_CENTER[1],
        category: BuildingType.ResourceWheat,
        paused: false,
        labor_paid: "0",
      },
    },
  ] as never);
  expect(view.builds).toHaveLength(0);

  fixture.store.setSnapshot({ gameId: 1, complete: true, actor: "0x111", visit: "0x222", timestamp: 350 });
  expect(view.builds).toHaveLength(1);
  expect(view.scene.tileManager.existingBuildings()).toHaveLength(2);
});

const twoFarms = () => {
  const fixture = frontierDay();
  const { store } = fixture;
  const farm = BuildingType.ResourceWheat;
  const west = BUILDINGS_CENTER[0] - 1;
  const row = BUILDINGS_CENTER[1];
  store.applyFacts(
    [farm, BuildingType.ResourceLabor, farm].map((category, index) => ({
      model: "Building",
      key: "0x71" + index,
      value: {
        game_id: 1,
        structure_id: String(REALM),
        inner_col: west + index,
        inner_row: row,
        category,
        paused: false,
        labor_paid: "0",
      },
    })) as never,
  );
  view = realmView(fixture);
  const { scene } = view;
  scene.buildings = scene.tileManager.existingBuildings();
  return { store, scene, west, row, builds: view.builds };
};

it("watches every fact read to choose building models and ground", () => {
  const { scene, store } = twoFarms();
  const reads = vi.spyOn(store, "get");
  scene.buildings = scene.tileManager.existingBuildings();
  for (const building of scene.buildings) scene.selectBuildingModel(building, scene.tileManager.structureType());
  scene.localBiomeAround(REALM_TILE, REALM_TILE.col, REALM_TILE.row);
  expect([...new Set(reads.mock.calls.map(([model]) => model))].filter((model) => !realmDrawingRules[model])).toEqual(
    [],
  );
  reads.mockRestore();
});

it("changes each Farm once on Fields II while the board stays in place", () => {
  const { scene, store, west, builds } = twoFarms();
  const draws: string[] = [];
  scene.reconcileBuildingInstance = ({ col }: { col: number }, building: { category: number }) => {
    const selection = scene.selectBuildingModel(building, scene.tileManager.structureType());
    draws.push(col + " " + selection.tierPath);
  };
  store.applyFacts([researchedFact(research.FIELDS_RESEARCH, 2, 8)] as never);
  expect(draws).toEqual([]);
  store.applyFacts([researchedFact(research.FIELDS_RESEARCH, 2)] as never);
  expect(draws.sort()).toEqual([west, west + 2].map((col) => col + " " + realmBuildingKitPath("farm", 2)).sort());
  expect(builds).toEqual([]);
});

it("keeps the new tier while away and leaves the last model alone when research goes higher", async () => {
  const { scene, store, west, builds } = twoFarms();
  scene.reconcileBuildingInstance = vi.fn();
  scene.onSwitchOff();
  store.applyFacts([researchedFact(research.FIELDS_RESEARCH, 5)] as never);
  expect(scene.reconcileBuildingInstance).not.toHaveBeenCalled();
  await scene.setup();
  const standing = scene.buildings.find(({ col }: { col: number }) => col === west);
  expect(scene.selectBuildingModel(standing, scene.tileManager.structureType()).tierPath).toBe(
    realmBuildingKitPath("farm", 5),
  );
  store.applyFacts([researchedFact(research.FIELDS_RESEARCH, 6)] as never);
  expect(scene.reconcileBuildingInstance).not.toHaveBeenCalled();
  expect(builds).toEqual([]);
});

it("turns only the changed plot and updates its lane when facing arrives alone", () => {
  const { scene, store, west, row, builds } = twoFarms();
  scene.reconcileBuildingInstance = vi.fn();
  scene.applyRealmGround = vi.fn();
  store.applyFacts([
    {
      model: "BuildingFacing",
      key: "0x11a",
      value: { game_id: 1, structure_id: String(REALM), inner_col: west, inner_row: row, facing: 2 },
    },
  ] as never);
  expect(scene.reconcileBuildingInstance).toHaveBeenCalledTimes(1);
  expect(scene.reconcileBuildingInstance.mock.calls[0][1]).toMatchObject({ col: west, row, facing: 2 });
  expect(scene.applyRealmGround).toHaveBeenCalledOnce();
  expect(builds).toEqual([]);
});

it("celebrates a completed Farm and sweeps the paving only when the new Kingdom grid appears", () => {
  const fixture = frontierDay();
  const { store } = fixture;
  raiseCastle(fixture);
  view = realmView(fixture);
  const { scene } = view;
  scene.updateCastleLevel();
  const realm = store.require("Structure", { game_id: 1, entity_id: REALM });
  const col = BUILDINGS_CENTER[0] + 1;
  const row = BUILDINGS_CENTER[1];
  scene.updateBuildingHighlight = vi.fn();
  const paving: [number, boolean][] = [];
  scene.proceduralTerrain.present = vi.fn();
  scene.proceduralTerrain.writeVillage = (village: { paving: number }, animate: boolean) =>
    paving.push([village.paving, animate]);
  scene.peopleVillage = vi.fn();
  scene.interactiveHexManager = { renderAllHexes: vi.fn() };
  scene.renderPlotLights = vi.fn();
  scene.reconcileBuildingInstance = vi.fn(() => "create");
  scene.playBuildingCompleteBurst = vi.fn();
  store.applyFacts([
    { model: "Structure", key: "0x7", value: { ...realm, base: { ...realm.base, level: realm.base.level + 1 } } },
    {
      model: "Building",
      key: "0x710",
      value: {
        game_id: 1,
        structure_id: String(REALM),
        inner_col: col,
        inner_row: row,
        category: BuildingType.ResourceWheat,
        paused: false,
        labor_paid: "0",
      },
    },
  ] as never);
  expect(scene.playBuildingCompleteBurst.mock.calls).toEqual([[{ col, row }]]);
  expect(view.builds).toEqual([{ level: RealmLevels.Kingdom, raising: true }]);
  scene.planVillage(scene.buildings);
  scene.applyRealmGround();
  scene.presentGrid({});
  scene.presentGrid({});
  expect(paving).toEqual([
    [RealmLevels.City, false],
    [RealmLevels.Kingdom, false],
    [RealmLevels.Kingdom, true],
    [RealmLevels.Kingdom, false],
  ]);
});

it("reconciles two live buildings confirmed in the same block incrementally without a full grid redraw", () => {
  const fixture = frontierDay();
  view = realmView(fixture);
  const targeted: { col: number; row: number }[] = [];
  view.scene.applyTargetedBuildingReconciliation = (reconciliation: { position: { col: number; row: number } }) => {
    targeted.push(reconciliation.position);
  };
  fixture.store.applyFacts([
    {
      model: "Building",
      key: "0x701",
      value: {
        game_id: 1,
        structure_id: String(REALM),
        inner_col: BUILDINGS_CENTER[0] + 1,
        inner_row: BUILDINGS_CENTER[1],
        category: BuildingType.ResourceWheat,
        paused: false,
        labor_paid: "0",
      },
    },
    {
      model: "Building",
      key: "0x702",
      value: {
        game_id: 1,
        structure_id: String(REALM),
        inner_col: BUILDINGS_CENTER[0] - 1,
        inner_row: BUILDINGS_CENTER[1],
        category: BuildingType.ResourceWheat,
        paused: false,
        labor_paid: "0",
      },
    },
  ] as never);
  expect(view.builds).toEqual([]);
  expect(targeted).toEqual([
    { col: BUILDINGS_CENTER[0] + 1, row: BUILDINGS_CENTER[1] },
    { col: BUILDINGS_CENTER[0] - 1, row: BUILDINGS_CENTER[1] },
  ]);
  fixture.store.applyFacts([{ model: "Building", key: "0x701", value: null }]);
  expect(targeted[2]).toEqual({ col: BUILDINGS_CENTER[0] + 1, row: BUILDINGS_CENTER[1] });
  view.stop();
  fixture.store.applyFacts([{ model: "Building", key: "0x702", value: null }]);
  expect(targeted).toHaveLength(3);
});

it("starts a realm visit when opening an unowned realm on a hex route and leaves it when returning to an owned realm", () => {
  const fixture = frontierDay();
  const rivalRealmId = 89;
  const ownRealm = fixture.store.require("Structure", { game_id: 1, entity_id: REALM });
  const rivalStructure = {
    ...ownRealm,
    entity_id: rivalRealmId,
    owner: "0x333",
    metadata: { ...ownRealm.metadata, realm_id: 10 },
  };
  fixture.store.applyFacts([{ model: "Structure", key: "0x59", value: rivalStructure }] as never);
  const visit = vi.fn();
  useAccountStore.setState({ account: { address: "0x111" } as never });
  installActiveGameClient({
    setup: { store: fixture.store },
    connect: vi.fn(),
    disconnect: vi.fn(),
    dispose: vi.fn(),
    visit,
  } as unknown as GameClient);
  let targetRealmId = rivalRealmId;
  const scene = Object.assign(Object.create(HexceptionScene.prototype), {
    game: { store: fixture.store },
    readRouteStructure: () => fixture.store.require("Structure", { game_id: 1, entity_id: targetRealmId }),
  });
  scene.selectRouteStructure(REALM_TILE);
  expect(visit).toHaveBeenLastCalledWith("0x333");

  targetRealmId = REALM;
  scene.selectRouteStructure(REALM_TILE);
  expect(visit).toHaveBeenLastCalledWith(null);
  disposeGameSyncSession();
});
