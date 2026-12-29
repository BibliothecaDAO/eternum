import { configManager, NEUTRAL_BIOME_CLIMATE } from "@bibliothecadao/eternum";
import { BiomeType } from "@bibliothecadao/types/terrain";
import { PerspectiveCamera, Vector3 } from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { gameWorkerManager } from "@/managers/game-worker-manager";
import { DarkPassage } from "../terrain/dark-passage";
import { ProceduralTerrain } from "@/three/terrain/procedural-terrain";
import { prepareTerrainPage } from "@/three/terrain/terrain-page-builder";
import { WorldmapProceduralTerrain } from "@/three/terrain/worldmap-procedural-terrain";
import { getWorldPositionForHex } from "@/three/utils";

import WorldmapScene from "./worldmap";
import { MAP_CENTER } from "./worldmap-camera.test-support";
import { createWorldmapChunkTransitionRuntimeState } from "./worldmap-chunk-transition-runtime";
import { createWorldmapHydratedRefreshQueueState } from "./worldmap-hydrated-refresh-runtime";
import { WorldmapTerrainContent } from "./worldmap-terrain-content";
import { createWorldmapTerrainPresentationState } from "./worldmap-terrain-presentation-runtime";

type Hex = { col: number; row: number };

const HOME: Hex = { col: 0, row: 0 };
const FAR_AWAY: Hex = { col: 200, row: 120 };

let closeMap: (() => void) | undefined;

beforeEach(() => {
  vi.spyOn(configManager, "getMapCenter").mockReturnValue(MAP_CENTER);
  vi.spyOn(configManager, "getBiomeClimateConfig").mockReturnValue(NEUTRAL_BIOME_CLIMATE);
  vi.spyOn(gameWorkerManager, "updateExploredTile").mockImplementation(() => {});
  vi.spyOn(ProceduralTerrain.prototype, "preparePageAsync").mockImplementation(async (request) =>
    prepareTerrainPage(request),
  );
  vi.spyOn(ProceduralTerrain.prototype, "prepareFogMaskAsync").mockResolvedValue(null);
});

afterEach(() => {
  closeMap?.();
  closeMap = undefined;
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const around = ({ col, row }: Hex, biome: BiomeType) =>
  Array.from({ length: 81 }, (_, index) => ({
    col: col - 4 + (index % 9),
    row: row - 4 + Math.floor(index / 9),
    biome,
  }));

const exploredLand = (tiles: readonly (Hex & { biome: BiomeType })[]) => {
  const land = new Map<number, Map<number, BiomeType>>();
  for (const { col, row, biome } of tiles) land.set(col, (land.get(col) ?? new Map()).set(row, biome));
  return land;
};

function openMap() {
  const land = exploredLand([...around(HOME, BiomeType.Grassland), ...around(FAR_AWAY, BiomeType.Taiga)]);
  const terrain = new WorldmapProceduralTerrain();
  const held: (() => void)[] = [];
  let holding = false;
  const camera = new PerspectiveCamera(30, 1.5, 0.1, 200);
  const scene = Object.assign(Object.create(WorldmapScene.prototype), {
    activeVisualTerrainBuildPageKeys: new Map(),
    camera,
    chunkRecoveryTimeout: null,
    chunkSize: 24,
    chunkTransitionRuntimeState: createWorldmapChunkTransitionRuntimeState(),
    chunkTransitionToken: 0,
    chunkWorkQueue: {
      schedule: (_lane: string, work: () => unknown) =>
        new Promise((resolve, reject) => {
          const run = () => Promise.resolve().then(work).then(resolve, reject);
          if (holding) held.push(run);
          else run();
        }),
    },
    collectVisibleTerrainEcologyAnchors: () => ({ roadAnchors: [], settlementAnchors: [] }),
    currentChunk: "null",
    darkPassage: new DarkPassage(),
    exactTerrainPreparations: new Map(),
    exploredTiles: land,
    exploredTilesAwaitingPresentation: new Map(),
    exploredTilesGeneration: { bump: () => {} },
    fxManager: { clear: () => {} },
    game: { store: { get: () => undefined } },
    combatPresentationRuntime: { breakOffFights: () => {} },
    hydratedRefreshQueueState: createWorldmapHydratedRefreshQueueState(),
    hydratedRefreshSuppressionAreaKeys: new Set(),
    isSwitchedOff: false,
    landUnderMist: () => null,
    liveTilePageRebuilds: new Map(),
    mapPlates: { update: () => {}, setVisible: () => {} },
    pendingArmyMovementVisualLifecycleDisposers: new Map(),
    pendingExploreLatencyActions: new Map(),
    pinnedChunkKeys: new Set(),
    pinnedRenderAreas: new Set(),
    preparedTerrainCache: new Map(),
    preparedTerrainCacheOrder: [],
    proceduralTerrain: terrain,
    queuedVisualTerrainBuildPageKeys: new Map(),
    readTerrainCell: (col: number, row: number) => ({ occupied: false, projectedBiome: land.get(col)?.get(row) }),
    renderChunkSize: { width: 48, height: 48 },
    storeSubscriptions: [],
    terrainContent: new WorldmapTerrainContent(),
    visualTerrainGeneration: 0,
    visualTerrainPageRevisions: new Map(),
    visualTerrainPresentationState: createWorldmapTerrainPresentationState(),
    visualTerrainRetentionTimeout: null,
    visualTerrainWindow: null,
    visualTerrainWindowPageKeys: new Set(),
    clearQueuedPrefetchState: () => {},
    clearStreamingWorkState: () => {},
    clearWorldmapVisibilityRuntimeForSwitchOff: () => {},
    getInteractionDebugSnapshot: () => ({}),
    logInteractionDebug: () => {},
    resetWorldmapInteractionForSwitchOff: () => {},
    syncUrlChangedListenerLifecycle: () => {},
  });
  Object.defineProperty(scene, "terrainPresentationPromise", {
    set: (presented: Promise<void>) => void presented.catch(() => {}),
  });
  closeMap = () => {
    scene.isSwitchedOff = true;
    scene.clearVisualTerrainPresentations();
    terrain.dispose();
  };
  const lookAt = (hex: Hex): Promise<void> => {
    const ground = getWorldPositionForHex(hex);
    camera.position.set(ground.x, 20, ground.z + 10);
    camera.lookAt(ground.x, 0, ground.z);
    return scene.refreshVisualTerrainWindowForFocus(new Vector3(ground.x, 0, ground.z));
  };
  return {
    lookAt,
    beginArrival: () => {
      scene.arrival = { ready: true, drawn: vi.fn() };
    },
    frame: () => scene.onFrameRendered(),
    cancel: () => scene.releaseArrival(),
    discover: ({ col, row }: Hex, biome: BiomeType) => scene.writeExploredTileFromProjection(col, row, biome),

    leave: () => scene.onSwitchOff(),
    holdWork: () => {
      holding = true;
    },
    finishHeldWork: async () => {
      holding = false;
      held.splice(0).forEach((run) => run());
      await vi.advanceTimersByTimeAsync(1_000);
    },
    drawnPages: () => terrain.getPresentationCoverage().pages.map(({ pageKey }) => pageKey),
    landAt: (hex: Hex) => {
      const { x, z } = getWorldPositionForHex(hex);
      return terrain.sampleSurface(x, z).biome;
    },
  };
}

it("draws the land where the player looks: far across the map, and home again", async () => {
  const map = openMap();
  await map.lookAt(HOME);
  await vi.waitFor(() => expect(map.landAt(HOME)).toBe(BiomeType.Grassland));
  const pagesAtHome = map.drawnPages();

  await map.lookAt(FAR_AWAY);
  await vi.waitFor(() => expect(map.landAt(FAR_AWAY)).toBe(BiomeType.Taiga));

  await map.lookAt(HOME);
  await vi.waitFor(() => expect(map.landAt(HOME)).toBe(BiomeType.Grassland));
  await vi.waitFor(() => expect(map.drawnPages().toSorted()).toEqual(pagesAtHome.toSorted()));
});

it("draws a page that failed to build, with the player still looking at it", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(ProceduralTerrain.prototype.preparePageAsync)
    .mockRejectedValueOnce(new Error("the terrain worker stopped"))
    .mockRejectedValueOnce(new Error("the terrain worker stopped"));
  const map = openMap();
  await map.lookAt(HOME);
  await vi.waitFor(() => expect(map.landAt(HOME)).toBe(BiomeType.Grassland));
});

it("draws nothing of a map the player left while it was loading", async () => {
  vi.useFakeTimers();
  const map = openMap();
  map.holdWork();
  await map.lookAt(HOME);
  map.leave();
  await map.finishHeldWork();
  expect(map.drawnPages()).toEqual([]);
});

it.each(["frame", "cancel"] as const)("replays changes once after arrival ends by %s", async (end) => {
  const present = vi.spyOn(WorldmapProceduralTerrain.prototype, "presentAsync");
  const map = openMap();
  map.beginArrival();
  await map.lookAt(HOME);
  await vi.waitFor(() => expect(map.landAt(HOME)).toBe(BiomeType.Grassland));
  await map.discover(HOME, BiomeType.Beach);
  await map.discover(HOME, BiomeType.Taiga);
  expect(present).toHaveBeenCalledTimes(1);
  expect(map.landAt(HOME)).toBe(BiomeType.Grassland);
  map[end]();
  await vi.waitFor(() => expect(map.landAt(HOME)).toBe(BiomeType.Taiga));
  expect(present).toHaveBeenCalledTimes(2);
});
