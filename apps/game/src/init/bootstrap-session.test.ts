// @vitest-environment node

import { describe, expect, it, vi } from "vitest";

import { SupersededGameSyncStartError } from "@bibliothecadao/eternum/game-sync";

import { createBootstrapSession } from "./bootstrap-session";

describe("bootstrap session", () => {
  it("tracks the active selection and reports when a new world requires a reset", async () => {
    const session = createBootstrapSession<string>();
    const execute = vi.fn(async () => "ready");

    const pending = session.run({ cacheKey: "0x1:7" }, execute);

    expect(session.getCachedResult()).toBeNull();
    expect(session.getTrackedSelection()).toEqual({ cacheKey: "0x1:7" });
    expect(session.getResetReason({ cacheKey: "0x1:8" })).toBe("game-changed");
    expect(session.getResetReason({ cacheKey: "0x2:7" })).toBe("game-changed");
    expect(session.getResetReason({ cacheKey: "0x1:7" })).toBeNull();

    await expect(pending).resolves.toBe("ready");
    expect(session.getCachedResult()).toBe("ready");
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it("cleans up the previous renderer session when a new cleanup handler replaces it", () => {
    const session = createBootstrapSession<string>();
    const firstCleanup = vi.fn();
    const secondCleanup = vi.fn();

    session.replaceRendererCleanup(firstCleanup);
    session.replaceRendererCleanup(secondCleanup);

    expect(firstCleanup).toHaveBeenCalledTimes(1);

    session.reset();

    expect(secondCleanup).toHaveBeenCalledTimes(1);
    expect(session.getTrackedSelection()).toEqual({ cacheKey: null });
    expect(session.getCachedResult()).toBeNull();
  });

  it("keeps nothing of a start its player left, and lets the next one stand", async () => {
    const session = createBootstrapSession<string>();
    let finishLeft = (_result: string) => {};
    const left = session.run({ cacheKey: "0x1:7" }, () => new Promise((resolve) => (finishLeft = resolve)));

    session.reset();
    const next = session.run({ cacheKey: "0x1:7" }, async () => "next");
    finishLeft("left");

    await expect(left).rejects.toBeInstanceOf(SupersededGameSyncStartError);
    await expect(next).resolves.toBe("next");
    expect(session.getCachedResult()).toBe("next");
  });

  it("tells a start its player left from one that failed", async () => {
    const session = createBootstrapSession<string>();
    const failure = new Error("no graphics");
    await expect(session.run({ cacheKey: "0x1:7" }, () => Promise.reject(failure))).rejects.toBe(failure);

    session.clearFailure();
    let failLeft = (_error: Error) => {};
    const left = session.run({ cacheKey: "0x1:7" }, () => new Promise((_, reject) => (failLeft = reject)));
    session.reset();
    failLeft(failure);

    await expect(left).rejects.toBeInstanceOf(SupersededGameSyncStartError);
  });
});
