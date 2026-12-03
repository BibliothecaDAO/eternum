interface WorldmapRefreshPreparationResult<TPreparedTerrain> {
  preparedTerrain: TPreparedTerrain | null;
  projectionSyncSucceeded: boolean;
}

interface RunWorldmapRefreshRuntimeInput<TPreparedTerrain, TCommitStatus> {
  commitRefresh: (preparationResult: WorldmapRefreshPreparationResult<TPreparedTerrain>) => Promise<TCommitStatus>;
  prepareChunk: () => Promise<WorldmapRefreshPreparationResult<TPreparedTerrain>>;
  onPreparedTerrainReady: (preparationResult: WorldmapRefreshPreparationResult<TPreparedTerrain>) => void;
  refreshAreaKey: string;
  suppressedAreaKeys: Set<string>;
}

export async function runWorldmapRefreshRuntime<TPreparedTerrain, TCommitStatus>(
  input: RunWorldmapRefreshRuntimeInput<TPreparedTerrain, TCommitStatus>,
): Promise<TCommitStatus> {
  input.suppressedAreaKeys.add(input.refreshAreaKey);

  try {
    const preparationResult = await input.prepareChunk();

    if (preparationResult.projectionSyncSucceeded && preparationResult.preparedTerrain) {
      input.onPreparedTerrainReady(preparationResult);
    }

    return await input.commitRefresh(preparationResult);
  } finally {
    input.suppressedAreaKeys.delete(input.refreshAreaKey);
  }
}
