import { describe, expect, it } from "vitest";

import { STEP_SETS } from "./client-playtest/steps.mjs";
import {
  defaultWidth,
  judgeLanding,
  LANDING_PLAYS,
  landingRuns,
  MOST_LANDING_PLAYS,
  playEach,
  readLandingOptions,
  runsAtOnce,
} from "./run-landing-playtest.mjs";

describe("readLandingOptions", () => {
  it("plays the landing's list unless scenes are named, each a step list the playtest has", () => {
    expect(readLandingOptions([]).plays).toBe(LANDING_PLAYS);
    expect(LANDING_PLAYS.filter(({ scenario }) => !STEP_SETS[scenario])).toEqual([]);
  });

  it("plays a scene named by hand on every screen it is made for, on WebGPU too where it looks different there", () => {
    const screensOf = (scenario) =>
      readLandingOptions([scenario]).plays.map(({ viewport, rendererMode }) => `${viewport} ${rendererMode}`);
    expect(screensOf("lab-race")).toEqual(["1920x1080 webgpu-force-webgl", "390x844 webgpu-force-webgl"]);
    expect(screensOf("lab-hud-sheets")).toEqual([
      "360x800 webgpu-force-webgl",
      "390x844 webgpu-force-webgl",
      "768x1024 webgpu-force-webgl",
    ]);
    expect(screensOf("lab-rings-surface")).toEqual([
      "1440x900 webgpu-force-webgl",
      "384x832 webgpu-force-webgl",
      "1440x900 webgpu-auto",
      "384x832 webgpu-auto",
    ]);
  });

  it("can play again by name each run the landing plays", () => {
    const outside = landingRuns(LANDING_PLAYS, "/run").filter(
      ({ out }) =>
        !landingRuns(readLandingOptions(LANDING_PLAYS.map((play) => play.scenario)).plays, "/run").some(
          (run) => run.out === out,
        ),
    );
    expect(outside).toEqual([]);
  });

  it("holds the landing to its few plays: a new one takes the place of another", () => {
    expect(LANDING_PLAYS.length).toBeLessThanOrEqual(MOST_LANDING_PLAYS);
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
  const runs = landingRuns(readLandingOptions(["lab-town", "lab-scouts", "lab-oath-slots"]).plays, "/run");
  const settle = () => Promise.resolve();

  it("gives every play its own evidence folder", () => {
    expect(runs.map(({ out }) => out)).toEqual([
      "/run/lab-town/1920x1080",
      "/run/lab-town/390x844",
      "/run/lab-scouts/1920x1080",
      "/run/lab-scouts/390x844",
      "/run/lab-oath-slots/1920x1080",
      "/run/lab-oath-slots/390x844",
    ]);
  });

  it("keeps a WebGPU play apart from the same scene on WebGL2, and names the engine when it fails", () => {
    const rings = landingRuns(
      [
        { scenario: "lab-rings-surface", viewport: "384x832" },
        { scenario: "lab-rings-surface", viewport: "1440x900", rendererMode: "webgpu-auto" },
      ],
      "/run",
    );
    expect(rings.map(({ rendererMode, out }) => [rendererMode, out])).toEqual([
      ["webgpu-force-webgl", "/run/lab-rings-surface/384x832"],
      ["webgpu-auto", "/run/lab-rings-surface-webgpu/1440x900"],
    ]);
    expect(judgeLanding(rings.map((run) => ({ ...run, status: 1 }))).failures).toEqual([
      "lab-rings-surface at 384x832 (exit 1)",
      "lab-rings-surface at 1440x900 on WebGPU (exit 1)",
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
    const verdicts = await playEach(runs, 4, play);
    expect(played.toSorted()).toEqual(runs.map(({ out }) => out).toSorted());
    expect(most).toBe(4);
    expect(verdicts).toEqual(runs.map((run) => ({ ...run, status: 0 })));
  });

  it("plays together only the runs the free memory holds, and always one", () => {
    expect([12_000, 9_500, 1_499, 0].map((roomMb) => runsAtOnce(8, roomMb))).toEqual([8, 6, 1, 1]);
    expect(runsAtOnce(2, 12_000)).toBe(2);
  });

  it("keeps playing past a run that fails or throws, each taking only its own verdict", async () => {
    const play = async ({ scenario, viewport }) => {
      await settle();
      if (scenario === "lab-town" && viewport === "390x844") return 1;
      if (scenario === "lab-scouts" && viewport === "1920x1080") throw new Error("no browser");
      return 0;
    };
    const verdicts = await playEach(runs, 3, play);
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
    const verdicts = await playEach(runs, 2, play, () => started >= 2);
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
});
