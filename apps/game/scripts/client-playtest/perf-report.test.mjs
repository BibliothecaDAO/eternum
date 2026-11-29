import { expect, it } from "vitest";

import { formatPassTable, measureIteration, summarizePass } from "./perf-report.mjs";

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
  expect(exploring.heapMb).toMatchObject({ startMb: 100, mbPerMinute: 12 });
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
      shape: "desktop",
      steps: "lab-perf-session",
      exitCode: 0,
      iterations,
      summary,
    }),
  ).toContain("frame interval p50, ms: 16.7 [16.7-20] n=2");
});
