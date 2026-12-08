import { afterEach, describe, expect, it, vi } from "vitest";

import { settleWorldmapAsyncStage } from "./worldmap-async-timeout";

describe("settleWorldmapAsyncStage", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("reports a timed out stage when the promise never settles", async () => {
    vi.useFakeTimers();

    const onTimeout = vi.fn();
    const stalledPromise = new Promise<string>(() => {});
    const resultPromise = settleWorldmapAsyncStage({
      label: "projection_sync",
      promise: stalledPromise,
      timeoutMs: 25,
      onTimeout,
    });

    await vi.advanceTimersByTimeAsync(25);

    await expect(resultPromise).resolves.toEqual({
      status: "timed_out",
    });
    expect(onTimeout).toHaveBeenCalledWith({
      label: "projection_sync",
      timeoutMs: 25,
    });
  });

  it("returns the value of a promise that settles in time, and with no timeout waits however long it takes", async () => {
    vi.useFakeTimers();
    const late = new Promise<string>((resolve) => setTimeout(() => resolve("ready"), 60_000));
    const inTime = settleWorldmapAsyncStage({
      label: "projection_sync",
      promise: Promise.resolve("ok"),
      timeoutMs: 25,
    });
    const untimed = settleWorldmapAsyncStage({ label: "asset_prewarm", promise: late, timeoutMs: 0 });

    await vi.advanceTimersByTimeAsync(60_000);

    await expect(inTime).resolves.toEqual({ status: "resolved", value: "ok" });
    await expect(untimed).resolves.toEqual({ status: "resolved", value: "ready" });
  });
});
