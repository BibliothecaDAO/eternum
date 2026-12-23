import { afterEach, beforeEach, expect, it, vi } from "vitest";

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
