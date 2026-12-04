interface HandleWorldmapRefreshCommitRuntimeInput {
  chunkKey: string;
  commitPreparedTerrain: (preparedTerrain: unknown) => void | Promise<void>;
  force: boolean;
  onStaleDrop?: () => void;
  preparedTerrain: unknown;
  refreshDecision: {
    shouldCommit: boolean;
    shouldDropAsStale: boolean;
  };
  runImmediateCriticalManagerCatchUp: (
    chunkKey: string,
    options: { force: boolean; transitionToken: number },
  ) => Promise<void>;
  projectionSyncSucceeded: boolean;
  transitionToken: number;
}

export async function handleWorldmapRefreshCommitRuntime(
  input: HandleWorldmapRefreshCommitRuntimeInput,
): Promise<"skipped" | "stale_dropped" | "committed"> {
  if (!input.projectionSyncSucceeded) {
    return "skipped";
  }

  const hasPreparedTerrain = input.preparedTerrain !== null && input.preparedTerrain !== undefined;

  if (input.refreshDecision.shouldDropAsStale) {
    input.onStaleDrop?.();
    return "stale_dropped";
  }

  if (!input.refreshDecision.shouldCommit || !hasPreparedTerrain) {
    return "skipped";
  }

  await input.commitPreparedTerrain(input.preparedTerrain);
  await input.runImmediateCriticalManagerCatchUp(input.chunkKey, {
    force: input.force,
    transitionToken: input.transitionToken,
  });

  return "committed";
}
