import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { STEP_SETS } from "./client-playtest/steps.mjs";
import { readFileSync } from "node:fs";
import { STAGING_ORIGIN } from "../src/config/app-address";
import { appIdentity, appIdentityHtml } from "../build/app-identity-html";
import {
  allocateRunDirectory,
  buildRunUrl,
  finish,
  readPlaytestOptions,
  refuseALabOnProduction,
} from "./run-client-playtest.mjs";

describe("a lab list on a deployed origin", () => {
  const source = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const servedBy = (devEnvironment) => async () =>
    appIdentityHtml(appIdentity(devEnvironment)).transformIndexHtml.handler(source);
  const origin = { baseUrl: "https://example.test", clientAtOrigin: false, stepSet: "lab-actions" };

  it("is refused where the build is production, naming the dev origin to play it on", async () => {
    await expect(refuseALabOnProduction(origin, servedBy(false))).rejects.toThrow(STAGING_ORIGIN);
    await expect(refuseALabOnProduction(origin, servedBy(true))).resolves.toBeUndefined();
  });

  it("plays this checkout's own build at the origin, and a live game's list, without reading the origin", async () => {
    const unread = () => Promise.reject(new Error("the origin was read"));
    await expect(refuseALabOnProduction({ ...origin, clientAtOrigin: true }, unread)).resolves.toBeUndefined();
    await expect(refuseALabOnProduction({ ...origin, stepSet: "spectator" }, unread)).resolves.toBeUndefined();
  });
});

describe("allocateRunDirectory", () => {
  it("gives every invocation a new directory and never writes into an existing one", () => {
    const root = mkdtempSync(join(tmpdir(), "playtest-root-"));
    const first = allocateRunDirectory(root, "spectator", new Date("2026-10-14T18:00:00.000Z"));
    writeFileSync(join(first, "summary.json"), "{}");
    const second = allocateRunDirectory(root, "spectator", new Date("2026-10-14T18:05:00.000Z"));

    expect(second).not.toBe(first);
    expect(readdirSync(first)).toEqual(["summary.json"]);
    expect(() => allocateRunDirectory(root, "spectator", new Date("2026-10-14T18:00:00.000Z"))).toThrow(/EEXIST/);
    rmSync(root, { recursive: true });
  });
});

describe("readPlaytestOptions", () => {
  it("waits for no sign-in code inside a flow job, with or without the flag", () => {
    const signedInOnly = (argv, env) => readPlaytestOptions(argv, "/", env).signedInOnly;
    expect(signedInOnly([], { FLOW_JOB: "1" })).toBe(true);
    expect(signedInOnly(["--signed-in-only"], {})).toBe(true);
    expect(signedInOnly([], {})).toBe(false);
  });

  it("shapes the page's link only when --network names its bandwidth and round trip", () => {
    expect(readPlaytestOptions([]).network).toBeNull();
    expect(readPlaytestOptions(["--network", "20,80"]).network).toEqual({ downMbps: 20, roundTripMs: 80 });
    expect(readPlaytestOptions(["--network", "1.5,300"]).network).toEqual({ downMbps: 1.5, roundTripMs: 300 });
    expect(() => readPlaytestOptions(["--network", "fast"])).toThrow(/--network takes <down Mbit\/s>,<round trip ms>/);
  });

  it("drives a browser already running at --cdp, refusing what only a browser it launches can set", () => {
    expect(readPlaytestOptions([]).cdpUrl).toBeNull();
    expect(readPlaytestOptions(["--cdp", "http://127.0.0.1:9400"]).cdpUrl).toBe("http://127.0.0.1:9400");
    expect(readPlaytestOptions([], undefined, { PLAYTEST_CDP: "http://127.0.0.1:9401" }).cdpUrl).toBe(
      "http://127.0.0.1:9401",
    );
    for (const launchOnly of [["--gpu", "low-power"], ["--headed"]]) {
      expect(() => readPlaytestOptions(["--cdp", "http://127.0.0.1:9400", ...launchOnly])).toThrow(
        /--cdp drives a browser already running/,
      );
    }
  });

  it("draws at a device pixel ratio of 1 unless --device-scale names another, a zoomed-out page's below one included", () => {
    expect(readPlaytestOptions([]).deviceScale).toBe(1);
    expect(readPlaytestOptions(["--device-scale", "2"]).deviceScale).toBe(2);
    expect(readPlaytestOptions(["--device-scale", "0.3125"]).deviceScale).toBe(0.3125);
    expect(() => readPlaytestOptions(["--device-scale", "0"])).toThrow("--device-scale must be a number above 0");
  });

  it("seeds a spectator's page with a saved storage file, taken from where the command was run", () => {
    expect(readPlaytestOptions(["--storage-state", "quality.json"], "/work").storageState).toBe("/work/quality.json");
  });

  it("plays at 1920 by 1080 unless --viewport names another size", () => {
    expect(readPlaytestOptions([]).viewport).toEqual({ width: 1920, height: 1080 });
    expect(readPlaytestOptions(["--viewport", "1280x800"]).viewport).toEqual({ width: 1280, height: 800 });
  });

  it("reads a spectator run with its defaults, paths taken from where the command was run", () => {
    expect(readPlaytestOptions(["--out", "runs", "--iterations", "2"], "/work")).toMatchObject({
      baseUrl: null,
      iterations: 2,
      outRoot: "/work/runs",
      player: null,
      rendererModes: ["webgpu-auto", "webgpu-force-webgl"],
    });
  });

  it("draws on the machine's default GPU unless --gpu low-power asks for its integrated one", () => {
    expect(readPlaytestOptions([]).gpu).toBe("default");
    expect(readPlaytestOptions(["--gpu", "low-power"]).gpu).toBe("low-power");
    expect(() => readPlaytestOptions(["--gpu", "integrated"])).toThrow(
      '--gpu takes default or low-power, not "integrated"',
    );
  });

  it("serves heavier models from a directory taken from where the command was run, never to a player", () => {
    expect(readPlaytestOptions(["--model-override", "heavier"], "/work").modelOverride).toBe("/work/heavier");
    expect(readPlaytestOptions([]).modelOverride).toBe(null);
    expect(() => readPlaytestOptions(["--model-override", "heavier", "--player", "a@b.c"])).toThrow(
      "--model-override serves a spectator's or a lab game's models: run it without --player",
    );
  });

  it("profiles only the steps named in --profile-steps", () => {
    expect(readPlaytestOptions([]).profileSteps).toEqual([]);
    expect(readPlaytestOptions(["--profile-steps", "map-idle,pan"]).profileSteps).toEqual(["map-idle", "pan"]);
  });

  it("reads a player run as the email the player signs in with", () => {
    expect(readPlaytestOptions(["--player", "player+lane@mail.com"]).player).toBe("player+lane@mail.com");
  });

  it("plays a second account beside the player only for a step list that has one", () => {
    const two = ["--steps", "s1-rehearsal", "--player", "host@mail.com"];
    expect(
      readPlaytestOptions([...two, "--ally", "friend@mail.com", "--ally-storage-state", "f.json"], "/work"),
    ).toMatchObject({
      player: "host@mail.com",
      ally: "friend@mail.com",
      allyStorageState: "/work/f.json",
    });
    expect(() => readPlaytestOptions(two)).toThrow("--steps s1-rehearsal plays two players: pass --ally");
    expect(() => readPlaytestOptions(["--player", "a@b.c", "--ally", "d@e.f"])).toThrow(
      "--steps player plays one player: run it without --ally",
    );
    expect(() => readPlaytestOptions([...two, "--ally", "host@mail.com"])).toThrow(
      "--ally is a second account, not the --player",
    );
    expect(() => readPlaytestOptions(["--steps", "s1-rehearsal", "--ally", "d@e.f"])).toThrow(
      "--ally plays beside --player",
    );
    expect(() => readPlaytestOptions([...two, "--ally-storage-state", "f.json"])).toThrow(
      "--ally-storage-state requires --ally",
    );
  });

  it("sends from the wallet only for the step list that sends, held at the network with --send-held", () => {
    const wallet = ["--steps", "s1-wallet-send", "--player", "a@b.c", "--passkeys", "keys.json"];
    expect(readPlaytestOptions([...wallet, "--send", "LORDS:1:0x1a2b", "--send-held"]).send).toEqual({
      token: "LORDS",
      amount: "1",
      to: "0x1a2b",
      held: true,
    });
    expect(readPlaytestOptions([...wallet, "--send", "STRK:0.5:0x1a2b"]).send).toEqual({
      token: "STRK",
      amount: "0.5",
      to: "0x1a2b",
      held: false,
    });
    expect(readPlaytestOptions(["--player", "a@b.c"]).send).toBeNull();
    expect(readPlaytestOptions(["--steps", "lab-actions"]).send).toBeNull();
    expect(() => readPlaytestOptions(["--steps", "lab-actions", "--send", "LORDS:1:0x1a2b"])).toThrow(
      "--steps lab-actions sends nothing: run it without --send",
    );
    expect(() => readPlaytestOptions(wallet)).toThrow("--steps s1-wallet-send sends: pass --send");
    expect(() => readPlaytestOptions(["--player", "a@b.c", "--send", "LORDS:1:0x1a2b"])).toThrow(
      "--steps player sends nothing: run it without --send",
    );
    expect(() => readPlaytestOptions([...wallet, "--send", "1 LORDS to 0x1a2b"])).toThrow(
      '--send takes <token>:<amount>:<address>, not "1 LORDS to 0x1a2b"',
    );
    expect(() => readPlaytestOptions([...wallet, "--send-held"])).toThrow("--send-held holds a --send: pass --send");
    expect(() =>
      readPlaytestOptions(["--steps", "s1-wallet-send", "--player", "a@b.c", "--send", "LORDS:1:0x1a2b"]),
    ).toThrow("--send signs with the player's passkey: pass --passkeys");
  });

  it("refuses options that cannot describe a run", () => {
    expect(() => readPlaytestOptions(["--iterations", "0"])).toThrow("--iterations must be an integer of at least 1");
    expect(() => readPlaytestOptions(["--iterations", "two"])).toThrow("--iterations must be an integer of at least 1");
    expect(() => readPlaytestOptions(["--renderer-modes", "webgl"])).toThrow(/--renderer-modes takes/);
    expect(() => readPlaytestOptions(["--renderer-modes", ","])).toThrow(/--renderer-modes takes/);
    expect(() => readPlaytestOptions(["--viewport", "1440"])).toThrow(/--viewport takes <width>x<height>/);
    // The refusal names every step list the runner can play, as STEP_SETS lists them: a list added there is named here.
    const refusal = (() => {
      try {
        readPlaytestOptions(["--steps", "burst"]);
      } catch (error) {
        return error.message;
      }
      return null;
    })();
    expect(refusal).toMatch(/^--steps takes .*, not "burst"$/);
    const named = refusal.slice("--steps takes ".length, refusal.lastIndexOf(", not ")).split(", ");
    expect(named).toEqual(Object.keys(STEP_SETS));
    expect(named).toEqual(
      expect.arrayContaining(["blitz-plates", "blitz-plates-player", "frontier-plates", "frontier-plates-player"]),
    );
    expect(() => readPlaytestOptions(["--player", ".context/playtest-profiles/clientlane"])).toThrow(
      '--player takes an email, not ".context/playtest-profiles/clientlane"',
    );
  });
});

describe("the app a run plays in", () => {
  it("plays the web unless asked for a store app's or the installed web app's, and refuses any other", () => {
    expect(readPlaytestOptions([]).channel).toBe("web");
    expect(readPlaytestOptions(["--channel", "play"]).channel).toBe("play");
    expect(readPlaytestOptions(["--channel", "app-store"]).channel).toBe("app-store");
    expect(readPlaytestOptions(["--channel", "pwa"]).channel).toBe("pwa");
    expect(() => readPlaytestOptions(["--channel", "ios"])).toThrow(
      '--channel takes web, play, app-store, pwa, not "ios"',
    );
  });

  it("opens the run's page as the Android app launches the site, and every other channel's as it is", () => {
    const open = (channel) =>
      new URL(
        buildRunUrl({
          baseUrl: "https://127.0.0.1:4173",
          channel,
          game: { chainId: "0xa1", gameId: 16 },
          player: "a@b.c",
          rendererMode: "webgpu-auto",
          stepSet: "player",
        }),
      ).searchParams;
    expect(open("play").get("channel")).toBe("play");
    expect(open("app-store").get("channel")).toBeNull();
    expect(open("web").get("channel")).toBeNull();
  });
});

describe("the page a run opens", () => {
  const game = { chainId: "0xa1", gameId: 16 };
  const devOf = (stepSet, player = null) =>
    new URL(
      buildRunUrl({ baseUrl: "https://127.0.0.1:4173", game, player, rendererMode: "webgpu-auto", stepSet }),
    ).searchParams.get("dev");

  // Variants that play the same world-reading steps need the same instrumentation, whatever fixture they open.
  const worldSteps = new Set(
    [
      "blitz-plates",
      "blitz-plates-player",
      "frontier-plates",
      "frontier-plates-player",
      "lab-hover-zoom",
      "lab-high-ground",
      // Ground contact reads the rendered building geometry and terrain through window.__gameRenderer.
      "lab-realm-height",
      "lab-visit",
      // Its Leave is judged as the visit's is: the player's own realm board, read off the drawn world.
      "lab-far-place",
      "lab-ambush",
      "frame-census",
      ...Object.keys(STEP_SETS).filter((name) => name.startsWith("lab-army-skins-")),
    ].map((name) => STEP_SETS[name].steps),
  );
  const worldLists = Object.keys(STEP_SETS).filter((name) => worldSteps.has(STEP_SETS[name].steps));

  it("keeps the dev overlays off for every spectator list that needs no dev tools", () => {
    const ordinary = Object.keys(STEP_SETS).filter(
      (stepSet) => !stepSet.endsWith("frozen-sun") && !worldLists.includes(stepSet),
    );
    expect(ordinary).toContain("blitz-still-map");
    for (const stepSet of ordinary) expect([stepSet, devOf(stepSet)]).toEqual([stepSet, "0"]);
  });

  it("turns them on for the lists that hold the sun through the dev tools, and for the lists that read the world", () => {
    expect(devOf("still-map-frozen-sun")).toBe("1");
    expect(devOf("blitz-still-map-frozen-sun")).toBe("1");
    // The page then reports its world (window.__gameRenderer): labels and lit tiles are measured against what is drawn.
    for (const stepSet of worldLists) expect([stepSet, devOf(stepSet)]).toEqual([stepSet, "1"]);
    // A seated player's plates as well: the home page sets them, and the page keeps them into the game.
    expect(devOf("frontier-plates-player", "a@b.c")).toBe("1");
    expect(devOf("blitz-orders", "a@b.c")).toBe("0");
  });

  it("opens a player's home page, not the game", () => {
    const url = new URL(
      buildRunUrl({
        baseUrl: "https://127.0.0.1:4173",
        game,
        player: "a@b.c",
        rendererMode: "webgpu-auto",
        stepSet: "blitz-orders",
      }),
    );
    expect([url.pathname, url.searchParams.get("spectate")]).toEqual(["/", null]);
  });

  it("opens a lab game's own page, on its scenario, for the steps written for it", () => {
    const { game: lab } = STEP_SETS["lab-spire"];
    const url = new URL(
      buildRunUrl({
        baseUrl: "https://127.0.0.1:4173",
        game: lab,
        player: null,
        rendererMode: "webgpu-auto",
        stepSet: "lab-spire",
      }),
    );
    expect([url.pathname, url.searchParams.get("scenario"), url.searchParams.get("rendererMode")]).toEqual([
      "/lab/game",
      "spire",
      "webgpu-auto",
    ]);
  });
});

describe("the runner's exit status", () => {
  const bootedRun = {
    ok: true,
    expectedSteps: ["move"],
    steps: [{ name: "move", verdict: { status: "completed" } }],
    diagnostics: { activeMode: "webgpu", requestedMode: "webgpu-auto" },
    metrics: { entryReadyMs: 2500, worldInteractiveMs: 3500 },
    rendererMode: "webgpu-auto",
    iteration: 1,
  };
  const atLoad = (load, iteration = 1) => ({
    ...bootedRun,
    iteration,
    machine: { cpus: 16, loadAverageMax: load, loadSamples: [load] },
  });
  const owner = (releaseFailures = []) => ({ releaseFailures, held: () => [] });
  const finishWith = (results, { releaseFailures } = {}) => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    finish({
      options: readPlaytestOptions([]),
      output: { stage: "done" },
      owner: owner(releaseFailures),
      results,
      runDir: undefined,
    });
    return process.exitCode;
  };

  afterEach(() => {
    process.exitCode = undefined;
    vi.restoreAllMocks();
  });

  it("is 1 for a real failure and 0 for a pass, however loaded the machine was", () => {
    expect(finishWith([atLoad(31.4)])).toBe(0);
    expect(finishWith([atLoad(13, 1), atLoad(13, 2)])).toBe(0);
    expect(finishWith([{ ...atLoad(3), errors: ["boom"] }])).toBe(1);
    expect(finishWith([{ ...atLoad(13), errors: ["boom"] }])).toBe(1);
    expect(finishWith([atLoad(13, 1), { ...atLoad(3, 2), errors: ["boom"] }])).toBe(1);
    expect(finishWith([atLoad(3)])).toBe(0);
  });

  it("is 1 when a teardown failed, at a quiet machine and at a loaded one", () => {
    expect(finishWith([atLoad(3)], { releaseFailures: ["preview: would not stop"] })).toBe(1);
    expect(finishWith([atLoad(13)], { releaseFailures: ["preview: would not stop"] })).toBe(1);
  });
});
