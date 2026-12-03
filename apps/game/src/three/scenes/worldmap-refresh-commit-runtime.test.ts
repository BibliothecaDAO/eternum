import { describe, expect, it, vi } from "vitest";

import { handleWorldmapRefreshCommitRuntime } from "./worldmap-refresh-commit-runtime";

describe("handleWorldmapRefreshCommitRuntime", () => {
  it("returns early when tile sync did not succeed", async () => {
    const result = await handleWorldmapRefreshCommitRuntime({
      chunkKey: "24,24",
      commitPreparedTerrain: vi.fn(),
      force: true,
      onStaleDrop: vi.fn(),
      preparedTerrain: { chunkKey: "24,24" },
      refreshDecision: { shouldCommit: false, shouldDropAsStale: false },
      runImmediateCriticalManagerCatchUp: vi.fn(async () => undefined),
      projectionSyncSucceeded: false,
      transitionToken: 7,
    });

    expect(result).toBe("skipped");
  });

  it("reports stale drops and skips manager catch-up", async () => {
    const onStaleDrop = vi.fn();
    const result = await handleWorldmapRefreshCommitRuntime({
      chunkKey: "24,24",
      commitPreparedTerrain: vi.fn(),
      force: true,
      onStaleDrop,
      preparedTerrain: { chunkKey: "24,24" },
      refreshDecision: { shouldCommit: false, shouldDropAsStale: true },
      runImmediateCriticalManagerCatchUp: vi.fn(async () => undefined),
      projectionSyncSucceeded: true,
      transitionToken: 9,
    });

    expect(result).toBe("stale_dropped");
    expect(onStaleDrop).toHaveBeenCalledTimes(1);
  });

  it("drops stale prepared terrain", async () => {
    const preparedTerrain = { chunkKey: "24,24" };
    const result = await handleWorldmapRefreshCommitRuntime({
      chunkKey: "24,24",
      commitPreparedTerrain: vi.fn(),
      force: true,
      onStaleDrop: vi.fn(),
      preparedTerrain,
      refreshDecision: { shouldCommit: false, shouldDropAsStale: true },
      runImmediateCriticalManagerCatchUp: vi.fn(async () => undefined),
      projectionSyncSucceeded: true,
      transitionToken: 9,
    });

    expect(result).toBe("stale_dropped");
  });

  it("drops prepared terrain when the refresh is not committed but terrain was prepared", async () => {
    const commitPreparedTerrain = vi.fn();
    const preparedTerrain = { chunkKey: "24,24" };
    const result = await handleWorldmapRefreshCommitRuntime({
      chunkKey: "24,24",
      commitPreparedTerrain,
      force: true,
      onStaleDrop: vi.fn(),
      preparedTerrain,
      refreshDecision: { shouldCommit: false, shouldDropAsStale: false },
      runImmediateCriticalManagerCatchUp: vi.fn(async () => undefined),
      projectionSyncSucceeded: true,
      transitionToken: 10,
    });

    expect(result).toBe("skipped");
    expect(commitPreparedTerrain).not.toHaveBeenCalled();
  });

  it("commits prepared terrain on a successful refresh", async () => {
    const result = await handleWorldmapRefreshCommitRuntime({
      chunkKey: "48,48",
      commitPreparedTerrain: vi.fn(),
      force: true,
      onStaleDrop: vi.fn(),
      preparedTerrain: { chunkKey: "48,48" },
      refreshDecision: { shouldCommit: true, shouldDropAsStale: false },
      runImmediateCriticalManagerCatchUp: vi.fn(async () => undefined),
      projectionSyncSucceeded: true,
      transitionToken: 11,
    });

    expect(result).toBe("committed");
  });

  it("commits terrain and runs immediate critical catch-up", async () => {
    const commitPreparedTerrain = vi.fn();
    const runImmediateCriticalManagerCatchUp = vi.fn(async () => undefined);

    const result = await handleWorldmapRefreshCommitRuntime({
      chunkKey: "48,48",
      commitPreparedTerrain,
      force: true,
      onStaleDrop: vi.fn(),
      preparedTerrain: { chunkKey: "48,48" },
      refreshDecision: { shouldCommit: true, shouldDropAsStale: false },
      runImmediateCriticalManagerCatchUp,
      projectionSyncSucceeded: true,
      transitionToken: 11,
    });

    expect(result).toBe("committed");
    expect(commitPreparedTerrain).toHaveBeenCalledWith({ chunkKey: "48,48" });
    expect(runImmediateCriticalManagerCatchUp).toHaveBeenCalledWith("48,48", { force: true, transitionToken: 11 });
  });
});
