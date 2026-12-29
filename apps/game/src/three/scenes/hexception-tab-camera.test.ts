// @vitest-environment jsdom
import { BUILDINGS_CENTER, RealmLevels, StructureType } from "@bibliothecadao/types";
import gsap from "gsap";
import { Mesh, PerspectiveCamera, PlaneGeometry, Vector3 } from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { useUIStore } = await import("@/hooks/store/use-ui-store");
const { useAccountStore } = await import("@/hooks/store/use-account-store");
const faces = await import("../utils/labels/hex-hover-label");
const { configManager, TileManager, setBlockTimestampSource } = await import("@bibliothecadao/eternum");

const { createCameraTransitionState } = await import("./hexagon-scene-camera-transition");
const { createRendererRouteRuntime } = await import("../renderer-route-runtime");
const { SceneFlight } = await import("../managers/scene-flight");
const { TransitionManager } = await import("../managers/transition-manager");
const { SceneManager } = await import("../scene-manager");
const { useWorldAppearanceStore } = await import("@/hooks/store/use-world-appearance-store");
const { HexagonScene } = await import("./hexagon-scene");
const { SceneName } = await import("../types");
const { default: HexceptionScene } = await import("./hexception");

const { GroundLights } = await import("../terrain/ground-lights");
const { LOCAL_HEX_SPACE } = await import("../utils/utils");
const { frontierDay } = await import("@/ui/features/frontier/deploy/deploy-fixture");

const REALM = { entityId: 7, category: StructureType.Realm, position: { x: 5, y: 5 } };
const MAP_PITCH = (42 * Math.PI) / 180;

/**
 * The realm view of a player with one realm, as the game holds it: its keys registered, its camera shared with the
 * world map and standing where the map left it, and an address change answered by the renderer setting the view up
 * again (the route runtime's switch to the realm view). Its presentation and drawing are already prepared.
 */
const realmView = (onMap?: () => void) => {
  const structure = { entity_id: REALM.entityId, base: { category: REALM.category } };
  const camera = new PerspectiveCamera();
  const target = new Vector3(3, 0, 4);
  camera.position.set(target.x, Math.sin(MAP_PITCH) * 10, target.z + Math.cos(MAP_PITCH) * 10);
  const scene = Object.assign(Object.create(HexceptionScene.prototype), {
    camera,
    controls: { object: camera, target, minDistance: 2, maxDistance: 40 },
    sceneManager: { getCurrentScene: () => SceneName.Hexception },
    state: { structureEntityId: REALM.entityId, setStructureEntityId: () => {} },
    shownRealmId: REALM.entityId,
    playerStructures: [REALM],
    structureIndex: 0,
    mode: { id: "frontier", ui: { showBuildMenus: true } },
    highlights: [],
    words: { drop: () => {}, hide: () => {} },
    isInitialized: true,
    lastRealmKey: "5,5",
    destroyed: false,
    gridIsStale: false,
    cameraAngle: MAP_PITCH,
    cameraTransitionState: createCameraTransitionState(),
    cameraTransitionTimeline: null,
    cameraTransitionStatus: "idle",
    cameraTransitionListeners: new Set(),
    localPresentation: Promise.resolve(),
    presentation: Promise.resolve(),
    startLocalAssets: () => {},
    proceduralTerrain: { groundLights: new GroundLights(), tintWhatStandsOnIt: () => {} },
    selectRouteStructure: () => ({
      structure,
      position: { col: 5, row: 5 },
    }),
    bootstrapSceneOwnership: () => {},
    getThunderBoltManager: () => ({ setConfig: () => {} }),
    tileManager: TileManager.forStructure(frontierDay(RealmLevels.Empire).store, {} as never, REALM.entityId),
    reconcileAllBuildingInstances: () => {},
    notifyControlsChanged: () => {},
  });
  scene.registerRealmShortcuts();
  let settingUp: Promise<void> = Promise.resolve();
  const route = createRendererRouteRuntime({
    fadeIn: () => {},
    getCurrentScene: () => SceneName.Hexception,
    moveCameraForScene: () => {},
    ownPage: () => {},
    switchScene: (name) => {
      if (name === SceneName.WorldMap && onMap) return onMap();
      settingUp = scene.setup();
    },
  });
  route.syncFromLocation();
  route.start();
  return { scene, route, structure, setUp: () => settingUp };
};

/** Time enough for every camera move under way to finish. */
const finishCameraMoves = () => gsap.globalTimeline.getChildren().forEach((move) => move.progress(1));

/** Where the camera looks from: its distance, pitch and heading around its target, and the target itself. */
const poseOf = ({ controls }: ReturnType<typeof realmView>["scene"]) => {
  const offset = controls.object.position.clone().sub(controls.target);
  return {
    distance: Number(offset.length().toFixed(3)),
    pitchDegrees: Number(((Math.asin(offset.y / offset.length()) * 180) / Math.PI).toFixed(3)),
    headingDegrees: Number(((Math.atan2(offset.x, offset.z) * 180) / Math.PI).toFixed(3)),
    target: controls.target.toArray().map((value: number) => Number(value.toFixed(3))),
  };
};

/** The player enters from the world map: the view is set up, then the flight reveals the camera where setup left it. */
const enterFromMap = async (view: ReturnType<typeof realmView>) => {
  await view.setUp();
  new SceneFlight(view.scene, SceneName.Hexception).reveal(view.scene);
  await Promise.resolve();
  await Promise.resolve();
  finishCameraMoves();
};

let view: ReturnType<typeof realmView> | undefined;
beforeEach(() => {
  vi.spyOn(configManager, "getMapCenter").mockReturnValue(2147483646);
  window.history.replaceState(null, "", "/g/0x1/1/hex?col=5&row=5");
});
afterEach(() => {
  view?.route.dispose();
  view?.scene.getGroundLights().dispose();
  gsap.globalTimeline.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("restores Build on returning to the same Realm and opens its plot", async () => {
  view = realmView();
  await view.setUp();
  const scene = view.scene;
  const plot = { col: BUILDINGS_CENTER[0] - 1, row: BUILDINGS_CENTER[1] };
  const face = vi.spyOn(faces, "buildFace");

  vi.spyOn(configManager, "isGameOver").mockReturnValue(false);
  vi.spyOn(configManager, "getDevModeConfig").mockReturnValue({ dev_mode_on: true } as never);
  const oldAccount = useAccountStore.getState().account;
  const previous = useUIStore.getState();
  setBlockTimestampSource(() => 0);
  try {
    useAccountStore.setState({ account: { address: "0x1" } as never });
    Object.assign(scene, {
      state: previous,
      highlights: [plot],
      interactiveHexManager: { surfacePosition: () => new Vector3() },
    });
    scene.words.say = vi.fn();
    previous.setSelectedBuildingHex({ structureId: REALM.entityId, innerCol: plot.col, innerRow: plot.row });
    scene.onSwitchOff();
    await scene.setup();
    const press = face.mock.calls.at(-1)![1];
    press();

    expect(useUIStore.getState().selectedBuildingHex).toEqual({
      structureId: REALM.entityId,
      innerCol: plot.col,
      innerRow: plot.row,
    });
  } finally {
    useUIStore.setState(previous);
    useAccountStore.setState({ account: oldAccount });
    setBlockTimestampSource(null);
  }
});

it("keeps the Farm west of the Castle open to a tap on the Settlement board", async () => {
  const { openMatchPage } = await import("@/testing/match-page");
  const { drawInterfaceFrame } = await import("@/testing/drawn-frame");
  const { WorldWords } = await import("../world-words");
  const { words } = await import("@/ui/design-system/kit/words");
  const modes = await import("@/config/game-modes");
  vi.spyOn(modes, "getGameModeId").mockReturnValue("frontier");
  vi.spyOn(configManager, "isGameOver").mockReturnValue(false);
  vi.stubGlobal("matchMedia", (media: string) => ({ matches: false, media }));
  vi.stubGlobal("innerHeight", 844);
  vi.stubGlobal("innerWidth", 390);
  view = realmView();
  await view.setUp();
  const page = openMatchPage(390);
  const signs = new WorldWords();
  const scene = view.scene;
  const castle = { col: BUILDINGS_CENTER[0], row: BUILDINGS_CENTER[1] };
  const farm = { ...castle, col: castle.col - 1 };
  const workshop = { ...castle, col: castle.col + 1 };
  const plot = { ...castle, row: castle.row + 1 };
  const surfacePosition = LOCAL_HEX_SPACE.positionForHex;
  const { CAMERA_CONFIG, LOCAL_CAMERA_ZOOM } = await import("@/three/constants");
  const { defaultDistance, pitchRadians } = LOCAL_CAMERA_ZOOM;
  const camera = new PerspectiveCamera(CAMERA_CONFIG.fov, 390 / 844, 0.1, 100);
  const centre = surfacePosition(castle);
  camera.position
    .copy(centre)
    .add(new Vector3(0, Math.sin(pitchRadians), Math.cos(pitchRadians)).multiplyScalar(defaultDistance));
  camera.lookAt(centre);
  try {
    Object.assign(scene, {
      isEntered: true,
      words: signs,
      highlights: [plot],
      interactiveHexManager: { surfacePosition },
      tileManager: { existingBuildings: () => [farm, castle, workshop] },
    });
    scene.showBuildSign();
    signs.follow(camera);
    drawInterfaceFrame();
    const button = page.page.querySelector<HTMLElement>(`button[aria-label="${words.build}"]`)!;
    const top = Number(/translate\([\d.]+px, ?([\d.]+)px\)/.exec(button.parentElement!.style.transform)![1]);
    expect(top).toBeGreaterThan(844 / 2 + 44);
  } finally {
    signs.dispose();
    page.close();
  }
});

it("changes the Castle hearth on visiting a Village and clears it at an unlit structure", async () => {
  view = realmView();
  await view.setUp();
  const lights = view.scene.getGroundLights();
  const { x, z } = LOCAL_HEX_SPACE.positionForHex({ col: BUILDINGS_CENTER[0], row: BUILDINGS_CENTER[1] });
  const brightness = () => {
    lights.follow(x, z);
    return lights.read(x, z).r;
  };
  const realm = brightness();
  view.structure.base.category = StructureType.Village;
  await view.scene.setup();
  const village = brightness();
  expect(village).toBeGreaterThan(0);
  expect(village).toBeLessThan(realm);
  view.structure.base.category = StructureType.Mine;
  await view.scene.setup();
  expect(brightness()).toBe(0);
});

it("leaves the realm view's camera where it stands when the player presses Tab", async () => {
  view = realmView();
  await enterFromMap(view);
  const entered = poseOf(view.scene);

  window.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
  await view.setUp();
  finishCameraMoves();

  expect(poseOf(view.scene)).toEqual(entered);
});

it("stands the camera at the realm view's own pitch and the player's zoom on entering from the map", async () => {
  view = realmView();
  await enterFromMap(view);
  expect(poseOf(view.scene)).toMatchObject({ distance: 14, pitchDegrees: 52, headingDegrees: 0 });
});

it("lets no move the map left running carry the camera past the realm view's pose: a minimap pan, reduced motion", async () => {
  view = realmView();
  await view.setUp();
  view.route.dispose();
  const transitions = new TransitionManager();
  const manager = new SceneManager(transitions);
  // The world map, sharing the realm view's camera, mid-way through the minimap's 0.25 s pan (worldmap.tsx).
  const map = Object.assign(Object.create(HexagonScene.prototype), {
    camera: view.scene.camera,
    controls: view.scene.controls,
    cameraTransitionState: createCameraTransitionState(),
    cameraTransitionTimeline: null,
    cameraTransitionStatus: "idle",
    cameraTransitionListeners: new Set(),
    notifyControlsChanged: () => {},
    onSwitchOff: () => {},
    deactivateInputSurface: () => {},
  });
  manager.addScene(SceneName.WorldMap, map);
  manager.addScene(SceneName.Hexception, view.scene);
  manager._updateCurrentScene(SceneName.WorldMap);
  view.scene.sceneManager = manager;
  const motion = useWorldAppearanceStore.getState().reducedMotion;
  useWorldAppearanceStore.setState({ reducedMotion: true });
  try {
    // The map's own pose, 42° at distance 10, from which its pan starts.
    const { camera, controls } = view.scene;
    camera.position.copy(controls.target).add(new Vector3(0, Math.sin(MAP_PITCH) * 10, Math.cos(MAP_PITCH) * 10));
    map.moveCameraToXYZ(100, 0, 100, 0.25);
    map.cameraTransitionTimeline.progress(0.1);
    manager.switchScene(SceneName.Hexception);
    finishCameraMoves();
    await vi.waitFor(() => expect(manager.getCurrentScene()).toBe(SceneName.Hexception));
    const centre = view.scene.hexSpace.positionForHex({ col: BUILDINGS_CENTER[0], row: BUILDINGS_CENTER[1] });
    expect(poseOf(view.scene)).toMatchObject({
      distance: 14,
      pitchDegrees: 52,
      target: [centre.x, centre.y, centre.z].map((value) => Number(value.toFixed(3))),
    });
    // The pan was stopped through its own scene, whose transition is closed, not left running.
    expect(map.cameraTransitionStatus).toBe("idle");
    const arrived = poseOf(view.scene);
    finishCameraMoves();
    expect(poseOf(view.scene)).toEqual(arrived);
  } finally {
    transitions.destroy();
    useWorldAppearanceStore.setState({ reducedMotion: motion });
  }
});

it("leaves the camera on the castle when the player taps a plot at the board's edge on a phone", async () => {
  vi.stubGlobal("innerWidth", 390);
  vi.stubGlobal("innerHeight", 844);
  view = realmView();
  await enterFromMap(view);
  Object.assign(view.scene.state, { setSelectedBuildingHex: () => {}, setLeftNavigationView: () => {} });
  const entered = poseOf(view.scene);

  // The board's foot, four rows below the castle, which an open sheet would cover.
  await view.scene.onHexagonClick({ col: BUILDINGS_CENTER[0], row: BUILDINGS_CENTER[1] + 4 });
  await new Promise((frame) => requestAnimationFrame(() => requestAnimationFrame(frame)));
  finishCameraMoves();

  expect(poseOf(view.scene)).toEqual(entered);
});

it("returns a panned Realm to the Castle on re-entry and leaves turning off", async () => {
  view = realmView();
  await enterFromMap(view);
  const scene = view.scene;
  expect(scene.controls.enablePan).toBe(true);
  expect(scene.controls.enableRotate).toBe(false);
  const start = poseOf(scene);
  scene.controls.target.x += 1;
  scene.camera.position.x += 1;
  await scene.setup();
  await enterFromMap(view);
  expect(poseOf(scene)).toEqual(start);
});

it("reserves a drag from the ghost for placing, leaving the rest of the board free to pan", async () => {
  view = realmView();
  await enterFromMap(view);
  const scene = view.scene;
  const ghost = { col: BUILDINGS_CENTER[0] - 1, row: BUILDINGS_CENTER[1] };
  scene.pinnedPlots = [ghost];
  scene.isFreePlot = () => true;
  scene.onHexagonPress({ ...ghost, col: ghost.col + 2 });
  expect(scene.controls.enablePan).toBe(true);
  scene.onHexagonPress(ghost);
  expect(scene.controls.enablePan).toBe(false);
  scene.endTouchNavigation();
  expect(scene.controls.enablePan).toBe(true);
});

it.each(["Back", "V", "Leave"])("returns touch input to the right scene after %s at the jetty", async (exit) => {
  const realm = window.location.href;
  window.history.replaceState(null, "", realm.replace("/hex", "/map"));
  window.history.pushState(null, "", realm);
  const transitions = new TransitionManager();
  const manager = new SceneManager(transitions);
  view = realmView(() => manager.switchScene(SceneName.WorldMap));
  await view.setUp();
  const { scene } = view;
  const motion = useWorldAppearanceStore.getState().reducedMotion;
  useWorldAppearanceStore.setState({ reducedMotion: false });
  const input = { activate: vi.fn(), deactivate: vi.fn() };
  const cast = {
    view: () => ({ position: new Vector3(1, 1, 1), target: new Vector3() }),
    dispose: vi.fn(),
  };
  Object.assign(scene, {
    inputManager: input,
    cameraHolds: 0,
    openPlotMark: { resetPosition: vi.fn() },
    interactiveHexManager: { clearHover: vi.fn() },
    getLocationCoordinates: () => null,
    state: { ...scene.state, setSelectedBuildingHex: vi.fn() },
    sceneManager: manager,
  });
  manager.addScene(SceneName.Hexception, scene);
  manager.addScene(SceneName.WorldMap, { prepareWhileFlying: vi.fn(), setup: vi.fn() } as never);
  manager._updateCurrentScene(SceneName.Hexception);
  try {
    scene.enterVisit(cast, false);
    expect(scene.interactiveHexManager.clearHover).toHaveBeenCalledOnce();
    finishCameraMoves();
    expect(input.deactivate).toHaveBeenCalledOnce();
    if (exit === "Leave") scene.leaveVisit();
    else if (exit === "Back") window.history.back();
    else window.dispatchEvent(new KeyboardEvent("keydown", { key: "v", bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(cast.dispose).toHaveBeenCalledOnce());
    expect(input.activate).toHaveBeenCalledTimes(exit === "Leave" ? 1 : 0);
    expect(window.location.pathname).toBe(exit === "Leave" ? "/g/0x1/1/hex" : "/g/0x1/1/map");
  } finally {
    transitions.destroy();
    useWorldAppearanceStore.setState({ reducedMotion: motion });
  }
});

it("restores the Realm ground beneath structures after the map has taken its place", async () => {
  const { TerrainBiomeMap } = await import("../terrain/terrain-biome-map");
  const { setActiveTerrainBiomeMap, clearActiveTerrainBiomeMap, tintAtStructureFoot } =
    await import("../structures/structure-ground");
  const { compileWebGLShaders } = await import("../test-utils/compile-webgl-shader");
  const { MeshBasicNodeMaterial } = await import("three/webgpu");
  const { vec3 } = await import("three/tsl");
  view = realmView();
  await view.setUp();
  const map = new TerrainBiomeMap();
  const realm = new TerrainBiomeMap();
  const plane = new PlaneGeometry();
  const material = new MeshBasicNodeMaterial();
  try {
    view.scene.proceduralTerrain.tintWhatStandsOnIt = () => setActiveTerrainBiomeMap(realm.texture);
    setActiveTerrainBiomeMap(map.texture);
    material.colorNode = tintAtStructureFoot(vec3(1));
    const mesh = new Mesh(plane, material);
    expect(compileWebGLShaders(mesh).textures).toContain(map.texture);
    await view.scene.setup();
    expect(compileWebGLShaders(mesh).textures).toContain(realm.texture);
  } finally {
    clearActiveTerrainBiomeMap(map.texture);
    clearActiveTerrainBiomeMap(realm.texture);
    map.dispose();
    realm.dispose();
    plane.dispose();
    material.dispose();
  }
});
