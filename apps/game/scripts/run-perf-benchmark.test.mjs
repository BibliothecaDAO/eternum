import { describe, expect, it } from "vitest";

import { planPasses, readBenchmarkOptions } from "./run-perf-benchmark.mjs";

describe("the benchmark command", () => {
  it("plays every scenario of its plan on the desktop, phone and low-end shapes", () => {
    const options = readBenchmarkOptions(["--plan", "local"], "/repo");

    expect(planPasses(options).map(({ name, steps }) => [name, steps])).toEqual([
      ["lab-game-desktop", "lab-perf-session"],
      ["lab-game-phone", "lab-perf-session"],
      ["lab-game-low-end", "lab-perf-session"],
      ["terrain-lab-desktop", "terrain-lab-perf"],
      ["terrain-lab-phone", "terrain-lab-perf"],
      ["terrain-lab-low-end", "terrain-lab-perf"],
      ["terrain-lab-dressed-desktop", "terrain-lab-dressed-perf"],
      ["terrain-lab-dressed-phone", "terrain-lab-dressed-perf"],
      ["terrain-lab-dressed-low-end", "terrain-lab-dressed-perf"],
    ]);
    expect(options).toMatchObject({ iterations: "3", forwarded: [] });
    expect(options.outRoot).toMatch(/\/\.context\/perf-bench$/);
  });

  it("hands the playtest every option it does not read itself", () => {
    const options = readBenchmarkOptions(
      ["--plan", "dev", "--shapes", "phone", "--player", "tester@example.com", "--client-at-origin", "--out", "bench"],
      "/repo",
    );

    expect(planPasses(options).map(({ name, playtestArgs }) => [name, playtestArgs])).toEqual([
      ["live-map-phone", []],
      ["live-map-pwa-phone", ["--channel", "pwa"]],
    ]);
    expect(options.forwarded).toEqual(["--player", "tester@example.com", "--client-at-origin"]);
    expect(options.outRoot).toBe("/repo/bench");
  });

  it("refuses a plan or a shape it does not know", () => {
    expect(() => readBenchmarkOptions(["--plan", "everything"])).toThrow(/--plan takes/);
    expect(() => readBenchmarkOptions(["--plan", "local", "--shapes", "tablet"])).toThrow(/--shapes takes/);
  });
});
