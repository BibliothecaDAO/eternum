import { describe, expect, it } from "vitest";

import { GameOnOlderNumbersError, ShardReleaseMismatchError } from "@bibliothecadao/eternum/game-client";
import { refusalOf, resolveGameRouteView } from "./game-route.utils";
import { GraphicsBlockedError } from "./three/renderer-backend";

describe("resolveGameRouteView", () => {
  it("returns ready when setup and account are available", () => {
    expect(resolveGameRouteView({ phase: "ready", hasSetupResult: true, hasAccount: true })).toBe("ready");
    expect(resolveGameRouteView({ phase: "handoff_scene", hasSetupResult: true, hasAccount: true })).toBe("ready");
  });

  it("returns redirect while the play route is still being normalized", () => {
    expect(resolveGameRouteView({ phase: "normalize_route", hasSetupResult: false, hasAccount: false })).toBe(
      "redirect",
    );
  });

  it("keeps canonical play routes loading while reconnect is still converging", () => {
    expect(resolveGameRouteView({ phase: "await_account", hasSetupResult: true, hasAccount: false })).toBe("loading");
    expect(resolveGameRouteView({ phase: "select_world", hasSetupResult: false, hasAccount: true })).toBe("loading");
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
