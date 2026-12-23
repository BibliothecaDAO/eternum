import { describe, expect, it } from "vitest";

import { STEP_SETS } from "./client-playtest/steps.mjs";
import {
  buildPanelSweepArgs,
  defaultWidth,
  judgeLanding,
  LANDING_SCENARIOS,
  landingRuns,
  playEach,
  readLandingOptions,
} from "./run-landing-playtest.mjs";
import { nonEmpty } from "../src/testing/non-empty.ts";
import panelRegistry from "../src/ui/features/frontier/hud/panel-registry.json" with { type: "json" };
import { PANEL_SWEEP_VIEWPORTS } from "./run-panel-sweep.mjs";

describe("readLandingOptions", () => {
  it("plays every landing scenario unless scenarios are named, each a step list the playtest has", () => {
    expect(readLandingOptions([]).scenarios).toBe(LANDING_SCENARIOS);
    expect(LANDING_SCENARIOS.filter((scenario) => !STEP_SETS[scenario])).toEqual([]);
    expect(readLandingOptions(["lab-oath-slots", "lab-race"]).scenarios).toEqual(["lab-oath-slots", "lab-race"]);
  });

  it("refuses a scenario the playtest has no step list for, and an option it does not take", () => {
    expect(() => readLandingOptions(["lab-oath-slots", "lab-nowhere"])).toThrow(
      "no playtest step list is named lab-nowhere",
    );
    expect(() => readLandingOptions(["--viewport", "390x844"])).toThrow(
      "playtest:landing takes scenario names, --out and --width, not --viewport",
    );
    expect(() => readLandingOptions(["--width", "0"])).toThrow("--width must be a whole number of runs, at least 1");
  });

  it("plays as many runs at once as asked, else one for every two cores", () => {
    expect(readLandingOptions(["--width", "6"]).width).toBe(6);
    expect([defaultWidth(24), defaultWidth(16), defaultWidth(2), defaultWidth(1)]).toEqual([12, 8, 1, 1]);
  });

  it("writes where the command was run, and refuses a port: the system picks the client's", () => {
    expect(readLandingOptions(["--out", "runs"], "/work").outRoot).toBe("/work/runs");
    expect(() => readLandingOptions(["--port", "4188"])).toThrow(
      "playtest:landing takes scenario names, --out and --width, not --port",
    );
  });
});

describe("playEach", () => {
  const runs = landingRuns(["lab-town", "lab-scouts", "lab-oath-slots"], "/run");
  const settle = () => Promise.resolve();

  it("gives every scenario at every viewport its own evidence folder", () => {
    expect(runs.map(({ out }) => out)).toEqual([
      "/run/lab-town/1920x1080",
      "/run/lab-town/390x844",
      "/run/lab-scouts/1920x1080",
      "/run/lab-scouts/390x844",
      "/run/lab-oath-slots/1920x1080",
      "/run/lab-oath-slots/390x844",
    ]);
  });

  it("starts every landing with the panel sweep, two runs for each of its viewports, before the scenarios", () => {
    const runs = landingRuns(LANDING_SCENARIOS, "/run");
    expect(runs.slice(0, 5).map(({ scenario, out }) => [scenario, out])).toEqual([
      ["panel-sweep 1/2", "/run/panel-sweep/desktop/1"],
      ["panel-sweep 2/2", "/run/panel-sweep/desktop/2"],
      ["panel-sweep 1/2", "/run/panel-sweep/phone/1"],
      ["panel-sweep 2/2", "/run/panel-sweep/phone/2"],
      ["lab-oath-vitriol", "/run/lab-oath-vitriol/1920x1080"],
    ]);
  });

  it("sweeps every panel once at each viewport, a lab scenario's panels all in the same run", () => {
    const sweeps = landingRuns(LANDING_SCENARIOS, "/run").filter(({ panels }) => panels);
    const allPanels = Object.keys(panelRegistry).toSorted();
    for (const viewport of nonEmpty(PANEL_SWEEP_VIEWPORTS)) {
      const parts = sweeps.filter((run) => run.viewport === viewport).map(({ panels }) => panels);
      expect(parts).toHaveLength(2);
      expect(parts.flat().toSorted()).toEqual(allPanels);
      const runOf = (id) => parts.findIndex((panels) => panels.includes(id));
      const scenarios = Map.groupBy(
        allPanels.filter((id) => panelRegistry[id].local.kind === "lab-game"),
        (id) => panelRegistry[id].local.scenario,
      );
      for (const ids of nonEmpty(scenarios.values())) expect(new Set(ids.map(runOf)).size).toBe(1);
    }
  });

  it("gives lab-realm-world a laptop's desktop and a phone", () => {
    expect(landingRuns(["lab-realm-world"], "/run").map(({ out }) => out)).toEqual([
      "/run/lab-realm-world/1440x900",
      "/run/lab-realm-world/390x844",
    ]);
  });

  it("plays the high ground on both engines, and names the engine of a WebGPU run that failed", () => {
    const runs = landingRuns(["lab-high-ground"], "/run");
    expect(runs.map(({ rendererMode, out }) => [rendererMode, out])).toEqual([
      ["webgpu-force-webgl", "/run/lab-high-ground/1920x1080"],
      ["webgpu-force-webgl", "/run/lab-high-ground/390x844"],
      ["webgpu-auto", "/run/lab-high-ground-webgpu/1920x1080"],
      ["webgpu-auto", "/run/lab-high-ground-webgpu/390x844"],
    ]);
    expect(judgeLanding(runs.map((run) => ({ ...run, status: 1 }))).failures).toEqual([
      "lab-high-ground at 1920x1080 (exit 1)",
      "lab-high-ground at 390x844 (exit 1)",
      "lab-high-ground at 1920x1080 on WebGPU (exit 1)",
      "lab-high-ground at 390x844 on WebGPU (exit 1)",
    ]);
  });

  it("plays each run once, never more than the width at a time, and answers in the runs' order", async () => {
    const played = [];
    let playing = 0;
    let most = 0;
    const play = async ({ out }) => {
      played.push(out);
      most = Math.max(most, ++playing);
      await settle();
      playing -= 1;
      return 0;
    };
    const verdicts = await playEach(runs, { width: 4, roomMb: Infinity }, play);
    expect(played.toSorted()).toEqual(runs.map(({ out }) => out).toSorted());
    expect(most).toBe(4);
    expect(verdicts).toEqual(runs.map((run) => ({ ...run, status: 0 })));
  });

  it("starts a run only while its weight fits in the free memory, in the runs' order, and one when nothing fits", async () => {
    const weights = [4_000, 4_000, 1_500, 1_500, 1_500];
    const weighed = weights.map((memoryMb, index) => ({ ...runs[index], memoryMb }));
    const playedIn = async (roomMb) => {
      const together = [];
      const playing = new Set();
      const play = async (run) => {
        playing.add(run);
        together.push([...playing].map(({ memoryMb }) => memoryMb));
        await settle();
        playing.delete(run);
        return 0;
      };
      await playEach(weighed, { width: 8, roomMb }, play);
      return together;
    };
    expect(await playedIn(9_500)).toContainEqual([4_000, 4_000, 1_500]);
    for (const room of [9_500, 6_000, 4_000]) {
      const together = await playedIn(room);
      expect(together.map((held) => held.at(-1))).toEqual(weights);
      const fits = (held) => held.reduce((total, mb) => total + mb, 0) <= room;
      expect(together.map(fits)).toEqual(weights.map(() => true));
    }
    expect(await playedIn(0)).toEqual(weights.map((mb) => [mb]));
  });

  it("weighs a panel sweep heavier than a scene", () => {
    const [sweep, scene] = [true, false].map((sweeps) =>
      landingRuns(LANDING_SCENARIOS, "/run").find(({ panels }) => Boolean(panels) === sweeps),
    );
    expect([sweep.memoryMb, scene.memoryMb]).toEqual([4_000, 1_500]);
  });

  it("keeps playing past a run that fails or throws, each taking only its own verdict", async () => {
    const play = async ({ scenario, viewport }) => {
      await settle();
      if (scenario === "lab-town" && viewport === "390x844") return 1;
      if (scenario === "lab-scouts" && viewport === "1920x1080") throw new Error("no browser");
      return 0;
    };
    const verdicts = await playEach(runs, { width: 3, roomMb: Infinity }, play);
    expect(verdicts.map(({ status }) => status)).toEqual([0, 1, 1, 0, 0, 0]);
    expect(judgeLanding(verdicts).failures).toEqual([
      "lab-town at 390x844 (exit 1)",
      "lab-scouts at 1920x1080 (exit 1)",
    ]);
  });

  it("starts no run once told to stop, and answers only the runs played", async () => {
    let started = 0;
    const play = async () => {
      started += 1;
      await settle();
      return 0;
    };
    const verdicts = await playEach(runs, { width: 2, roomMb: Infinity }, play, () => started >= 2);
    expect(started).toBe(2);
    expect(verdicts.map(({ out }) => out)).toEqual(["/run/lab-town/1920x1080", "/run/lab-town/390x844"]);
  });
});

describe("judgeLanding", () => {
  const verdict = (scenario, viewport, status) => ({ scenario, viewport, status });

  it("passes only when every scenario passed at every viewport", () => {
    expect(judgeLanding([verdict("lab-town", "1920x1080", 0), verdict("lab-town", "390x844", 0)])).toEqual({
      failures: [],
      status: 0,
    });
  });

  it("names each scenario and viewport that failed", () => {
    expect(
      judgeLanding([
        verdict("lab-town", "1920x1080", 0),
        verdict("lab-town", "390x844", 1),
        verdict("lab-scouts", "1920x1080", 2),
      ]),
    ).toEqual({ failures: ["lab-town at 390x844 (exit 1)", "lab-scouts at 1920x1080 (exit 2)"], status: 1 });
  });

  it("fails a landing whose pages asked for a read the lab does not answer, though every scenario passed", () => {
    const { failures, status } = judgeLanding([verdict("lab-town", "390x844", 0)], ["GET /api/directory"]);
    expect(status).toBe(1);
    expect(failures).toEqual([expect.stringContaining("GET /api/directory")]);
  });

  it("builds local panel-sweep runner arguments for one viewport and its panels, reusing the landing client server", () => {
    const run = { viewport: "phone", panels: ["army", "shop"], out: "/run/panel-sweep/phone/1" };
    const args = buildPanelSweepArgs("https://127.0.0.1:4188", run);
    expect(args[0]).toMatch(/run-panel-sweep\.mjs$/);
    expect(args.slice(1)).toEqual([
      "--target",
      "local",
      "--base-url",
      "https://127.0.0.1:4188",
      "--viewports",
      "phone",
      "--only",
      "army,shop",
      "--out",
      "/run/panel-sweep/phone/1",
    ]);
  });
});
