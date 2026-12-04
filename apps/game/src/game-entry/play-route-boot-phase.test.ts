import { describe, expect, it, vi } from "vitest";

vi.mock("@/hooks/context/identity-session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/context/identity-session")>()),
  useIdentitySession: () => ({ status: "anonymous" }),
}));

import { startWorldmapEntryReadiness } from "@/three/scenes/worldmap-entry-readiness";

import { resolveBootPhase } from "./play-route-boot";
import { getCurrentPlayRouteBootToken, usePlayRouteReadinessStore } from "./play-route-readiness-store";

const phaseAt = (resumeScene: "hex" | null, prepare: (token: number) => void) => {
  prepare(usePlayRouteReadinessStore.getState().startBoot());
  return resolveBootPhase({
    bootstrapError: null,
    bootstrapStatus: "ready",
    hasResolvedAccount: true,
    isReconnectRequired: false,
    isSpectator: false,
    readiness: usePlayRouteReadinessStore.getState(),
    resolvedRequest: { entryMode: "player", resumeScene } as never,
  });
};

describe("a scene the entry waits on that does not set up", () => {
  it("ends the handoff to the realm view in the error state instead of waiting on", () => {
    const failed = phaseAt("hex", (token) => {
      const readiness = usePlayRouteReadinessStore.getState();
      readiness.markWorldmapReady(token);
      readiness.markSceneFailed(token, "hex", new Error("The realm view did not open."));
    });
    expect(failed).toBe("error");
    expect(phaseAt("hex", (token) => usePlayRouteReadinessStore.getState().markWorldmapReady(token))).toBe(
      "handoff_scene",
    );
  });

  it("ends the wait for the world map the same way", () => {
    expect(
      phaseAt(null, (token) => usePlayRouteReadinessStore.getState().markSceneFailed(token, "map", new Error("x"))),
    ).toBe("error");
  });

  it("goes on to the realm view alone when the player opens it after the map could not be drawn", () => {
    const mapFailed = (token: number) =>
      usePlayRouteReadinessStore.getState().markSceneFailed(token, "map", new Error("The world map did not open."));
    // The boot was on the map itself (a reload there): no hand-off was asked for, and the realm still opens.
    for (const resumeScene of ["hex", null] as const) {
      const opening = phaseAt(resumeScene, (token) => {
        mapFailed(token);
        usePlayRouteReadinessStore.getState().openRealmWithoutMap(token);
      });
      expect(opening).toBe("handoff_scene");
      const opened = phaseAt(resumeScene, (token) => {
        mapFailed(token);
        usePlayRouteReadinessStore.getState().openRealmWithoutMap(token);
        usePlayRouteReadinessStore.getState().markHexReady(token);
      });
      expect(opened).toBe("ready");
    }
    // The realm view failing too ends there: nothing is left to open.
    const both = phaseAt("hex", (token) => {
      mapFailed(token);
      usePlayRouteReadinessStore.getState().openRealmWithoutMap(token);
      usePlayRouteReadinessStore.getState().markSceneFailed(token, "hex", new Error("The realm view did not open."));
    });
    expect(both).toBe("error");
  });

  it("forgets that the map could not be drawn once the map opens", () => {
    const token = usePlayRouteReadinessStore.getState().startBoot();
    usePlayRouteReadinessStore.getState().markSceneFailed(token, "map", new Error("The world map did not open."));
    usePlayRouteReadinessStore.getState().markWorldmapReady(token);
    expect(usePlayRouteReadinessStore.getState().sceneFailure).toBeNull();
  });

  it("leaves a game that finished booting as it is, and ignores a failure from an earlier boot", () => {
    const later = phaseAt("hex", (token) => {
      const readiness = usePlayRouteReadinessStore.getState();
      readiness.markWorldmapReady(token);
      readiness.markHexReady(token);
      readiness.markSceneFailed(token, "map", new Error("The world map did not open."));
    });
    expect(later).toBe("ready");
    const stale = phaseAt("hex", (token) => {
      const readiness = usePlayRouteReadinessStore.getState();
      readiness.markWorldmapReady(token);
      readiness.markSceneFailed(token - 1, "hex", new Error("The realm view did not open."));
    });
    expect(stale).toBe("handoff_scene");
  });
});

describe("a world map whose first pass does not finish", () => {
  const mapPhase = () =>
    resolveBootPhase({
      bootstrapError: null,
      bootstrapStatus: "ready",
      hasResolvedAccount: true,
      isReconnectRequired: false,
      isSpectator: false,
      readiness: usePlayRouteReadinessStore.getState(),
      resolvedRequest: { entryMode: "player", resumeScene: null } as never,
    });

  const enterMap = (commitCriticalPass: () => Promise<void>) => {
    const readiness = usePlayRouteReadinessStore.getState();
    const bootToken = readiness.startBoot();
    return startWorldmapEntryReadiness({
      bootToken,
      commitCriticalPass,
      isCurrent: () => bootToken === getCurrentPlayRouteBootToken(),
      markCriticalPassReady: readiness.markWorldmapReady,
      markWorldmapConverged: readiness.markWorldmapConverged,
      requiresAmbientConvergence: false,
      reportAmbientConvergenceError: vi.fn(),
      waitForAmbientConvergence: async () => {},
    });
  };

  it("ends the wait in the error state when the pass throws", async () => {
    await expect(
      enterMap(async () => {
        throw new Error("a structure could not be placed");
      }),
    ).rejects.toThrow("a structure could not be placed");
    expect(mapPhase()).toBe("error");
    expect(usePlayRouteReadinessStore.getState().sceneFailure?.scene).toBe("map");
  });

  it("ends the wait in the error state when the pass never settles", async () => {
    vi.useFakeTimers();
    try {
      const entering = enterMap(() => new Promise<void>(() => {}));
      const failed = expect(entering).rejects.toThrow("did not end");
      await vi.advanceTimersByTimeAsync(60_000);
      expect(mapPhase()).toBe("wait_worldmap_ready");
      await vi.advanceTimersByTimeAsync(60_000);
      await failed;
      expect(mapPhase()).toBe("error");
      expect(usePlayRouteReadinessStore.getState().sceneFailure?.scene).toBe("map");
    } finally {
      vi.useRealTimers();
    }
  });

  it("enters once shown when the pass was held past the limit by a hidden page", async () => {
    vi.useFakeTimers();
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    try {
      let finishPass = () => {};
      const entering = enterMap(() => new Promise<void>((resolve) => (finishPass = resolve)));
      await vi.advanceTimersByTimeAsync(300_000);
      expect(mapPhase()).toBe("wait_worldmap_ready");
      hidden.mockReturnValue(false);
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(1_000);
      finishPass();
      await entering;
      expect(mapPhase()).toBe("ready");
      expect(usePlayRouteReadinessStore.getState().sceneFailure).toBeNull();
    } finally {
      hidden.mockRestore();
      vi.useRealTimers();
    }
  });

  it("does not count the time the page is hidden, when the pass cannot move", async () => {
    vi.useFakeTimers();
    const hidden = vi.spyOn(document, "hidden", "get");
    const showPage = (shown: boolean) => {
      hidden.mockReturnValue(!shown);
      document.dispatchEvent(new Event("visibilitychange"));
    };
    try {
      const entering = enterMap(() => new Promise<void>(() => {}));
      const failed = expect(entering).rejects.toThrow("did not end");
      await vi.advanceTimersByTimeAsync(60_000);
      showPage(false);
      await vi.advanceTimersByTimeAsync(600_000);
      expect(mapPhase()).toBe("wait_worldmap_ready");
      showPage(true);
      showPage(true);
      await vi.advanceTimersByTimeAsync(59_000);
      expect(mapPhase()).toBe("wait_worldmap_ready");
      await vi.advanceTimersByTimeAsync(1_000);
      await failed;
      expect(mapPhase()).toBe("error");
    } finally {
      hidden.mockRestore();
      vi.useRealTimers();
    }
  });
});
