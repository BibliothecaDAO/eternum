import { BiomeType } from "@bibliothecadao/types/terrain";
import { afterEach, expect, it, vi } from "vitest";

import { gameWorkerManager } from "@/managers/game-worker-manager";

import WorldmapScene from "./worldmap";
import { createWorldmapChunkTransitionRuntimeState } from "./worldmap-chunk-transition-runtime";
import { createWorldmapTerrainPresentationState } from "./worldmap-terrain-presentation-runtime";

afterEach(() => {
  vi.restoreAllMocks();
});

const PAGE_UNDER_THE_CAMERA = "-12,-12";
const PAGE_WEST_OF_IT = "-12,-36";
const TILE_IN_THE_WEST = { col: -20, row: 0 };

function openMapOn(pageKeys: string[]) {
  vi.spyOn(gameWorkerManager, "updateExploredTile").mockImplementation(() => {});
  const scene = Object.assign(Object.create(WorldmapScene.prototype), {
    activeVisualTerrainBuildPageKeys: new Map(),
    chunkSize: 24,
    chunkTransitionRuntimeState: createWorldmapChunkTransitionRuntimeState(),
    chunkTransitionToken: 0,
    chunkWorkQueue: { schedule: async (_lane: string, work: () => unknown) => work() },
    currentChunk: "null",
    exploredTiles: new Map(),
    exploredTilesGeneration: { bump: () => {} },
    isSwitchedOff: false,
    landUnderMist: () => null,
    liveTilePageRebuilds: new Map(),
    preparedTerrainCache: new Map(),
    preparedTerrainCacheOrder: [],
    queuedVisualTerrainBuildPageKeys: new Map(),
    readTerrainCell: () => ({ occupied: false, surfacePresentation: undefined }),
    renderChunkSize: { width: 48, height: 48 },
    requestVisualTerrainCompositeCommit: () => Promise.resolve(null),
    visualTerrainGeneration: 1,
    visualTerrainPageRevisions: new Map(),
    visualTerrainPresentationState: createWorldmapTerrainPresentationState(),
    visualTerrainWindowPageKeys: new Set(pageKeys),
  });
  scene.enqueueMissingVisualTerrainPages({
    centerPageKey: pageKeys[0],
    criticalPageKeys: pageKeys,
    generation: 1,
    pageKeys,
  });
  return {
    tileArrives: ({ col, row }: { col: number; row: number }, biome: BiomeType): Promise<void> =>
      scene.writeExploredTileFromProjection(col, row, biome),
    drawnPages: () =>
      scene.visualTerrainPresentationState.presentations.map(({ coverageKey }: { coverageKey: string }) => coverageKey),
    drawnBiomeAt: ({ col, row }: { col: number; row: number }) =>
      scene.visualTerrainPresentationState.presentations
        .flatMap(({ cells }: { cells: { col: number; row: number; biomeKey: string }[] }) => cells)
        .find((cell: { col: number; row: number }) => cell.col === col && cell.row === row)?.biomeKey,
  };
}

it("draws a page whose first tile arrives before the page was ever drawn", async () => {
  const map = openMapOn([PAGE_UNDER_THE_CAMERA, PAGE_WEST_OF_IT]);

  await map.tileArrives(TILE_IN_THE_WEST, BiomeType.Grassland);

  await vi.waitFor(() => expect(map.drawnPages().toSorted()).toEqual([PAGE_UNDER_THE_CAMERA, PAGE_WEST_OF_IT]));
  expect(map.drawnBiomeAt(TILE_IN_THE_WEST)).toBe(BiomeType.Grassland);
});
