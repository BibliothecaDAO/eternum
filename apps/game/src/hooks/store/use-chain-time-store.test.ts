import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useChainTimeStore } from "./use-chain-time-store";

describe("useChainTimeStore", () => {
  beforeEach(() => {
    useChainTimeStore.setState({ nowMs: null });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("has no chain time before a head, and refuses to guess one", () => {
    expect(useChainTimeStore.getState().nowMs).toBeNull();
    expect(() => useChainTimeStore.getState().getNowMs()).toThrow("Chain time is not known yet");
  });

  it("runs on the newest head, so a pre-confirmed head moves it at once", () => {
    const store = useChainTimeStore.getState();
    store.anchor({ timestamp: 1_000_000, source: "herald-head" });
    store.setHeartbeat({ timestamp: 1_002_000, source: "herald-clock" });

    expect(useChainTimeStore.getState().getNowMs()).toBe(1_002_000);
    expect(useChainTimeStore.getState().getNowSeconds()).toBe(1_002);
  });

  it("never moves back when the confirmed head behind a pre-confirmed one arrives", () => {
    const store = useChainTimeStore.getState();
    store.anchor({ timestamp: 1_000_000, source: "herald-head" });
    store.setHeartbeat({ timestamp: 1_003_000, source: "herald-clock" });
    store.setHeartbeat({ timestamp: 1_002_000, source: "herald-head" });

    expect(useChainTimeStore.getState().getNowMs()).toBe(1_003_000);
  });

  it("holds between heads while local time passes", () => {
    vi.useFakeTimers();
    useChainTimeStore.getState().anchor({ timestamp: 1_000_000, source: "herald-head" });
    vi.advanceTimersByTime(5_000);

    expect(useChainTimeStore.getState().getNowMs()).toBe(1_000_000);
  });

  it("anchors a new game at its first confirmed head, even behind the previous game's time", () => {
    const store = useChainTimeStore.getState();
    store.anchor({ timestamp: 2_000_000, source: "herald-head" });
    store.anchor({ timestamp: 1_000_000, source: "herald-head" });

    expect(useChainTimeStore.getState().getNowMs()).toBe(1_000_000);
  });

  it("tells its readers only when the time moves", () => {
    const store = useChainTimeStore.getState();
    store.anchor({ timestamp: 1_000_000, source: "herald-head" });
    const listener = vi.fn();
    const unsubscribe = useChainTimeStore.subscribe(listener);
    store.setHeartbeat({ timestamp: 1_000_000, source: "herald-clock" });
    store.setHeartbeat({ timestamp: 999_000, source: "herald-head" });
    store.setHeartbeat({ timestamp: 1_001_000, source: "herald-clock" });
    unsubscribe();

    expect(listener).toHaveBeenCalledTimes(1);
  });
});
