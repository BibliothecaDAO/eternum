import { describe, expect, it } from "vitest";

import { DOORWAY_WORDS } from "@/ui/design-system/kit/words";

import { doorwayView } from "./doorway-view";

const track = (view: ReturnType<typeof doorwayView>) =>
  view.steps.map(({ step, state }) => `${step}:${state}`).join(" ");

describe("the doorway", () => {
  it("walks a player from the account through founding the realm on the entry side", () => {
    const entry = (phase: Parameters<typeof doorwayView>[0]["phase"]) =>
      doorwayView({ source: "entry", phase: phase as never, audience: "player", signedIn: true });
    expect(track(entry("loading"))).toBe("account:running realm:waiting map:waiting play:waiting");
    expect(track(entry("settlement"))).toBe("account:done realm:running map:waiting play:waiting");
    expect(track(entry("settlement-waiting"))).toBe("account:done realm:running map:waiting play:waiting");
    expect(entry("settlement-waiting").blocker).toEqual({ kind: "waiting", for: "settlement" });
    expect(track(entry("ready"))).toBe("account:done realm:done map:running play:waiting");
  });

  it("carries on across the navigation on the game's side, the map booting and then play", () => {
    const boot = (phase: Parameters<typeof doorwayView>[0]["phase"]) =>
      doorwayView({ source: "boot", phase: phase as never, audience: "player" });
    expect(track(boot("await_account"))).toBe("account:running realm:waiting map:waiting play:waiting");
    for (const phase of ["select_world", "setup_game", "initial_sync", "seed_entry_state", "init_renderer"] as const) {
      expect(track(boot(phase))).toBe("account:done realm:done map:running play:waiting");
    }
    expect(track(boot("wait_worldmap_ready"))).toBe("account:done realm:done map:running play:waiting");
    expect(track(boot("handoff_scene"))).toBe("account:done realm:done map:done play:running");
    expect(track(boot("ready"))).toBe("account:done realm:done map:done play:done");
    expect(boot("ready").blocker).toBeNull();
  });

  it("offers a retry on the step that stopped moving, named by what it does, and keeps any blocker already shown", () => {
    const stalledBoot = (phase: Parameters<typeof doorwayView>[0]["phase"]) =>
      doorwayView({ source: "boot", phase: phase as never, audience: "player", stalled: true });
    expect(stalledBoot("await_account").blocker).toEqual({
      kind: "retry",
      line: DOORWAY_WORDS.tooLong(DOORWAY_WORDS.account),
    });
    expect(stalledBoot("initial_sync").blocker).toEqual({
      kind: "retry",
      line: DOORWAY_WORDS.tooLong(DOORWAY_WORDS.map),
    });
    expect(track(stalledBoot("initial_sync"))).toBe("account:done realm:done map:running play:waiting");
    expect(stalledBoot("handoff_scene").blocker).toEqual({
      kind: "retry",
      line: DOORWAY_WORDS.tooLong(DOORWAY_WORDS.play),
    });
    expect(stalledBoot("ready").blocker).toBeNull();
    expect(stalledBoot("reconnect_required").blocker).toEqual({ kind: "sign-in" });
    expect(
      doorwayView({ source: "entry", phase: "loading", audience: "player", signedIn: true, stalled: true }).blocker,
    ).toEqual({ kind: "retry", line: DOORWAY_WORDS.tooLong(DOORWAY_WORDS.account) });
    expect(
      doorwayView({ source: "entry", phase: "settlement-waiting", audience: "player", signedIn: true, stalled: true })
        .blocker,
    ).toEqual({ kind: "waiting", for: "settlement" });
  });

  it("walks a spectator only through the map and play", () => {
    expect(track(doorwayView({ source: "entry", phase: "loading", audience: "spectator", signedIn: false }))).toBe(
      "map:running play:waiting",
    );
    expect(track(doorwayView({ source: "boot", phase: "await_account", audience: "spectator" }))).toBe(
      "map:running play:waiting",
    );
    expect(track(doorwayView({ source: "boot", phase: "handoff_scene", audience: "spectator" }))).toBe(
      "map:done play:running",
    );
  });

  it("holds for a sign-in, or for a calm retry worded by the failure owner when the world did not open", () => {
    expect(doorwayView({ source: "entry", phase: "account", audience: "player", signedIn: false }).blocker).toEqual({
      kind: "sign-in",
    });
    expect(doorwayView({ source: "entry", phase: "account", audience: "player", signedIn: true }).blocker).toBeNull();
    expect(doorwayView({ source: "boot", phase: "reconnect_required", audience: "player" }).blocker?.kind).toBe(
      "sign-in",
    );
    const unset = "Your account could not be set up.";
    expect(
      doorwayView({ source: "boot", phase: "reconnect_required", audience: "player", accountError: unset }).blocker,
    ).toEqual({ kind: "retry", line: unset });
    // A service that did not answer ends the boot in its error state: the doorway shows Try again, never an endless
    // track.
    const failed = doorwayView({ source: "boot", phase: "error", audience: "player" });
    expect(failed.blocker).toEqual({ kind: "retry", line: "World unavailable." });
    expect(doorwayView({ source: "entry", phase: "error", audience: "player", signedIn: true }).blocker?.kind).toBe(
      "retry",
    );
  });

  it("says the map could not be drawn when it is the map that failed, and offers the realm when there is one", () => {
    const boot = { source: "boot", phase: "error", audience: "player" } as const;
    const withRealm = doorwayView({ ...boot, failedScene: "map", realmCanOpen: true });
    expect(withRealm.blocker).toEqual({ kind: "retry", line: "Could not load the map.", openRealm: true });
    expect(withRealm.steps.find(({ state }) => state === "running")?.step).toBe("map");
    // No realm to open (a spectator, or a player whose realm is not known yet): the same true line, Try again only.
    expect(doorwayView({ ...boot, failedScene: "map" }).blocker).toEqual({
      kind: "retry",
      line: "Could not load the map.",
    });
    // The realm view's own failure stands at the play step and offers no way round it.
    const realmFailed = doorwayView({ ...boot, failedScene: "hex", realmCanOpen: true });
    expect(realmFailed.blocker).toEqual({ kind: "retry", line: "Could not load the Realm." });
    expect(realmFailed.steps.find(({ state }) => state === "running")?.step).toBe("play");
  });

  it("offers Devices as the step when the account has reached its device limit", () => {
    const view = doorwayView({
      source: "boot",
      phase: "reconnect_required",
      audience: "player",
      accountError: "Signed in on 8 devices (max).",
    });
    expect(view.blocker).toEqual({ kind: "devices" });
  });

  it("holds on the realm step with a retry when founding the realm failed", () => {
    const view = doorwayView({
      source: "entry",
      phase: "settlement",
      audience: "player",
      signedIn: true,
      foundingFailed: true,
    });
    expect(track(view)).toBe("account:done realm:running map:waiting play:waiting");
    expect(view.blocker).toEqual({ kind: "retry", line: "World unavailable." });
  });

  it("fills one bar across the track, the map's span following its model loads", () => {
    const boot = (phase: Parameters<typeof doorwayView>[0]["phase"], modelShare?: number) =>
      doorwayView({ source: "boot", phase: phase as never, audience: "player", modelShare }).percent;
    expect(doorwayView({ source: "entry", phase: "loading", audience: "player", signedIn: true }).percent).toBe(0);
    expect(doorwayView({ source: "entry", phase: "settlement", audience: "player", signedIn: true }).percent).toBe(10);
    expect(boot("select_world")).toBe(25);
    expect(boot("wait_worldmap_ready", 0)).toBe(46);
    expect(boot("wait_worldmap_ready", 0.5)).toBe(71);
    expect(boot("wait_worldmap_ready", 1)).toBe(95);
    expect(boot("handoff_scene")).toBe(95);
    expect(boot("ready")).toBe(100);
    // A spectator's bar is the map and play alone.
    expect(
      doorwayView({ source: "boot", phase: "wait_worldmap_ready", audience: "spectator", modelShare: 1 }).percent,
    ).toBe(93);
  });

  it("holds the boot doorway with a waiting blocker when the game has not started yet, yielding to ended or refused", () => {
    expect(doorwayView({ source: "boot", phase: "select_world", audience: "player", waiting: true }).blocker).toEqual({
      kind: "waiting",
      for: "main",
    });
    expect(
      doorwayView({ source: "boot", phase: "select_world", audience: "player", ended: true, waiting: true }).blocker,
    ).toBeNull();
    expect(
      doorwayView({ source: "boot", phase: "select_world", audience: "player", ended: true, waiting: true }).spectating,
    ).toBe("results");
    expect(
      doorwayView({ source: "boot", phase: "select_world", audience: "player", refused: "release", waiting: true })
        .blocker?.kind,
    ).toBe("refused");
    const endedEntry = doorwayView({
      source: "entry",
      phase: "settlement-waiting",
      audience: "player",
      signedIn: true,
      ended: true,
    });
    expect(endedEntry.blocker).toBeNull();
    expect(endedEntry.spectating).toBe("results");
  });
});
