import { expect, it } from "vitest";

import {
  formatCensus,
  formatPassTable,
  formatStepBudget,
  measureIteration,
  summarizePass,
  summarizeStepBudget,
} from "./perf-report.mjs";

const MB = 1024 * 1024;

function sessionTranscript(iteration, { frameMs = 16.7, everyHundredthFrameMs = 56.7 } = {}) {
  const frames = [];
  for (let index = 0, t = 1_000; index < 7_200; index += 1) {
    frames.push(t);
    t += (index + 1) % 100 === 0 ? everyHundredthFrameMs : frameMs;
  }
  const sampled = frames.filter((_, index) => index % 30 === 0);
  return {
    iteration,
    ok: true,
    gpu: "test GPU",
    milestones: [{ name: "world-interactive", timestamp: 1_234.4 }],
    bootWindow: { loads: { count: 10, kb: 2_048, wireKb: 1_024, byKind: { model: { count: 3, kb: 512 } } } },
    steps: [
      {
        name: "reload-on-map",
        played: { milestones: [{ name: "world-interactive", timestamp: 800 }] },
        loads: { count: 9, kb: 2_048, wireKb: 0, byKind: {} },
      },
    ],
    probes: [
      {
        step: "session",
        probe: {
          frames,
          draws: frames.map(() => 120),
          vertices: frames.map(() => 300_000),
          callbackMs: frames.map(() => 3),
          gpuDoneMs: frames.map(() => 5),
          loafs: [{ start: 5_000, durationMs: 120, blockingMs: 70 }],
          heap: sampled.map((t, index) => [t, (100 + index * 0.1) * MB]),
          gpuMemoryOverTime: sampled.map((t) => [t, 200 * MB]),
          marks: [
            { name: "session:pan", t: 1_000 },
            { name: "session:zoom", t: 60_000 },
          ],
          steps: [
            { name: "session", t: 999 },
            { name: "session:end", t: frames.at(-1) + 1 },
          ],
          now: frames.at(-1) + 5,
        },
      },
    ],
    reloads: [],
    crashes: [],
    pageLife: [],
  };
}

it("reads a run's cold and warm entry: time to interactive and what it downloaded", () => {
  const { coldEntry, warmEntry } = measureIteration(sessionTranscript(1));

  expect(coldEntry).toMatchObject({ readyMs: 1_234, requests: 10, wireMb: 1, modelRequests: 3, modelMb: 0.5 });
  expect(warmEntry).toMatchObject({ readyMs: 800, requests: 9, wireMb: 0 });
});

it("reads the whole exploring session from one frame record: its spikes, long frames, memory trend and moves", () => {
  const { exploring } = measureIteration(sessionTranscript(1));

  expect(exploring.frameMs).toMatchObject({ p50: 16.7, max: 56.7 });
  expect(exploring.missedFramesPerMinute).toBeGreaterThan(30);
  expect(exploring.longFrames).toMatchObject({ count: 1, totalMs: 120, blockingMs: 70, worstMs: 120 });
  expect(exploring.triangles.p50).toBe(100_000);
  expect(exploring.heapMb.startMb).toBe(100);
  expect(exploring.heapMb.mbPerMinute).toBeCloseTo(12, 0);
  expect(exploring.gpuMemoryMb).toMatchObject({ startMb: 200, endMb: 200, mbPerMinute: 0 });
  expect(exploring.boundBy).toBe("display");
  expect(exploring.byMinute.map(({ minute }) => minute)).toEqual([1, 2, 3]);
  expect(Object.keys(exploring.byMove)).toEqual(["pan", "zoom"]);
});

it("states every figure with its median, spread and run count", () => {
  const iterations = [sessionTranscript(1), sessionTranscript(2, { frameMs: 20 })].map(measureIteration);
  const summary = summarizePass(iterations);

  expect(summary["exploring.frameMs.p50"]).toEqual({ n: 2, median: 16.7, min: 16.7, max: 20 });
  expect(
    formatPassTable({
      name: "lab-game-desktop",
      steps: "lab-perf-session",
      exitCode: 0,
      iterations,
      summary,
    }),
  ).toContain("frame interval p50, ms: 16.7 [16.7-20] n=2");
});

it("times a tab's return: the reconnect, what it replayed, and when it held the head Herald had at reconnect", () => {
  const message = (type, arrived, block, bytes = 1_000) => ({
    type,
    arrived,
    start: arrived,
    end: arrived + 2,
    block,
    bytes,
  });
  const transcript = {
    iteration: 1,
    steps: [{ name: "back-asleep-30min", played: { backAt: 10_000, reopened: true } }],
    probes: [
      {
        step: "back-asleep-30min",
        probe: {
          frames: [9_000, 10_040, 10_057],
          loafs: [{ start: 10_600, durationMs: 300, blockingMs: 250 }],
          messages: [
            message("head", 9_500, 90),
            message("hello", 10_400, 120),
            message("snapshot", 10_500, null, 3 * 1024 * 1024),
            message("diff", 10_700, 110),
            message("diff", 10_800, 120),
            message("head", 10_900, 121),
          ],
        },
      },
    ],
  };

  expect(measureIteration(transcript).resumes["asleep-30min"]).toEqual({
    firstFrameMs: 40,
    firstMessageMs: 400,
    reconnects: 1,
    caughtUpMs: 802,
    snapshotMb: 3,
    diffs: 2,
    diffMb: 0,
    handlingMs: 10,
    longFrames: { count: 1, totalMs: 300, worstMs: 300 },
    reopened: 1,
  });
  const iterations = [measureIteration({ ...transcript, reloads: [] })];
  expect(
    formatPassTable({
      name: "resume-desktop",
      steps: "resume",
      exitCode: 0,
      iterations,
      summary: summarizePass(iterations),
    }),
  ).toContain("reloads: 1, crashes: 0");
});

it("times each phase of an Equip from its completed step, and tables it with the run count", () => {
  const equipped = (gameClientMs) => ({
    ...sessionTranscript(1),
    steps: [
      {
        name: "app-equip-cold",
        verdict: { status: "completed", skin: "base", accountMs: 300, gameClientMs, shownMs: 14_000, failed: false },
      },
      { name: "app-equip-warm", verdict: { status: "failed", reason: "never showed", accountMs: 1 } },
    ],
  });
  const iterations = [equipped(9_000), equipped(11_000)].map(measureIteration);

  expect(iterations[0].appActions).toEqual({
    "app-equip-cold": { accountMs: 300, gameClientMs: 9_000, shownMs: 14_000 },
  });
  expect(
    formatPassTable({
      name: "cosmetics-equip-desktop",
      steps: "cosmetics-equip",
      exitCode: 0,
      iterations,
      summary: summarizePass(iterations),
    }),
  ).toContain("app-equip-cold gameClientMs: 9000 [9000-11000] n=2");
});

it("tabulates each step's frame budget over the runs: the frame, its script and GPU time, draws, triangles, long frames, programs and GC", () => {
  const stepOf = (name, frameP95, status = "completed") => ({
    name,
    verdict: { status },
    frames: { ms: { n: 300, p50: 16.7, p95: frameP95, p99: frameP95, max: 40 } },
    frameCallbackMs: { n: 300, p50: 3, p95: 6, p99: 7, max: 9 },
    gpuDoneMs: { n: 300, p50: 5, p95: 8, p99: 9, max: 12 },
    drawCalls: { n: 300, p50: 120, p95: 130, p99: 131, max: 140 },
    vertices: { n: 300, p50: 300_000, p95: 330_000, p99: 340_000, max: 360_000 },
    longFrames: { count: 2, totalMs: 130, blockingMs: 30, worstMs: 70, topScripts: [] },
    gpu: { pipelines: 4, shaders: 4, uploadMb: 3 },
    heap: { falls: { count: 1, freedMb: 12 } },
  });
  const iterations = [
    { iteration: 1, steps: [stepOf("explore", 20), stepOf("pan", 17)] },
    { iteration: 2, steps: [stepOf("explore", 30, "failed"), stepOf("pan", 17)] },
  ].map(measureIteration);

  const [explore, pan] = summarizeStepBudget(iterations);

  expect(explore).toMatchObject({ name: "explore", completed: 1, runs: 2 });
  expect(explore.columns).toEqual({
    "frame p50": { n: 2, median: 16.7, min: 16.7, max: 16.7 },
    "frame p95": { n: 2, median: 20, min: 20, max: 30 },
    "frame max": { n: 2, median: 40, min: 40, max: 40 },
    "script p50": { n: 2, median: 3, min: 3, max: 3 },
    "script p95": { n: 2, median: 6, min: 6, max: 6 },
    "GPU p50": { n: 2, median: 5, min: 5, max: 5 },
    "GPU p95": { n: 2, median: 8, min: 8, max: 8 },
    "draws p50": { n: 2, median: 120, min: 120, max: 120 },
    "draws max": { n: 2, median: 140, min: 140, max: 140 },
    "ktris p50": { n: 2, median: 100, min: 100, max: 100 },
    "ktris max": { n: 2, median: 120, min: 120, max: 120 },
    "long n": { n: 2, median: 2, min: 2, max: 2 },
    "long worst": { n: 2, median: 70, min: 70, max: 70 },
    programs: { n: 2, median: 4, min: 4, max: 4 },
    "upload MB": { n: 2, median: 3, min: 3, max: 3 },
    "GC falls": { n: 2, median: 1, min: 1, max: 1 },
  });
  expect(pan).toMatchObject({ name: "pan", completed: 2, runs: 2 });
  expect(formatStepBudget([explore, pan])).toEqual([
    "  per step, ms and counts per frame, median [min-max] over runs:",
    "  step     done  frame p50  frame p95   frame max  script p50  script p95  GPU p50  GPU p95  draws p50  draws max  ktris p50  ktris max  long n  long worst  programs  upload MB  GC falls",
    "  explore  1/2   16.7       20 [20-30]  40         3           6           5        8        120        140        100        120        2       70          4         3          1",
    "  pan      2/2   16.7       17          40         3           6           5        8        120        140        100        120        2       70          4         3          1",
  ]);
});

it("lists each census run's whole scene and its parts with the frame on and off, its CPU share and what each saves", () => {
  const census = {
    name: "map-census",
    verdict: { status: "completed" },
    played: {
      whole: { frameMs: 5.6, cpuMs: 1.2, draws: 40 },
      parts: [
        {
          label: "4:Mesh:fog",
          triangles: 2,
          meshes: 1,
          on: { frameMs: 5.6, cpuMs: 1.2 },
          off: { frameMs: 1.8, cpuMs: 1.1 },
          savedMs: 3.8,
        },
        {
          label: "pixel ratio x0.8",
          on: { frameMs: 5.6, cpuMs: 1.2 },
          off: { frameMs: 3.7, cpuMs: 1.2 },
          savedMs: 1.9,
        },
      ],
      unweighed: [
        {
          label: "tone map and sRGB output pass",
          ownDraws: 1,
          on: { frameMs: 5.6, cpuMs: 1.2, draws: 40 },
          off: { frameMs: 1.1, cpuMs: 1.1, draws: 30 },
          savedMs: 4.5,
        },
      ],
    },
  };

  expect(formatCensus([measureIteration({ iteration: 1, steps: [census] })])).toEqual([
    "  map-census, run 1: the scene rendered until the GPU finished, ms per frame, 5.6 (CPU 1.2, 40 draws); each part on, then off, and what it saves:",
    "    4:Mesh:fog: 5.6 -> 1.8, saves 3.8, CPU 1.2 -> 1.1 (2 triangles, 1 meshes)",
    "    pixel ratio x0.8: 5.6 -> 3.7, saves 1.9, CPU 1.2 -> 1.2",
    "    not weighed, tone map and sRGB output pass: drew 40 then 30 draws, 1 of them its own, so the rest of the scene changed with it",
  ]);
});
