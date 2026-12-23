import { afterEach, describe, expect, it, vi } from "vitest";

import {
  createWorldmapChunkTransitionRuntimeState,
  runWorldmapChunkTransition,
} from "./worldmap-chunk-transition-runtime";

afterEach(() => vi.useRealTimers());

describe("runWorldmapChunkTransition", () => {
  it("commits a map whose shaders take 45 s to compile", async () => {
    vi.useFakeTimers();
    const state = createWorldmapChunkTransitionRuntimeState();
    const compiled = new Promise<boolean>((resolve) => setTimeout(() => resolve(true), 45_000));

    const committed = runWorldmapChunkTransition({ state, transitionPromise: compiled });
    await vi.advanceTimersByTimeAsync(44_000);
    expect(state.isTransitioning).toBe(true);
    await vi.advanceTimersByTimeAsync(1_000);

    await expect(committed).resolves.toBe(true);
    expect(state.isTransitioning).toBe(false);
  });
});
