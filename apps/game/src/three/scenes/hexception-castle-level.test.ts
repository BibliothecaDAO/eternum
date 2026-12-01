// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { BUILDINGS_CENTER, BuildingType } from "@bibliothecadao/types";
import type { GameClient } from "@bibliothecadao/eternum";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { disposeGameSyncSession, installActiveGameClient } from "@/sync/active-game-client";
import { Group, Mesh, Scene, type Object3D } from "three";

const { TileManager, WorldUpdateListener, structureMapPosition } = await import("@bibliothecadao/eternum");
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
  const builds: { level: number; ringToLight: number | null }[] = [];
  const scene = Object.assign(Object.create(HexceptionScene.prototype), {
    game: { store },
    state: { structureEntityId: REALM, setSelectedBuildingHex: () => {} },
    shownRealmId: REALM,
    shownRealmBuildingsScoped: true,
    activeRealmGeneration: 0,
    buildings: [],
    structureStage: 0,
    newRingRadius: null,
    isEntered: true,
    isInitialized: true,
    destroyed: false,
    lastRealmKey: `${REALM_TILE.col},${REALM_TILE.row}`,
    hexceptionRadius: 4,
    shownMapHexes: new Set(),
    labels: [],
    buildingInstances: new Map(),
    wonderAuras: new Map(),
    buildingMixers: new Map(),
    scene: { add: () => {}, remove: () => {} },
    hoverLabelManager: { clear: () => {} },
    controls: {} as { maxDistance?: number },
    // A phone held upright: the castle's reach decides how far the camera may pull back.
    camera: { aspect: 390 / 844, fov: 45 },
    sceneManager: { getCurrentScene: () => shown.scene },
    inputManager: { activate: () => {} },
    tileManager: TileManager.forStructure(store, {} as never, REALM),
    gridBuilds: {
      start: () => builds.push({ level: scene.structureStage, ringToLight: scene.newRingRadius }),
    },
    // Entering the realm view again: the route names the realm, and the scene's presentation is already prepared.
    startLocalAssets: () => {},
    selectRouteStructure: () => ({
      structure: store.require("Structure", { game_id: 1, entity_id: REALM }),
      position: REALM_TILE,
    }),
    bootstrapSceneOwnership: () => {},
    moveCameraToURLLocation: () => {},
    standCameraAtPreferredZoom: () => {},
    getThunderBoltManager: () => ({ setConfig: () => {} }),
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

const idlePreparation = (compilesBlockFrames: boolean) => {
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
  const idleJobs: Array<() => unknown> = [];
  const requested: string[] = [];
  let propsLoaded = 0;
  const scene = Object.assign(Object.create(HexceptionScene.prototype), {
    game: { store: fixture.store },
    compilePipelines: Object.assign(async () => {}, { blocksFrames: () => compilesBlockFrames }),
    startLocalAssets: () => void (propsLoaded += 1),
    loadRealmModels: (realm: unknown) => modelsFor.push(realm),
    realmModelPaths: () => ["castle", "farm"],
    models: { request: (path: string) => void requested.push(path) },
    preparePageAhead: (realm: unknown) => pagesFor.push(realm),
  });
  try {
    scene.prepareWhileIdle({ run: (job: () => unknown) => idleJobs.push(job), markInput: () => {}, dispose: () => {} });
  } finally {
    disposeGameSyncSession();
  }
  const site = structureMapPosition(
    fixture.store,
    fixture.store.require("Structure", { game_id: 1, entity_id: REALM }),
  );
  return {
    modelsFor,
    pagesFor,
    idleJobs,
    requested,
    propsLoaded: () => propsLoaded,
    center: { col: site!.x, row: site!.y },
  };
};

it("prepares the selected realm while the map is idle: realm 7 at its map site, models and terrain page ahead", () => {
  const { modelsFor, pagesFor, idleJobs, center } = idlePreparation(false);
  expect(idleJobs).toEqual([]);

  expect(pagesFor).toEqual([expect.objectContaining({ realmId: REALM, center })]);
  expect(modelsFor).toEqual(pagesFor);
});

it("prepares the page at once and leaves each model and the props to its own idle frame where a compile blocks frames", () => {
  const { modelsFor, pagesFor, idleJobs, requested, propsLoaded, center } = idlePreparation(true);

  expect(pagesFor).toEqual([expect.objectContaining({ realmId: REALM, center })]);
  expect(modelsFor).toEqual([]);
  expect(idleJobs).toHaveLength(3);
  expect(requested).toEqual([]);

  idleJobs.forEach((job) => job());
  expect(requested).toEqual(["castle", "farm"]);
  expect(propsLoaded()).toBe(1);
});

it("redraws an open realm view for a castle raised to City: its grid laid out at City, the new second ring lit", () => {
  const fixture = frontierDay();
  view = realmView(fixture);
  raiseCastle(fixture);
  expect(view.builds).toEqual([{ level: 1, ringToLight: 2 }]);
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
  expect(view.builds).toEqual([{ level: 1, ringToLight: 2 }]);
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
    expect(view.scene.controls.maxDistance).toBe(20);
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
  expect(view.scene.controls.maxDistance).toBe(20);
  // The phone turns upright before the realm is shown: the renderer's resize reaches a scene the map still owns.
  view.scene.camera.aspect = 390 / 844;
  view.scene.followScreenShape();
  expect(view.scene.controls.maxDistance).toBe(20);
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

it("reconciles two live buildings confirmed in the same block incrementally without a full grid redraw", () => {
  const fixture = frontierDay();
  view = realmView(fixture);
  const targeted: { col: number; row: number }[] = [];
  view.scene.applyTargetedBuildingReconciliation = (reconciliation: { position: { col: number; row: number } }) => {
    targeted.push(reconciliation.position);
  };
  const listener = new WorldUpdateListener({ store: fixture.store } as never);
  const stopBuildings = listener.Buildings.onBuildingUpdate(REALM, (update) =>
    view!.scene.handleBuildingUpdate(update, 0),
  );
  try {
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
  } finally {
    stopBuildings();
  }
  expect(view.builds).toEqual([]);
  expect(targeted).toEqual([
    { col: BUILDINGS_CENTER[0] + 1, row: BUILDINGS_CENTER[1] },
    { col: BUILDINGS_CENTER[0] - 1, row: BUILDINGS_CENTER[1] },
  ]);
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

it("compiles a model one drawn part per idle frame before the realm is shown, and the rest at once when it is entered", async () => {
  const compiled: string[] = [];
  const idleFrames: Array<() => void> = [];
  const scene = Object.assign(Object.create(HexceptionScene.prototype), {
    isEntered: false,
    idleCompiles: { whenIdle: () => new Promise<void>((resolve) => idleFrames.push(resolve)) },
    compilePipelines: async (object: Object3D) => void compiled.push(object.name),
  });
  const castle = new Group();
  castle.name = "castle";
  for (const name of ["wall", "tower", "gate"]) castle.add(Object.assign(new Mesh(), { name }));
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

  const compiling = scene.compileRealmObject(castle, new Scene());
  await settle();
  expect(compiled).toEqual([]);

  idleFrames.shift()!();
  await settle();
  expect(compiled).toEqual(["wall"]);

  scene.isEntered = true;
  idleFrames.shift()!();
  await compiling;
  expect(compiled).toEqual(["wall", "castle"]);
});
