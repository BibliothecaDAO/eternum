import { expect, it, vi } from "vitest";

import { handleWorldmapRefreshCommitRuntime } from "./worldmap-refresh-commit-runtime";

const refresh = (
  refreshDecision: { shouldCommit: boolean; shouldDropAsStale: boolean },
  projectionSyncSucceeded = true,
) => {
  const calls = {
    commitPreparedTerrain: vi.fn(),
    onStaleDrop: vi.fn(),
    runImmediateCriticalManagerCatchUp: vi.fn(async () => undefined),
  };
  const result = handleWorldmapRefreshCommitRuntime({
    ...calls,
    chunkKey: "48,48",
    force: true,
    preparedTerrain: { chunkKey: "48,48" },
    refreshDecision,
    projectionSyncSucceeded,
    transitionToken: 11,
  });
  return { calls, result };
};

it("skips a refresh whose tile sync failed or that is not committed, touching nothing", async () => {
  for (const { calls, result } of [
    refresh({ shouldCommit: true, shouldDropAsStale: false }, false),
    refresh({ shouldCommit: false, shouldDropAsStale: false }),
  ]) {
    await expect(result).resolves.toBe("skipped");
    expect(calls.commitPreparedTerrain).not.toHaveBeenCalled();
    expect(calls.runImmediateCriticalManagerCatchUp).not.toHaveBeenCalled();
  }
});

it("reports a stale refresh once and runs no catch-up for it", async () => {
  const { calls, result } = refresh({ shouldCommit: false, shouldDropAsStale: true });

  await expect(result).resolves.toBe("stale_dropped");
  expect(calls.onStaleDrop).toHaveBeenCalledTimes(1);
  expect(calls.commitPreparedTerrain).not.toHaveBeenCalled();
  expect(calls.runImmediateCriticalManagerCatchUp).not.toHaveBeenCalled();
});

it("commits the prepared terrain, then catches the critical managers up on its chunk", async () => {
  const { calls, result } = refresh({ shouldCommit: true, shouldDropAsStale: false });

  await expect(result).resolves.toBe("committed");
  expect(calls.commitPreparedTerrain).toHaveBeenCalledWith({ chunkKey: "48,48" });
  expect(calls.runImmediateCriticalManagerCatchUp).toHaveBeenCalledWith("48,48", { force: true, transitionToken: 11 });
});
