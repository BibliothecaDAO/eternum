import { resolveChunkReversalRefreshDecision } from "./worldmap-chunk-reversal-policy";
import { readChunkKey } from "../utils/chunk-geometry";

type ChunkSwitchPosition = {
  x: number;
  z: number;
};

interface PrepareWorldmapChunkSwitchRuntimeInput {
  chunkKey: string;
  currentChunk?: string;
  force: boolean;
  getSurroundingChunkKeys: (startRow: number, startCol: number) => string[];
  invalidateTerrainCaches: (chunkKey: string, options: { includeSurroundingChunks: string[] }) => void;
  lastChunkSwitchMovement: ChunkSwitchPosition | null;
  lastChunkSwitchPosition: ChunkSwitchPosition | null;
  pinnedChunkKeys: Set<string>;
  prepareBounds: (input: {
    oldChunkCoordinates: [number, number] | null;
    startCol: number;
    startRow: number;
    targetChunkKey: string;
  }) => void;
  removePreparedTerrainForChunk: (startRow: number, startCol: number) => void;
  startCol: number;
  startRow: number;
  switchPosition: ChunkSwitchPosition | null;
}

interface PrepareWorldmapChunkSwitchRuntimeResult {
  effectiveForce: boolean;
  oldChunk: string;
  oldChunkCoordinates: [number, number] | null;
  previousPinnedChunks: string[];
  reversalRefreshDecision: ReturnType<typeof resolveChunkReversalRefreshDecision>;
  surroundingChunks: string[];
}

export function prepareWorldmapChunkSwitchRuntime(
  input: PrepareWorldmapChunkSwitchRuntimeInput,
): PrepareWorldmapChunkSwitchRuntimeResult {
  const oldChunk = input.currentChunk ?? "null";
  const reversalRefreshDecision = resolveChunkReversalRefreshDecision({
    previousSwitchPosition: input.lastChunkSwitchPosition,
    nextSwitchPosition: input.switchPosition,
    previousMovementVector: input.lastChunkSwitchMovement,
    minMovementDistance: 0.001,
  });
  const effectiveForce = input.force || reversalRefreshDecision.shouldForceRefresh;
  const previousPinnedChunks = Array.from(input.pinnedChunkKeys);
  const oldOrigin = readChunkKey(oldChunk);
  const oldChunkCoordinates: [number, number] | null = oldOrigin ? [oldOrigin.startRow, oldOrigin.startCol] : null;

  input.prepareBounds({
    oldChunkCoordinates,
    startCol: input.startCol,
    startRow: input.startRow,
    targetChunkKey: input.chunkKey,
  });

  const surroundingChunks = input.getSurroundingChunkKeys(input.startRow, input.startCol);
  if (reversalRefreshDecision.shouldForceRefresh) {
    input.invalidateTerrainCaches(input.chunkKey, {
      includeSurroundingChunks: surroundingChunks,
    });
  } else if (effectiveForce) {
    input.removePreparedTerrainForChunk(input.startRow, input.startCol);
  }

  return {
    effectiveForce,
    oldChunk,
    oldChunkCoordinates,
    previousPinnedChunks,
    reversalRefreshDecision,
    surroundingChunks,
  };
}
