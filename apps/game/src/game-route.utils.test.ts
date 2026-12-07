import { describe, expect, it } from "vitest";

import { GameOnOlderNumbersError, ShardReleaseMismatchError } from "@bibliothecadao/eternum/game-client";
import { refusalOf, resolveGameRouteView } from "./game-route.utils";
import { GraphicsBlockedError } from "./three/renderer-backend";

describe("resolveGameRouteView", () => {
  it("is ready once set up with an account, redirects while the route normalizes, and loads while reconnect converges", () => {
    for (const [phase, hasSetupResult, hasAccount, view] of [
      ["ready", true, true, "ready"],
      ["handoff_scene", true, true, "ready"],
      ["normalize_route", false, false, "redirect"],
      ["await_account", true, false, "loading"],
      ["select_world", false, true, "loading"],
    ] as const) {
      expect(resolveGameRouteView({ phase, hasSetupResult, hasAccount }), phase).toBe(view);
    }
  });

  it("returns reconnect for canonical play routes that have exhausted reconnect grace", () => {
    expect(
      resolveGameRouteView({
        phase: "reconnect_required",
        hasSetupResult: false,
        hasAccount: false,
        isReconnectRequired: true,
      }),
    ).toBe("reconnect");
  });

  it("keeps bootstrap failures separate from account recovery", () => {
    expect(resolveGameRouteView({ phase: "error", hasSetupResult: false, hasAccount: false })).toBe("error");
    expect(resolveGameRouteView({ phase: "error", hasSetupResult: true, hasAccount: true })).toBe("error");
    // A scene that did not set up leaves the loaded game standing behind the doorway; with no game there is none to keep.
    const sceneFailed = { phase: "error", sceneFailed: true } as const;
    expect(resolveGameRouteView({ ...sceneFailed, hasSetupResult: true, hasAccount: true })).toBe("ready");
    expect(resolveGameRouteView({ ...sceneFailed, hasSetupResult: false, hasAccount: false })).toBe("loading");
  });

  it("returns loading while bootstrap/account are still converging", () => {
    expect(resolveGameRouteView({ phase: "setup_game", hasSetupResult: false, hasAccount: false })).toBe("loading");
    expect(resolveGameRouteView({ phase: "setup_game", hasSetupResult: true, hasAccount: false })).toBe("loading");
    expect(resolveGameRouteView({ phase: "wait_worldmap_ready", hasSetupResult: false, hasAccount: true })).toBe(
      "loading",
    );
  });
});

describe("refusalOf", () => {
  it("names a game on older balance numbers apart from a release the client cannot read", () => {
    expect(refusalOf(new GameOnOlderNumbersError("http://shard.test", "9"))).toBe("older-numbers");
    expect(refusalOf(new ShardReleaseMismatchError("http://shard.test", "11"))).toBe("release");
    expect(refusalOf(new GraphicsBlockedError(new Error("no context")))).toBe("graphics-blocked");
    expect(refusalOf(new Error("The world did not answer"))).toBeUndefined();
  });
});
