import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { FrameBudgetWorkQueue } from "../frame-budget-work-queue";
import { runWorldmapCriticalManagerCatchUp } from "./worldmap-critical-manager-catchup-runtime";

const CHUNK_TIMEOUT_MS = 12_000;
const after = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("lets a model load take longer than the chunk timeout without reporting the manager stalled", async () => {
  const recover = vi.fn();
  const modelsLoaded = after(20_000);
  const failures = runWorldmapCriticalManagerCatchUp({
    managers: [
      { label: "structure", prewarm: () => modelsLoaded, run: () => modelsLoaded.then(() => after(100)), recover },
    ],
    timeoutMs: CHUNK_TIMEOUT_MS,
  });

  await vi.advanceTimersByTimeAsync(20_100);

  await expect(failures).resolves.toEqual([]);
  expect(recover).not.toHaveBeenCalled();
});

const catchUpBeforeFrame = async () => {
  const queue = new FrameBudgetWorkQueue();
  queue.setHeld(true);
  const recover = vi.fn();
  const commit = vi.fn(() => {});
  const catching = runWorldmapCriticalManagerCatchUp({
    managers: ["army", "structure"].map((label) => ({
      label,
      prewarm: async () => {},
      run: () => queue.schedule("critical", commit),
      recover,
    })),
    timeoutMs: CHUNK_TIMEOUT_MS,
  });
  await vi.advanceTimersByTimeAsync(0);
  return { queue, catching, commit, recover };
};

it("finishes both manager waits when leaving the map before their frame", async () => {
  const { queue, catching, commit, recover } = await catchUpBeforeFrame();
  queue.dispose();
  await vi.advanceTimersByTimeAsync(0);
  expect(vi.getTimerCount()).toBe(0);
  await expect(catching).resolves.toEqual([]);
  expect(commit).not.toHaveBeenCalled();
  expect(recover).not.toHaveBeenCalled();
});

it("still recovers both managers if a live map stalls", async () => {
  const { queue, catching, recover } = await catchUpBeforeFrame();
  await vi.advanceTimersByTimeAsync(CHUNK_TIMEOUT_MS);
  expect((await catching).map(({ label }) => label)).toEqual(["army", "structure"]);
  expect(recover).toHaveBeenCalledTimes(2);
  queue.dispose();
});
