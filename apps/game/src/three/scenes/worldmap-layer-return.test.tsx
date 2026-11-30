import { configManager, Position, type ExpeditionRules } from "@bibliothecadao/eternum";
import { Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useAccountStore } from "@/hooks/store/use-account-store";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { SceneName } from "@/three/types";
import { WORLD_HEX_SPACE } from "@/three/utils/utils";
import { setWorldOrigin } from "@/three/world-origin";

import WorldmapScene from "./worldmap";
import type { ArmySelectRequest } from "./worldmap-army-select-request";

const RULES: ExpeditionRules = {
  dayUnitSeconds: 14_400,
  spacing: 100,
  startMainAt: 0,
  scheduledEndAt: 1e9,
  endAt: 1e9,
  seed: 1n,
};

const SURFACE_HOME = { col: 50, row: 50 };
const SURFACE_NEAR = { col: 55, row: 52 };
const SURFACE_ADJACENT_BAND = { col: 101, row: 50 };
const SURFACE_REALM_EDGE = { col: 99, row: 50 };
const VEIL = { col: 50, row: 150 };
const HOLLOW = { col: 50, row: 250 };
const DEEP = { col: 50, row: 350 };

function createWorldmapAt(
  cameraContractHex: { col: number; row: number },
  options: {
    locationContractHex?: { col: number; row: number };
    currentScene?: SceneName;
    hasInitialized?: boolean;
    diveResult?: boolean;
  } = {},
) {
  const normalizedCamera = Position.fromContract({
    x: cameraContractHex.col,
    y: cameraContractHex.row,
  }).getNormalized();
  const cameraHex = { col: normalizedCamera.x, row: normalizedCamera.y };
  setWorldOrigin(cameraHex);
  const targetPoint = WORLD_HEX_SPACE.positionForHex(cameraHex);
  const locationHex = options.locationContractHex
    ? Position.fromContract({ x: options.locationContractHex.col, y: options.locationContractHex.row }).getNormalized()
    : normalizedCamera;

  const dives: Array<{ from: { col: number; row: number }; to: { col: number; row: number } }> = [];
  const moves: Array<{ hex: { col: number; row: number }; reason: string; duration: number }> = [];
  const framed: Position[][] = [];
  const selectedArmies: number[] = [];
  const chunkRefreshes: boolean[] = [];

  const scene = Object.assign(Object.create(WorldmapScene.prototype), {
    hasInitialized: options.hasInitialized ?? true,
    isSwitchedOff: false,
    game: { store: {} },
    controls: { target: new Vector3(targetPoint.x, targetPoint.y, targetPoint.z) },
    sceneManager: { getCurrentScene: () => options.currentScene ?? SceneName.WorldMap },
    locationManager: {
      getCol: () => locationHex.x,
      getRow: () => locationHex.y,
    },
    spireDive: null,
    expeditionGrid: () => RULES,
    getCameraTargetHex: () => cameraHex,
    viewThroughSpire: vi.fn(async (from: { col: number; row: number }, to: { col: number; row: number }) => {
      dives.push({ from, to });
      return options.diveResult ?? true;
    }),
    moveCameraToMapPosition: vi.fn((position: Position, reason: string, duration = 0) => {
      const normalized = position.getNormalized();
      moves.push({ hex: { col: normalized.x, row: normalized.y }, reason, duration });
    }),
    requestChunkRefresh: vi.fn((forced: boolean) => {
      chunkRefreshes.push(forced);
    }),
    runShortcutArmySelection: async (select: () => Promise<void>) => select(),
    refreshChunksAfterShortcutNavigation: vi.fn(async () => {}),
    handleHexSelection: vi.fn(),
    onArmySelection: vi.fn((entityId: number) => {
      selectedArmies.push(entityId);
      useUIStore.setState((state) => ({ entityActions: { ...state.entityActions, selectedEntityId: entityId } }));
      return true;
    }),
    frameOnOpenMap: vi.fn((positions: Position[]) => {
      framed.push(positions);
    }),
    state: { setLeftNavigationView: vi.fn() },
    getArmyDisplayPosition: vi.fn(),
  }) as {
    isCrossLayerFlightTarget: () => boolean;
    moveCameraToURLLocation: (opts?: { requestRefresh?: boolean }) => void;
    selectRequestedArmy: (request: ArmySelectRequest) => Promise<void>;
    getArmyDisplayPosition: ReturnType<typeof vi.fn>;
  };

  return { scene, dives, moves, framed, selectedArmies, chunkRefreshes };
}

beforeEach(() => {
  vi.spyOn(configManager, "getMapCenter").mockReturnValue(0);
  vi.spyOn(configManager, "getActiveGameId").mockReturnValue(1);
  useAccountStore.setState({ account: { address: "0x7d79" } as never });
  useUIStore.setState((state) => ({
    mapLayer: false,
    entityActions: { ...state.entityActions, selectedEntityId: null },
  }));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("WorldmapScene cross-layer return and navigation", () => {
  it.each([
    ["Veil", VEIL],
    ["Hollow", HOLLOW],
    ["Deep", DEEP],
  ])("flags WorldMap -> Hexception flight from %s to Surface Realm as a cross-layer dive", (_label, from) => {
    const { scene } = createWorldmapAt(from, { locationContractHex: SURFACE_HOME });
    expect(scene.isCrossLayerFlightTarget()).toBe(true);
  });

  it("keeps same-layer Surface -> Realm flight as a normal swoop even across a band boundary", () => {
    const { scene } = createWorldmapAt(SURFACE_NEAR, { locationContractHex: SURFACE_HOME });
    expect(scene.isCrossLayerFlightTarget()).toBe(false);

    const acrossBand = createWorldmapAt(SURFACE_ADJACENT_BAND, { locationContractHex: SURFACE_REALM_EDGE });
    expect(acrossBand.scene.isCrossLayerFlightTarget()).toBe(false);
  });

  it.each([
    ["Veil -> Surface", VEIL, SURFACE_HOME],
    ["Hollow -> Surface", HOLLOW, SURFACE_HOME],
    ["Deep -> Surface", DEEP, SURFACE_HOME],
    ["Surface -> Veil", SURFACE_HOME, VEIL],
    ["Surface -> Deep", SURFACE_HOME, DEEP],
  ])("dives through a spire instead of snapping on route navigation (%s)", (_label, from, to) => {
    window.history.replaceState({}, "", `/g/0xa1/1/map?col=${to.col}&row=${to.row}`);
    const { scene, dives, moves, chunkRefreshes } = createWorldmapAt(from);

    scene.moveCameraToURLLocation();

    expect(dives).toEqual([{ from, to }]);
    expect(moves).toEqual([]);
    expect(chunkRefreshes).toEqual([]);
  });

  it("keeps same-layer route navigation direct without diving", () => {
    window.history.replaceState({}, "", `/g/0xa1/1/map?col=${SURFACE_NEAR.col}&row=${SURFACE_NEAR.row}`);
    const { scene, dives, moves, chunkRefreshes } = createWorldmapAt(SURFACE_HOME);

    scene.moveCameraToURLLocation();

    expect(dives).toEqual([]);
    expect(moves).toEqual([{ hex: SURFACE_NEAR, reason: "address", duration: 0 }]);
    expect(chunkRefreshes).toEqual([true]);
  });

  it("skips spire dive on route navigation during scene entry before WorldMap is active", () => {
    window.history.replaceState({}, "", `/g/0xa1/1/map?col=${SURFACE_HOME.col}&row=${SURFACE_HOME.row}`);
    const { scene, dives, moves } = createWorldmapAt(DEEP, { currentScene: SceneName.Hexception });

    scene.moveCameraToURLLocation({ requestRefresh: false });

    expect(dives).toEqual([]);
    expect(moves).toEqual([{ hex: SURFACE_HOME, reason: "address", duration: 0 }]);
  });

  it("dives through a spire when selecting a dock army on another layer without a post-dive snap", async () => {
    const { scene, dives, moves, framed, selectedArmies } = createWorldmapAt(DEEP);
    scene.getArmyDisplayPosition.mockReturnValue(SURFACE_HOME);

    await scene.selectRequestedArmy({ entityId: 42, forSite: null });

    expect(dives).toEqual([{ from: DEEP, to: SURFACE_HOME }]);
    expect(moves).toEqual([]);
    expect(selectedArmies).toEqual([42]);
    expect(framed).toEqual([]);
  });

  it("bails cleanly without selecting when a cross-layer army dive is cancelled mid-flight", async () => {
    const { scene, dives, moves, framed, selectedArmies } = createWorldmapAt(VEIL, { diveResult: false });
    scene.getArmyDisplayPosition.mockReturnValue(SURFACE_HOME);

    await scene.selectRequestedArmy({ entityId: 42, forSite: null });

    expect(dives).toEqual([{ from: VEIL, to: SURFACE_HOME }]);
    expect(moves).toEqual([]);
    expect(selectedArmies).toEqual([]);
    expect(framed).toEqual([]);
  });

  it("keeps same-layer dock army selection panning and framing unchanged", async () => {
    const { scene, dives, moves, framed, selectedArmies } = createWorldmapAt(SURFACE_HOME);
    scene.getArmyDisplayPosition.mockReturnValue(SURFACE_NEAR);

    await scene.selectRequestedArmy({ entityId: 7, forSite: null });

    expect(dives).toEqual([]);
    expect(moves).toHaveLength(1);
    expect(moves[0].hex).toEqual(SURFACE_NEAR);
    expect(selectedArmies).toEqual([7]);
    expect(framed).toHaveLength(1);
  });
});
