import { afterEach, describe, expect, it, vi } from "vitest";

import {
  createWorldmapChunkTransitionRuntimeState,
  resolveWorldmapChunkTransitionTimeoutRecovery,
  runWorldmapChunkTransition,
} from "./worldmap-chunk-transition-runtime";

afterEach(() => vi.useRealTimers());

describe("runWorldmapChunkTransition", () => {
  it("tracks the active promise while the transition runs and clears ownership afterward", async () => {
    const state = createWorldmapChunkTransitionRuntimeState();
    let resolveTransition!: (committed: boolean) => void;
    const transitionPromise = new Promise<boolean>((resolve) => {
      resolveTransition = resolve;
    });

    const runPromise = runWorldmapChunkTransition({
      state,
      transitionPromise,
    });

    expect(state.isTransitioning).toBe(true);
    expect(state.activePromise).not.toBeNull();
    expect(state.activePromise).not.toBe(transitionPromise);

    resolveTransition(true);

    await expect(runPromise).resolves.toBe(true);
    expect(state.isTransitioning).toBe(false);
    expect(state.activePromise).toBeNull();
  });

  it("rethrows transition failures and still clears ownership", async () => {
    const state = createWorldmapChunkTransitionRuntimeState();
    const error = new Error("transition failed");

    await expect(
      runWorldmapChunkTransition({
        state,
        transitionPromise: Promise.reject(error),
      }),
    ).rejects.toThrow("transition failed");

    expect(state.isTransitioning).toBe(false);
    expect(state.activePromise).toBeNull();
  });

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

  it("answers with the transition's own commit result", async () => {
    const state = createWorldmapChunkTransitionRuntimeState();

    const result = await runWorldmapChunkTransition({
      state,
      transitionPromise: Promise.resolve(false),
      yieldFrame: () => Promise.resolve(),
    });

    expect(result).toBe(false);
  });

  it("advances the transition token when the active transition times out", () => {
    expect(
      resolveWorldmapChunkTransitionTimeoutRecovery({
        currentTransitionToken: 7,
        timedOutTransitionToken: 7,
      }),
    ).toEqual({
      recoveryTransitionToken: 8,
      shouldInvalidateTimedOutTransition: true,
    });
  });

  it("keeps the current transition token when an older transition times out late", () => {
    expect(
      resolveWorldmapChunkTransitionTimeoutRecovery({
        currentTransitionToken: 9,
        timedOutTransitionToken: 7,
      }),
    ).toEqual({
      recoveryTransitionToken: 9,
      shouldInvalidateTimedOutTransition: false,
    });
  });
});
