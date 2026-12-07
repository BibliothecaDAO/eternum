import { describe, expect, it } from "vitest";

import { planPasses, readBenchmarkOptions } from "./run-perf-benchmark.mjs";

describe("the benchmark command", () => {
  it("plays every scenario of its plan on the desktop, the one screen this machine measures", () => {
    const options = readBenchmarkOptions(["--plan", "local"], "/repo");

    expect(planPasses(options).map(({ name, steps }) => [name, steps])).toEqual([
      ["lab-game", "lab-perf-session"],
      ["biomes-lab", "biomes-lab-perf"],
    ]);
    expect(options).toMatchObject({ iterations: "3", forwarded: [] });
    expect(options.outRoot).toMatch(/\/\.context\/perf-bench$/);
  });

  it("budgets each renderer's frames apart: every action, the census of what each part costs, and the day's turn", () => {
    const options = readBenchmarkOptions(["--plan", "frame-budget", "--viewport", "390x844"], "/repo");

    expect(planPasses(options).map(({ name, steps, playtestArgs }) => [name, steps, playtestArgs])).toEqual([
      ["actions-webgpu-auto", "frame-budget", ["--renderer-modes", "webgpu-auto"]],
      ["census-webgpu-auto", "frame-census", ["--renderer-modes", "webgpu-auto", "--iterations", "1"]],
      ["day-turn-webgpu-auto", "lab-day-turn", ["--renderer-modes", "webgpu-auto"]],
      ["actions-webgpu-force-webgl", "frame-budget", ["--renderer-modes", "webgpu-force-webgl"]],
      ["census-webgpu-force-webgl", "frame-census", ["--renderer-modes", "webgpu-force-webgl", "--iterations", "1"]],
      ["day-turn-webgpu-force-webgl", "lab-day-turn", ["--renderer-modes", "webgpu-force-webgl"]],
    ]);
    expect(options.forwarded).toEqual(["--viewport", "390x844"]);
  });

  it("weighs each part of the frame on each renderer over three runs, so one change is timed before and after", () => {
    const options = readBenchmarkOptions(["--plan", "frame-census"], "/repo");

    expect(planPasses(options).map(({ name, steps, playtestArgs }) => [name, steps, playtestArgs])).toEqual([
      ["census-webgpu-auto", "frame-census", ["--renderer-modes", "webgpu-auto"]],
      ["census-webgpu-force-webgl", "frame-census", ["--renderer-modes", "webgpu-force-webgl"]],
    ]);
    expect(options.iterations).toBe("3");
  });

  it("hands the playtest every option it does not read itself", () => {
    const options = readBenchmarkOptions(
      ["--plan", "dev", "--player", "tester@example.com", "--client-at-origin", "--out", "bench"],
      "/repo",
    );

    expect(planPasses(options).map(({ name, playtestArgs }) => [name, playtestArgs])).toEqual([
      ["live-map", []],
      ["live-map-pwa", ["--channel", "pwa"]],
    ]);
    expect(options.forwarded).toEqual(["--player", "tester@example.com", "--client-at-origin"]);
    expect(options.outRoot).toBe("/repo/bench");
  });

  it("times only the device games it is given", () => {
    const options = readBenchmarkOptions([
      "--plan",
      "device",
      "--games",
      "frontier-1,lab-deep",
      "--cdp",
      "http://phone",
    ]);

    expect(options).toMatchObject({ games: ["frontier-1", "lab-deep"], cdpUrl: "http://phone", forwarded: [] });
  });

  it("times the browser remote-browser.sh started, whose address it hands over in PLAYTEST_CDP", () => {
    const env = { PLAYTEST_CDP: "http://127.0.0.1:9401" };
    expect(readBenchmarkOptions(["--plan", "frame-census"], undefined, env).cdpUrl).toBe("http://127.0.0.1:9401");
    expect(readBenchmarkOptions(["--plan", "frame-census"], undefined, {}).cdpUrl).toBeNull();
  });

  it("leaves the device's game for each time it is given before coming back", () => {
    const options = readBenchmarkOptions(["--plan", "device", "--away-minutes", "1,5"]);

    expect(options).toMatchObject({ awayMinutes: [1, 5], forwarded: [] });
  });

  it("seeds the player's graphics choice it is given, shadows on unless it is told off", () => {
    expect(readBenchmarkOptions(["--plan", "device"]).graphics).toBeNull();
    expect(readBenchmarkOptions(["--plan", "device", "--graphics", "low"]).graphics).toEqual({
      quality: "low",
      shadows: true,
    });
    expect(readBenchmarkOptions(["--plan", "device", "--graphics", "low", "--shadows", "off"])).toMatchObject({
      graphics: { quality: "low", shadows: false },
      forwarded: [],
    });
    expect(() => readBenchmarkOptions(["--plan", "device", "--shadows", "off"])).toThrow(/give --graphics too/);
    expect(() => readBenchmarkOptions(["--plan", "device", "--graphics", "ultra"])).toThrow(
      /--graphics takes low, balanced, high, not "ultra"/,
    );
    expect(() => readBenchmarkOptions(["--plan", "device", "--graphics", "low", "--shadows", "no"])).toThrow(
      /--shadows takes on or off/,
    );
  });

  it("captures each lab page it is given after the game, and none by default", () => {
    expect(readBenchmarkOptions(["--plan", "device"]).labStills).toEqual([]);
    expect(
      readBenchmarkOptions([
        "--plan",
        "device",
        "--lab-stills",
        "biomes?biome=Beach&camera=ground,biomes?camera=ground",
      ]),
    ).toMatchObject({ labStills: ["biomes?biome=Beach&camera=ground", "biomes?camera=ground"], forwarded: [] });
  });

  it("links every shader cold with the shader cache off, and keeps the cache by default", () => {
    expect(readBenchmarkOptions(["--plan", "device"]).coldLinks).toBe(false);
    expect(readBenchmarkOptions(["--plan", "device", "--shader-cache", "on"]).coldLinks).toBe(false);
    expect(readBenchmarkOptions(["--plan", "device", "--shader-cache", "off"])).toMatchObject({
      coldLinks: true,
      forwarded: [],
    });
    expect(() => readBenchmarkOptions(["--plan", "device", "--shader-cache", "cold"])).toThrow(
      /--shader-cache takes on or off, not "cold"/,
    );
  });

  it("refuses a plan it does not know", () => {
    expect(() => readBenchmarkOptions(["--plan", "everything"])).toThrow(/--plan takes/);
  });
});
