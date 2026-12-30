import { describe, expect, it } from "vitest";

import {
  buildPlaytestUrl,
  collectBrowserErrors,
  collectFrameSpikes,
  refusalErrors,
  contextLossErrors,
  deriveBootMetrics,
  evaluatePlaytestSummary,
  selectPlaytestGame,
  summarizePlaytestResults,
  summarizeRpcSends,
  summarizeStep,
  compareCensus,
  judgeAfterDoorway,
  describeOrders,
  eligibilityOf,
  assertInTargetGame,
  gameOfPath,
  judgeNextOrder,
  judgeExplore,
  judgeBurst,
  linkWaitsByKind,
  pipelinesByMaterial,
} from "./evidence.mjs";

describe("buildPlaytestUrl", () => {
  it("enters the game by Play's Watch link, with the dev overlays off", () => {
    expect(
      buildPlaytestUrl({ baseUrl: "https://127.0.0.1:4173", chainId: "0xa1", gameId: 4, rendererMode: "webgpu-auto" }),
    ).toBe("https://127.0.0.1:4173/g/0xa1/4?spectate=true&rendererMode=webgpu-auto&dev=0");
  });

  it("turns the dev overlays on for steps that play the dev tools", () => {
    const url = buildPlaytestUrl({
      baseUrl: "https://127.0.0.1:4173",
      chainId: "0xa1",
      gameId: 4,
      rendererMode: "webgpu-auto",
      devOverlays: true,
    });
    expect(new URL(url).searchParams.get("dev")).toBe("1");
  });
});

describe("selectPlaytestGame", () => {
  it("picks the newest live game of the steps' mode on the directory's shard", () => {
    const directory = {
      shard: {
        chainId: "0xdev",
        games: [
          { game_id: 1, status: "Live", mode: "frontier" },
          { game_id: 4, status: "Live", mode: "frontier" },
          { game_id: 3, status: "Live", mode: "blitz" },
          { game_id: 5, status: "Ended", mode: "frontier" },
        ],
      },
    };
    expect(selectPlaytestGame(directory, "frontier")).toEqual({ chainId: "0xdev", gameId: 4, mode: "frontier" });
    expect(selectPlaytestGame(directory, "blitz")).toEqual({ chainId: "0xdev", gameId: 3, mode: "blitz" });
    expect(selectPlaytestGame({ shard: null }, "frontier")).toBeNull();
  });
});

describe("deriveBootMetrics", () => {
  it("reads entry, renderer and first-byte-to-playable timings from the boot snapshot", () => {
    expect(
      deriveBootMetrics({
        diagnostics: {
          startupTimings: { "webgpu-backend-total": 1450, "webgpu-module-import": 320, "webgpu-renderer-init": 840 },
        },
        durations: { "renderer-init": 2500, "renderer-init-backend-await": 1600 },
        elapsedMs: 7200,
        milestones: [
          { elapsedMs: 1000, name: "renderer-init-started", timestamp: 1400 },
          { elapsedMs: 3500, name: "renderer-init-completed", timestamp: 3900 },
          { elapsedMs: 7200, name: "entry-ready", timestamp: 7600 },
          { elapsedMs: 9600, name: "world-interactive", timestamp: 10_000 },
        ],
        navigationTiming: { responseStart: 250 },
      }),
    ).toEqual({
      worldInteractiveMs: 9600,
      firstByteToPlayableMs: 9750,
      enterClickToPlayableMs: null,
      entryReadyMs: 7200,
      backendTotalMs: 1450,
      rendererBackendAwaitMs: 1600,
      rendererInitMs: 2500,
      rendererStalledAfterStartMs: 2500,
      webgpuModuleImportMs: 320,
      webgpuRendererInitMs: 840,
    });
  });
});

describe("deriveBootMetrics for a player", () => {
  it("measures boot from the player's click on the home page, not from the home page's first byte", () => {
    const metrics = deriveBootMetrics({
      entered: { name: "enter", t: 3000 },
      milestones: [{ elapsedMs: 2100, name: "world-interactive", timestamp: 5100 }],
      navigationTiming: { responseStart: 250 },
    });
    expect(metrics.enterClickToPlayableMs).toBe(2100);
    expect(metrics.firstByteToPlayableMs).toBeNull();
  });
});

const MB = 1024 * 1024;

const probeOf = (overrides) => ({
  draws: [],
  events: [],
  frames: [],
  heap: [],
  loafs: [],
  messages: [],
  now: 0,
  steps: [],
  timeOrigin: 1_000_000,
  timeline: [],
  ...overrides,
});

describe("summarizeStep", () => {
  const startedOn = { name: "pan", t: 1000, heapBytes: 100 * MB, timeOrigin: 1_000_000 };

  it("ranks long-frame scripts by the client source line the build locates, by chunk where it cannot", () => {
    const loaf = (start, scripts) => ({ start, durationMs: 300, blockingMs: 250, scripts });
    const summary = summarizeStep(
      probeOf({
        loafs: [
          loaf(1010, [{ invoker: "import.then", source: "/assets/scene.js", at: 40, durationMs: 200 }]),
          loaf(1050, [{ invoker: "import.then", source: "/assets/scene.js", at: 40, durationMs: 220 }]),
          loaf(1090, [{ invoker: "TimerHandler:setInterval", source: "/assets/lab.js", at: 7, durationMs: 50 }]),
        ],
        steps: [startedOn, { name: "pan:end", t: 1120, heapBytes: 100 * MB }],
        now: 1130,
      }),
      {
        name: "pan",
        startedOn,
        locate: (source, at) => (source === "/assets/scene.js" && at === 40 ? "src/three/model.ts:12" : null),
      },
    );

    expect(summary.longFrames.topScripts).toEqual([
      { script: "import.then src/three/model.ts:12", count: 2, totalMs: 420 },
      { script: "TimerHandler:setInterval /assets/lab.js", count: 1, totalMs: 50 },
    ]);
  });

  it("measures the step's frames, long frames, inputs, heap, label elements and Herald messages to their frame", () => {
    const summary = summarizeStep(
      probeOf({
        // One frame before the step gives the first in-step frame its interval.
        frames: [990, 1000, 1016, 1100, 1116],
        draws: [9, 10, 12, 30, 12],
        vertices: [90, 300, 600, 3000, 600],
        callbackMs: [1, 2, 3, 9, 3],
        gpuDoneMs: [1, 4, 4, 20, null],
        gpuMemory: { textures: 3, textureBytes: 6 * MB, buffers: 2, bufferBytes: MB },
        loafs: [
          {
            start: 1016,
            durationMs: 84,
            blockingMs: 34,
            scripts: [{ invoker: "FrameRequestCallback", source: "/assets/app.js", fn: "render", durationMs: 70 }],
          },
        ],
        events: [
          { name: "click", target: "Map", start: 1010, durationMs: 40, inputDelayMs: 2, processingMs: 8 },
          { name: "pointerenter", target: "Map", start: 1010, durationMs: 40, inputDelayMs: 2, processingMs: 0 },
        ],
        heap: [
          [1000, 110 * MB],
          [1100, 130 * MB],
        ],
        labelNodes: [
          [990, 900],
          [1000, 240],
          [1100, 260],
        ],
        messages: [{ arrived: 1050, start: 1052, end: 1053, bytes: 2048, host: "herald", type: "head" }],
        inputs: [
          { type: "keydown", key: "Enter", t: 1012, trusted: true },
          { type: "keydown", key: "Enter", t: 1200, trusted: true },
        ],
        steps: [startedOn, { name: "pan:end", t: 1120, heapBytes: 104 * MB }],
        now: 1130,
      }),
      { name: "pan", startedOn },
    );

    expect(summary).toEqual({
      name: "pan",
      durationMs: 120,
      reload: null,
      frames: {
        count: 4,
        fps: 33.3,
        ms: { n: 4, p50: 16, p95: 84, p99: 84, max: 84 },
        jankCount: 1,
      },
      drawCalls: { n: 4, p50: 12, p95: 30, p99: 30, max: 30 },
      vertices: { n: 4, p50: 600, p95: 3000, p99: 3000, max: 3000 },
      frameCallbackMs: { n: 4, p50: 3, p95: 9, p99: 9, max: 9 },
      gpuDoneMs: { n: 3, p50: 4, p95: 20, p99: 20, max: 20 },
      gpuMemoryAtEnd: { textures: 3, textureMb: 6, buffers: 2, bufferMb: 1 },
      longFrames: {
        count: 1,
        totalMs: 84,
        blockingMs: 34,
        worstMs: 84,
        topScripts: [{ script: "FrameRequestCallback /assets/app.js#render", count: 1, totalMs: 70 }],
      },
      inputLatency: [
        { name: "click", target: "Map", durationMs: 40, inputDelayMs: 2, processingMs: 8, presentationMs: 30 },
      ],
      presses: [{ type: "keydown", key: "Enter", atMs: 12, trusted: true }],
      heap: { startMb: 100, endMb: 104, retainedDeltaMb: 4, peakMb: 130, falls: { count: 0, freedMb: 0 } },
      labelNodes: { n: 2, p50: 240, p95: 260, p99: 260, max: 260 },
      herald: {
        count: 1,
        kb: 2,
        types: { head: 1 },
        queueMs: { n: 1, p50: 2, p95: 2, p99: 2, max: 2 },
        handlerMs: { n: 1, p50: 1, p95: 1, p99: 1, max: 1 },
        arrivalToFrameMs: { n: 1, p50: 50, p95: 50, p99: 50, max: 50 },
        frameMsAfterMessage: { n: 1, p50: 16, p95: 16, p99: 16, max: 16 },
      },
      loads: { count: 0, kb: 0, wireKb: 0, fromCache: 0, lastEndMs: null, byKind: {}, slowest: [] },
      gpu: {
        pipelines: 0,
        shaders: 0,
        compileCallMs: 0,
        worstFrameCompileCallMs: 0,
        uploadMb: 0,
        pipelinesByMaterial: {},
      },
      scenesDrawn: [],
      marks: [],
    });
  });

  it("counts each fall of the heap by a megabyte or more as a collection, with what it freed", () => {
    const summary = summarizeStep(
      probeOf({
        frames: [1000, 1016],
        heap: [
          [1000, 120 * MB],
          [1050, 100 * MB],
          [1060, 99.5 * MB],
          [1070, 110 * MB],
          [1080, 104 * MB],
        ],
        steps: [startedOn, { name: "pan:end", t: 1100, heapBytes: 104 * MB }],
        now: 1110,
      }),
      { name: "pan", startedOn },
    );

    expect(summary.heap.falls).toEqual({ count: 2, freedMb: 26 });
  });

  it("counts the step's downloads by kind, the GPU work its frames asked for, the scene drawn and its marks", () => {
    const resource = (url, start, end, bytes, transferBytes = bytes + 300) => ({
      url,
      start,
      end,
      bytes,
      decodedBytes: bytes,
      transferBytes,
      initiator: "fetch",
    });
    const gpu = (pipelines, shaders, callMs, uploadBytes) => ({ pipelines, shaders, callMs, uploadBytes });
    const summary = summarizeStep(
      probeOf({
        frames: [990, 1000, 1016, 1100, 1116],
        draws: [1, 1, 1, 1, 1],
        gpu: [gpu(9, 9, 9, 9), gpu(0, 0, 0, 0), gpu(3, 2, 40, MB), gpu(1, 0, 5, 2 * MB), gpu(0, 0, 0, 0)],
        scenes: ["map", "map", "map", "hex", "hex"],
        resources: [
          resource("/assets/app.js", 900, 950, 4096),
          resource("/models/buildings/farm.glb", 1010, 1090, 2048),
          resource("/models/buildings/mill.glb", 1012, 1030, 1024, 0),
          resource("/textures/ground.ktx2", 1020, 1100, 3072),
        ],
        marks: [
          { name: "scene:hex:requested", t: 1005 },
          { name: "scene:hex:presentable", t: 1101 },
        ],
        steps: [startedOn, { name: "pan:end", t: 1120, heapBytes: 104 * MB }],
        now: 1130,
      }),
      { name: "pan", startedOn },
    );

    expect(summary.loads).toEqual({
      count: 3,
      kb: 6,
      wireKb: 5.6,
      fromCache: 1,
      lastEndMs: 100,
      byKind: { model: { count: 2, kb: 3, wireKb: 2.3 }, texture: { count: 1, kb: 3, wireKb: 3.3 } },
      slowest: [
        { url: "/models/buildings/farm.glb", kb: 2, startMs: 10, ms: 80 },
        { url: "/textures/ground.ktx2", kb: 3, startMs: 20, ms: 80 },
        { url: "/models/buildings/mill.glb", kb: 1, startMs: 12, ms: 18 },
      ],
    });
    expect(summary.gpu).toEqual({
      pipelines: 4,
      shaders: 2,
      compileCallMs: 45,
      worstFrameCompileCallMs: 40,
      uploadMb: 3,
      pipelinesByMaterial: {},
    });
    expect(summary.scenesDrawn).toEqual([{ scene: "hex", atMs: 100 }]);
    expect(summary.marks).toEqual([
      { name: "scene:hex:requested", atMs: 5 },
      { name: "scene:hex:presentable", atMs: 101 },
    ]);
  });

  it("measures a step whose page reloaded on the new page, with the time back to playable", () => {
    const summary = summarizeStep(
      probeOf({
        timeOrigin: 1_001_500,
        frames: [3000, 3016],
        draws: [5, 5],
        timeline: [{ name: "world-interactive", elapsedMs: 4000, timestamp: 4500 }],
        steps: [{ name: "pan:end", t: 6000, heapBytes: 90 * MB }],
        now: 6010,
      }),
      { name: "pan", startedOn },
    );

    expect(summary.reload).toEqual({ navigationAfterStepStartMs: 500, toPlayableMs: 5000 });
    expect(summary.durationMs).toBe(6000);
    expect(summary.heap).toEqual({
      startMb: null,
      endMb: 90,
      retainedDeltaMb: null,
      peakMb: null,
      falls: { count: 0, freedMb: 0 },
    });
  });
});

describe("judgeAfterDoorway", () => {
  /** Frame times from `from`, one every `step` ms, `count` of them. */
  const run = (from, step, count) => Array.from({ length: count }, (_, index) => from + index * step);

  it("counts the long frames in the window after the drop and finds the first fully observed clean second", () => {
    // The frame in progress at the drop (990 -> 1100) counts; then one of 150 ms; then frames at 60 Hz for 7 s.
    const frames = [990, 1100, 1250, ...run(1266, 16, 450)];
    expect(judgeAfterDoorway({ dismissedAt: 1000, frames, readAt: 8500 })).toEqual({
      status: "complete",
      windowMs: 5000,
      observedMs: 7450,
      framesOver33: 2,
      worstFrameMs: 150,
      settledAfterMs: 250,
    });
  });

  it("never reads a hole between two snapshots as smooth play", () => {
    // The review's case: 16 ms frames, then nearly ten seconds between them, then 16 ms frames again. In one record the
    // gap is a frame, so the clean second only starts after it.
    const frames = [990, 1006, 1022, 11000, ...run(11016, 16, 100)];
    const judged = judgeAfterDoorway({ dismissedAt: 1000, frames, readAt: 12700 });
    expect(judged.settledAfterMs).toBe(10000);
    expect(judged.worstFrameMs).toBe(9978);
    // The boot's own snapshot, which ended before the window did, is refused rather than joined to a later one.
    expect(judgeAfterDoorway({ dismissedAt: 1000, frames: [990, 1006, 1022], readAt: 2840 })).toEqual({
      status: "incomplete",
      reason: "the frames end 22 ms after the drop",
    });
  });

  it("refuses a record that starts after the drop, and leaves the settle open when no clean second was observed", () => {
    expect(judgeAfterDoorway({ dismissedAt: 1000, frames: run(1010, 16, 600), readAt: 10_000 }).status).toBe(
      "incomplete",
    );
    const stutter = run(990, 50, 200);
    expect(judgeAfterDoorway({ dismissedAt: 1000, frames: stutter, readAt: 11_000 }).settledAfterMs).toBe(null);
  });

  it("refuses a window its frames do not reach, however late the record was read", () => {
    // The review's case: 22 ms of frames after the drop, read nine seconds later.
    expect(judgeAfterDoorway({ dismissedAt: 1000, frames: [990, 1006, 1022], readAt: 10_000 })).toEqual({
      status: "incomplete",
      reason: "the frames end 22 ms after the drop",
    });
  });

  it("judges the frame that crosses the end of a second or of the window as part of it", () => {
    // The review's case: 16 ms frames through 1998, then the next frame at 10000. That 8002 ms frame overlaps every
    // second starting after 998 and the whole window, so no second is clean and the window holds one long frame.
    const frames = [...run(990, 16, 64), 10_000];
    expect(frames.at(-2)).toBe(1998);
    expect(judgeAfterDoorway({ dismissedAt: 1000, frames, readAt: 10_000 })).toEqual({
      status: "complete",
      windowMs: 5000,
      observedMs: 9000,
      framesOver33: 1,
      worstFrameMs: 8002,
      settledAfterMs: null,
    });
  });
});

describe("compareCensus", () => {
  const reading = (t, frameCallbacks, timeouts, extra = {}) => ({
    t,
    frameCallbacks,
    timeouts,
    intervals: [],
    animations: [],
    dom: { nodes: 10, canvases: [], bootShell: null, fullScreenLayers: [] },
    gpuMemory: { textures: 0, textureBytes: 0, buffers: 0, bufferBytes: 0 },
    ...extra,
  });

  it("names each element still restyled by its changes per second", () => {
    const before = reading(0, {}, {}, { restyles: { "svg.ring": 10 } });
    const after = reading(2_000, {}, {}, { restyles: { "svg.ring": 130, "div.toast": 2 } });

    expect(compareCensus(before, after).restyles).toEqual([
      { caller: "svg.ring", perSecond: 60 },
      { caller: "div.toast", perSecond: 1 },
    ]);
  });

  it("names each site still scheduling work by its calls per second over the window, most first", () => {
    const before = reading(1_000, { "render < loop": 60, "doorway < fade": 600 }, { "poll < shell": 4 });
    const after = reading(
      11_000,
      { "render < loop": 660, "doorway < fade": 600, "spinner < boot": 100 },
      { "poll < shell": 14 },
      {
        intervals: [{ caller: "clock < doorway", delayMs: 1000 }],
        animations: [
          { name: "spin", element: "div.loader", seen: false },
          { name: "pulse", element: "button.cta", seen: true },
        ],
        gpuMemory: { textures: 4, textureBytes: 8 * MB, buffers: 1, bufferBytes: 2 * MB },
        largestTextures: [{ bytes: 5 * MB, shape: "1280x1280 rgba8unorm" }],
      },
    );

    expect(compareCensus(before, after)).toEqual({
      windowMs: 10_000,
      frameCallbacks: [
        { caller: "render < loop", perSecond: 60 },
        { caller: "spinner < boot", perSecond: 10 },
      ],
      timeouts: [{ caller: "poll < shell", perSecond: 1 }],
      restyles: [],
      intervals: [{ caller: "clock < doorway", delayMs: 1000 }],
      animations: after.animations,
      unseenAnimations: 1,
      dom: after.dom,
      gpuMemory: { textures: 4, textureMb: 8, buffers: 1, bufferMb: 2 },
      largestTextures: [{ mb: 5, shape: "1280x1280 rgba8unorm" }],
    });
  });
});

describe("summarizePlaytestResults", () => {
  const run = (label, { load = 2, bootOk = true, worldInteractiveMs, fps, status = "completed" }) => ({
    label,
    ok: bootOk,
    bootOk,
    machine: { loadAverageMax: load },
    metrics: { worldInteractiveMs },
    rendererMode: "webgpu-auto",
    steps: [{ name: "pan", frames: { fps }, verdict: { status } }],
  });

  it("takes boot metrics from clean boots and step metrics from completed steps, on a quiet machine only", () => {
    const { byMode, excluded } = summarizePlaytestResults([
      run("a", { worldInteractiveMs: 3000, fps: 58 }),
      run("b", { worldInteractiveMs: 2000, fps: 50 }),
      run("busy", { load: 15.6, worldInteractiveMs: 9000, fps: 20 }),
      run("bad-boot", { bootOk: false, worldInteractiveMs: 2500, fps: 59 }),
      run("blocked", { worldInteractiveMs: 2600, fps: 12, status: "blocked" }),
    ]);

    expect(byMode["webgpu-auto"].boot.worldInteractiveMs).toEqual({ n: 3, median: 2600, min: 2000, max: 3000 });
    expect(byMode["webgpu-auto"].steps.pan).toEqual({
      verdicts: { completed: 4, blocked: 1 },
      "frames.fps": { n: 3, median: 58, min: 50, max: 59 },
    });
    expect(excluded).toEqual([
      { run: "busy", scope: "boot", reasons: ["maximum sampled load average 15.6 is over 12"] },
      { run: "busy", scope: "steps", reasons: ["maximum sampled load average 15.6 is over 12"] },
      { run: "bad-boot", scope: "boot", reasons: ["the boot was not clean"] },
    ]);
  });
});

describe("eligibilityOf", () => {
  it("keeps a cut-short or unmeasured run out of every timing population", () => {
    expect(eligibilityOf({ bootOk: true, machine: {}, cancelled: false }).timing).toEqual([
      "maximum sampled load average unknown is over 12",
    ]);
    expect(
      eligibilityOf({ bootOk: true, machine: { loadAverageMax: 3 }, cancelled: true, error: "cancelled: SIGINT" }),
    ).toEqual({
      timing: ["the run was cancelled: SIGINT"],
      boot: ["the run was cancelled: SIGINT"],
    });
  });
});

describe("evaluatePlaytestSummary", () => {
  const bootedRun = {
    ok: true,
    expectedSteps: ["map-idle"],
    steps: [{ name: "map-idle", verdict: { status: "completed" } }],
    diagnostics: { activeMode: "webgpu", requestedMode: "webgpu-auto" },
    metrics: { entryReadyMs: 2500, worldInteractiveMs: 3500 },
    rendererMode: "webgpu-auto",
    iteration: 1,
  };

  it("fails a run whose renderer is not the one it is labelled with: a lost request, or WebGL asked for and not run", () => {
    // unified-hud-3's "WebGL" run: the request was lost on the way, and WebGPU ran.
    const lost = {
      ...bootedRun,
      rendererMode: "webgpu-force-webgl",
      diagnostics: { activeMode: "webgpu", requestedMode: "webgpu-auto" },
    };
    expect(evaluatePlaytestSummary({ results: [lost] }).failures).toEqual([
      "webgpu-force-webgl #1: the renderer was asked for webgpu-auto, not webgpu-force-webgl",
      "webgpu-force-webgl #1: WebGL was asked for, but webgpu ran",
    ]);
    const webgl = { ...lost, diagnostics: { activeMode: "webgl2-fallback", requestedMode: "webgpu-force-webgl" } };
    expect(evaluatePlaytestSummary({ results: [webgl] }).ok).toBe(true);
  });

  it("rejects a bootstrapped game that never becomes interactive", () => {
    const result = { ...bootedRun, metrics: { entryReadyMs: 2500, worldInteractiveMs: null } };
    expect(evaluatePlaytestSummary({ results: [result] }).failures).toEqual([
      "webgpu-auto #1: world-interactive exceeded 30000ms",
    ]);
    expect(evaluatePlaytestSummary({ results: [bootedRun] }).ok).toBe(true);
  });

  it("names a boot the page was given no frames for as untested, apart from the entry it never finished", () => {
    const background = {
      ...bootedRun,
      metrics: { entryReadyMs: 3500, worldInteractiveMs: null },
      bootWindow: { frames: { count: 0 } },
    };
    expect(evaluatePlaytestSummary({ results: [background] }).failures).toEqual([
      "webgpu-auto #1: the page was given no frames during its boot, as a tab not in front: the client was not tested",
      "webgpu-auto #1: world-interactive exceeded 30000ms",
    ]);
    const drawn = { ...bootedRun, bootWindow: { frames: { count: 366 } } };
    expect(evaluatePlaytestSummary({ results: [drawn] }).ok).toBe(true);
  });

  it("fails when nothing was played", () => {
    expect(evaluatePlaytestSummary({ results: [] }).failures).toEqual(["no run was played"]);
  });

  it("fails a run that did not boot cleanly or threw, even with good boot numbers", () => {
    expect(evaluatePlaytestSummary({ results: [{ ...bootedRun, ok: false }] }).failures).toEqual([
      "webgpu-auto #1: the run did not boot cleanly",
    ]);
    expect(evaluatePlaytestSummary({ results: [{ ...bootedRun, ok: false, error: "no canvas" }] }).failures).toEqual([
      "webgpu-auto #1: the run failed: no canvas",
    ]);
  });

  it("fails a run whose steps were not all played, or that declares none", () => {
    const short = { ...bootedRun, expectedSteps: ["map-idle", "pan", "zoom"] };
    expect(evaluatePlaytestSummary({ results: [short] }).failures).toEqual([
      "webgpu-auto #1: steps not played: pan, zoom",
    ]);
    const empty = { ...bootedRun, expectedSteps: [], steps: [] };
    expect(evaluatePlaytestSummary({ results: [empty] }).failures).toEqual([
      "webgpu-auto #1: the run declares no steps to play",
    ]);
  });

  it("fails a failed or unjudged step, and a blocked one in a lab game, whose scene offers every step", () => {
    const summary = {
      results: [
        {
          ...bootedRun,
          expectedSteps: ["pan", "explore-1", "zoom", "menu"],
          steps: [
            { name: "pan", verdict: { status: "failed", reason: "the view barely changed" } },
            { name: "explore-1", verdict: { status: "blocked", reason: "no tile beside the army offered Explore" } },
            { name: "zoom", verdict: { status: "completed" } },
            { name: "menu" },
          ],
        },
      ],
    };
    const failed = ["webgpu-auto #1: pan failed: the view barely changed", "webgpu-auto #1: menu has no verdict"];
    const blockedStep = "webgpu-auto #1: explore-1 blocked: no tile beside the army offered Explore";
    expect(evaluatePlaytestSummary(summary)).toMatchObject({ failures: failed, warnings: [blockedStep] });
    expect(evaluatePlaytestSummary(summary, { isLabGame: true })).toMatchObject({
      failures: [failed[0], blockedStep, failed[1]],
      warnings: [],
    });
  });

  it("passes a run whose steps passed however loaded the machine was", () => {
    const busyRun = { ...bootedRun, machine: { cpus: 16, loadAverageMax: 31.4, loadSamples: [8, 31.4] } };
    expect(evaluatePlaytestSummary({ results: [busyRun] })).toEqual({ failures: [], ok: true, warnings: [] });
  });

  it("warns, without failing, when a step reloaded the page", () => {
    const evaluation = evaluatePlaytestSummary({
      results: [{ ...bootedRun, reloads: [{ step: "open-map", toPlayableMs: 6761 }] }],
    });
    expect(evaluation.ok).toBe(true);
    expect(evaluation.warnings).toEqual(["webgpu-auto #1: the page reloaded during open-map (6761ms to playable)"]);
  });

  const fellBack = (fallbackReason, attached) =>
    evaluatePlaytestSummary({
      results: [
        {
          ...bootedRun,
          machine: { attached },
          diagnostics: { activeMode: "webgl2-fallback", fallbackReason, requestedMode: "webgpu-auto" },
        },
      ],
    });

  it("fails a WebGPU run that fell back in the browser the playtest launched, whatever the reason", () => {
    expect(fellBack("webgpu-init-error", false).failures).toEqual([
      "webgpu-auto #1: WebGPU was asked for, but webgl2-fallback ran: webgpu-init-error",
    ]);
  });

  it("lets a phone's own browser fall back, if it says why", () => {
    expect(fellBack("webgpu-init-error", true)).toEqual({
      failures: [],
      ok: true,
      warnings: ["webgpu-auto #1: native WebGPU fell back: webgpu-init-error"],
    });
    expect(fellBack(null, true).failures).toEqual(["webgpu-auto #1: fallback happened without a fallback reason"]);
  });
});

describe("collectBrowserErrors", () => {
  it("fails entry on logged manager timeouts even when no exception escaped", () => {
    expect(
      collectBrowserErrors("", "[warn] [WorldmapScene] Manager updates timed out: army, structure\n[log] ready"),
    ).toEqual(["[warn] [WorldmapScene] Manager updates timed out: army, structure"]);
    const printed = (...errors) => JSON.stringify({ success: true, data: { errors } });
    expect(collectBrowserErrors(printed({ text: "uncaught failure" }), "[error] shader failed")).toEqual([
      "uncaught failure",
      "[error] shader failed",
    ]);
  });

  it("names each page error on one line, and one without words by all the browser says of it", () => {
    const wordless = { text: "", url: "https://game/main.js", line: 7 };
    const printed = JSON.stringify({ data: { errors: [{ text: "TypeError: no pet\n  at card" }, wordless] } });
    expect(collectBrowserErrors(printed, "")).toEqual(["TypeError: no pet at card", JSON.stringify(wordless)]);
    expect(collectBrowserErrors("", "")).toEqual([]);
  });

  it("leaves out what the client logged for a failure a step provoked, and only that", () => {
    const refused = "[error] Transaction 0x79 not sent (refused)";
    expect(collectBrowserErrors("", `${refused}\n[error] shader failed`, [refused])).toEqual(["[error] shader failed"]);
  });
});

describe("contextLossErrors", () => {
  const loss = [
    "[error] THREE.THREE.WebGPURenderer: WebGL Device Lost:",
    '[error] [RendererFailure] kind="device_lost" renderer_mode="webgl2-fallback" recovery_attempted="yes" error="Unknown reason"',
  ];

  it("exempts the loss's two reports only; any other error after it still fails", () => {
    const window = ["[info] ready", loss[0], "Message: Unknown reason", loss[1], "[error] Unrelated failure"];
    const provoked = contextLossErrors(window);
    expect(provoked).toEqual(loss);
    expect(collectBrowserErrors("", window.join("\n"), provoked)).toEqual(["[error] Unrelated failure"]);
  });

  it("exempts nothing when the game did not report the loss three saw", () => {
    expect(contextLossErrors([loss[0]])).toEqual([]);
  });
});

describe("refusalErrors", () => {
  const refusal = [
    "[error] Transaction failed: Transaction 0x79f not sent (refused)",
    "[error] System call error: Transaction 0x79f not sent (refused)",
    '[error] Army movement failed: {transactionHash: "0x79f", name: "TransactionNotSentError"}',
  ];

  it("exempts only the lines of the refused transaction; an unrelated error in the same window still fails", () => {
    const window = [...refusal, "[error] Unrelated renderer failure", "[log] ready"];
    const provoked = refusalErrors(window);
    expect(provoked).toEqual(refusal);
    expect(collectBrowserErrors("", window.join("\n"), provoked)).toEqual(["[error] Unrelated renderer failure"]);
  });

  it("exempts the lines of the one transaction that got no answer, and nothing else", () => {
    const unanswered = [
      '[error] The order was not sent. {transactionHash: "0x3f2", name: "TransactionNoAnswerError", stack: "…"}',
      "[error] Unrelated renderer failure",
    ];
    expect(refusalErrors(unanswered)).toEqual([unanswered[0]]);
  });

  it("exempts nothing when two transactions were refused, or none was", () => {
    expect(refusalErrors([...refusal, "[error] Transaction failed: Transaction 0x5ee not sent (refused)"])).toEqual([]);
    expect(refusalErrors(["[error] Unrelated renderer failure"])).toEqual([]);
  });
});

describe("collectFrameSpikes", () => {
  it("counts digested spike frames and the owner of each reported spike", () => {
    expect(
      collectFrameSpikes(
        [
          "[warning] [FramePerf] spike renderer_mode=webgpu duration_ms=1415 frame_owner=render:backend owner_ms=804",
          "[warning] [FramePerf] 70 spike frames in 10.1s, worst 1415ms — [FramePerf] spike duration_ms=1415 frame_owner=render:backend",
          "[warning] [FramePerf] 8 spike frames in 10.0s, worst 85ms — [FramePerf] spike duration_ms=85 frame_owner=render:backend",
          "[warning] [FramePerf] spike renderer_mode=webgpu duration_ms=1200 frame_owner=scene:hexception:grid owner_ms=900",
        ].join("\n"),
      ),
    ).toEqual({
      digestedSpikeFrames: 78,
      reportedOwners: {
        "render:backend": { count: 1, worstMs: 1415 },
        "scene:hexception:grid": { count: 1, worstMs: 1200 },
      },
    });
  });
});

describe("summarizeRpcSends", () => {
  it("counts each node's JSON-RPC methods: sends, refused, on a fresh connection, and their durations", () => {
    const shard = { host: "rpc.shard.test", status: 200, rpcError: null };
    expect(
      summarizeRpcSends([
        { ...shard, rpcMethod: "starknet_addInvokeTransaction", connectionReused: false, connectMs: 40, totalMs: 160 },
        { ...shard, rpcMethod: "starknet_addInvokeTransaction", connectionReused: true, connectMs: null, totalMs: 110 },
        { ...shard, rpcMethod: "starknet_getNonce", connectionReused: true, totalMs: 105 },
        { ...shard, rpcMethod: "starknet_getNonce", connectionReused: true, totalMs: 90, rpcError: "Invalid params" },
        { ...shard, rpcMethod: "starknet_getNonce", connectionReused: true, totalMs: 80, status: 403 },
        { host: "l2.test", rpcMethod: "preflight", connectionReused: false, connectMs: 30, totalMs: 60, status: 204 },
      ]),
    ).toEqual({
      "rpc.shard.test": {
        starknet_addInvokeTransaction: {
          count: 2,
          refused: 0,
          freshConnections: 1,
          totalMs: { n: 2, p50: 110, p95: 160, p99: 160, max: 160 },
          freshConnectMs: { n: 1, p50: 40, p95: 40, p99: 40, max: 40 },
        },
        starknet_getNonce: {
          count: 3,
          refused: 2,
          freshConnections: 0,
          totalMs: { n: 3, p50: 90, p95: 105, p99: 105, max: 105 },
          freshConnectMs: null,
        },
      },
      "l2.test": {
        preflight: {
          count: 1,
          refused: 0,
          freshConnections: 1,
          totalMs: { n: 1, p50: 60, p95: 60, p99: 60, max: 60 },
          freshConnectMs: { n: 1, p50: 30, p95: 30, p99: 30, max: 30 },
        },
      },
    });
  });
});

describe("judgeExplore", () => {
  const explore = (phases, extra = {}) => ({
    operation: "explore_reveal",
    phases: { click: 1000, ...phases },
    ...extra,
  });

  const pressed = (tileChange) => ({ offered: ["Explore"], pressedAt: 998, tileChange });

  it("counts an explore only when its hashed outcome applied and the explored tile changed on screen", () => {
    const action = explore({ store_applied: 1190, rendered: 1230 }, { transactionHash: "0xabc" });
    expect(judgeExplore(pressed(41.5), [action])).toEqual({ status: "completed", action, tileChange: 41.5 });
  });

  it("fails an explore whose army's plate climbed back to an older bar while it settled", () => {
    const action = explore({ store_applied: 1190, rendered: 1230 }, { transactionHash: "0xabc" });
    // Army 2's third explore on dev Frontier (c6006261cbb): 90, then its first explore's 120 for a second, then 60.
    const staleWalk = [
      [500, 90],
      [1000, 90],
      [1500, 120],
      [2000, 120],
      [2500, 60],
    ];
    expect(judgeExplore({ ...pressed(41.5), plateStamina: staleWalk }, [action]).reason).toBe(
      "the army's plate read 90 stamina, then 120: a bar it no longer has",
    );
    // The bar paid, then regenerating; a reading before the press and a deselected plate are not judged.
    const paidThenRegenerating = [
      [500, 150],
      [1000, 90],
      [1500, null],
      [2000, 60],
      [2500, 61],
    ];
    expect(judgeExplore({ ...pressed(41.5), plateStamina: paidThenRegenerating }, [action]).status).toBe("completed");
  });

  it("fails an applied explore the screen never showed, or the client never marked rendered", () => {
    const applied = explore({ store_applied: 1190 }, { transactionHash: "0xabc" });
    expect(judgeExplore(pressed(41.5), [applied]).reason).toBe("the client never marked the reveal rendered");
    const marked = explore({ store_applied: 1190, rendered: 1230 }, { transactionHash: "0xabc" });
    expect(judgeExplore(pressed(3.1), [marked]).reason).toBe(
      "the explored tile did not visibly change on screen (3.1)",
    );
    expect(judgeExplore(pressed(null), [marked]).reason).toBe(
      "the explored tile did not visibly change on screen (null)",
    );
  });

  it("calls a tile that offered only Move or nothing a refusal, not an explore", () => {
    expect(judgeExplore({ offered: ["Move", null] }, [])).toEqual({
      status: "blocked",
      reason: "no tile beside the army offered Explore (offered: Move, null)",
    });
    expect(judgeExplore({ offered: [null, "short"] }, [])).toEqual({
      status: "blocked",
      reason: "the army cannot pay for an order (the order bar shows a short cost) (offered: null, short)",
    });
  });

  it("calls a player without an army blocked", () => {
    expect(judgeExplore({ army: null, offered: [] }, [])).toEqual({
      status: "blocked",
      reason: "the player has no army on the HUD",
    });
  });

  it("fails a pressed explore that was never sent, failed, or never applied", () => {
    expect(judgeExplore({ offered: ["Explore"], pressedAt: 998 }, []).reason).toBe(
      "confirming Explore started no explore",
    );
    expect(judgeExplore({ offered: ["Explore"], pressedAt: 998 }, [explore({})]).reason).toBe(
      "the explore was never sent (no hash)",
    );
    expect(
      judgeExplore({ offered: ["Explore"], pressedAt: 998 }, [explore({}, { transactionHash: "0xabc" })]).reason,
    ).toBe("the explore's outcome was not applied");
    expect(
      judgeExplore({ offered: ["Explore"], pressedAt: 998 }, [explore({}, { failedReason: "stamina" })]).reason,
    ).toBe("the explore failed: stamina");
  });

  // Owner, 27 October 2026: "double tapping to explore on mobile". A phone pins on its first tap and sends on its second.
  describe("on a phone, confirmed by tapping the pinned tile again", () => {
    const tapped = { offered: ["Explore"], pinnedAt: 900, pressedAt: 998, tileChange: 41.5 };
    const sent = (click) =>
      explore({ click, store_applied: click + 190, rendered: click + 230 }, { transactionHash: "0xabc" });

    it("counts the one explore its second tap sent", () => {
      const action = sent(1000);
      expect(judgeExplore(tapped, [action])).toEqual({ status: "completed", action, tileChange: 41.5 });
    });

    it("fails an explore the first tap sent before the second", () => {
      expect(judgeExplore(tapped, [sent(950)]).reason).toBe("the first tap sent the explore before the second tap");
    });

    it("fails a second tap that sent more than one explore", () => {
      expect(judgeExplore(tapped, [sent(1000), sent(1010)]).reason).toBe("the second tap sent 2 explores");
    });
  });
});

describe("describeOrders", () => {
  it("lists the army's commands with hash and confirmation, and each next-order step with its tile, in the window", () => {
    const armyTrace = [
      { phase: "move_requested", entityId: 7, wallTimeMs: 1002 },
      { phase: "explore_intent_queued", entityId: 7, wallTimeMs: 1002 },
      { phase: "next_order_queued", entityId: 7, wallTimeMs: 1050, details: { col: 3, row: 4 } },
      { phase: "tx_submitted", entityId: 7, wallTimeMs: 1120, txHash: "0x1" },
      { phase: "tx_confirmed", entityId: 7, wallTimeMs: 1190 },
      { phase: "next_order_run", entityId: 7, wallTimeMs: 1200, details: { col: 3, row: 4 } },
      { phase: "move_requested", entityId: 7, wallTimeMs: 1201 },
      { phase: "next_order_dropped", entityId: 7, wallTimeMs: 1300, details: { col: 5, row: 4, reason: "replaced" } },
      { phase: "move_requested", entityId: 7, wallTimeMs: 5000 },
    ];
    expect(describeOrders({ armyTrace, from: 900, to: 2500 })).toEqual({
      commands: [
        { kind: "explore", hash: "0x1", confirmed: true },
        { kind: "move", hash: null, confirmed: false },
      ],
      next: [
        { step: "queued", hex: { col: 3, row: 4 } },
        { step: "run", hex: { col: 3, row: 4 } },
        { step: "dropped:replaced", hex: { col: 5, row: 4 } },
      ],
    });
  });
});

describe("judgeNextOrder", () => {
  const played = { army: "Army 1", targets: {}, firstSent: true, queuedShown: true };
  const confirmed = { kind: "move", hash: "0x1", confirmed: true };
  const queued = (col) => ({ step: "queued", hex: { col, row: 4 } });
  const ran = (col) => ({ step: "run", hex: { col, row: 4 } });
  const runs = { next: ["queued", "run"], confirmed: 2 };

  it("completes a next order that ran behind the order in flight, as the tile last queued", () => {
    const orders = { commands: [confirmed, confirmed], next: [queued(3), ran(3)] };
    expect(judgeNextOrder({ expected: runs, played, orders })).toEqual({ status: "completed", orders });
  });

  it("fails a next order that never left the queue, or left another way than expected", () => {
    const stuck = { commands: [confirmed], next: [queued(3)] };
    expect(judgeNextOrder({ expected: runs, played, orders: stuck }).reason).toBe(
      "the next order went queued, not queued → run",
    );
    const dropped = { commands: [confirmed], next: [queued(3), { step: "dropped:out-of-reach", hex: {} }] };
    expect(judgeNextOrder({ expected: runs, played, orders: dropped }).reason).toBe(
      "the next order went queued → dropped:out-of-reach, not queued → run",
    );
  });

  it("fails when the order that ran was not confirmed, or is not the tile queued", () => {
    const unconfirmed = { commands: [confirmed, { ...confirmed, confirmed: false }], next: [queued(3), ran(3)] };
    expect(judgeNextOrder({ expected: runs, played, orders: unconfirmed }).reason).toBe(
      "1 orders were sent and confirmed, not 2",
    );
    const elsewhere = { commands: [confirmed, confirmed], next: [queued(3), ran(5)] };
    expect(judgeNextOrder({ expected: runs, played, orders: elsewhere }).reason).toBe(
      "the order that ran is not the tile last queued",
    );
  });

  it("fails when nothing was in flight or the order bar never showed the queue", () => {
    const orders = { commands: [confirmed, confirmed], next: [queued(3), ran(3)] };
    expect(judgeNextOrder({ expected: runs, played: { ...played, firstSent: false }, orders }).status).toBe("failed");
    expect(judgeNextOrder({ expected: runs, played: { ...played, queuedShown: false }, orders }).reason).toBe(
      "the order bar never showed the next order queued",
    );
  });

  it("is blocked, not failed, when the army has nothing to order", () => {
    const orders = { commands: [], next: [] };
    expect(judgeNextOrder({ expected: runs, played: { army: null }, orders }).status).toBe("blocked");
    const short = { army: "Army 1", targets: null, scanned: [{ verb: "short" }, { verb: null }] };
    expect(judgeNextOrder({ expected: runs, played: short, orders })).toEqual({
      status: "blocked",
      reason: "the army cannot pay for an order (the order bar shows a short cost)",
    });
  });
});

describe("assertInTargetGame", () => {
  const frontier = { chainId: "0x4445", gameId: 1 };

  it("reads the game a route is in", () => {
    expect(gameOfPath("/g/0x4445/4/map")).toEqual({ chainId: "0x4445", gameId: 4 });
    expect(gameOfPath("/results/0x4445-4?end")).toEqual({ chainId: "0x4445", gameId: 4 });
    expect(gameOfPath("/profile")).toBeNull();
  });

  it("refuses to play when the home page's call to action led to another game than the target", () => {
    expect(() => assertInTargetGame("/g/0x4445/4/hex", frontier)).toThrow(
      "entered game 4 on 0x4445, not the target game 1 on 0x4445: no order was sent",
    );
    expect(() => assertInTargetGame("/results/0x4445-4?end", frontier)).toThrow("entered game 4 on 0x4445");
    expect(() => assertInTargetGame("/profile", frontier)).toThrow("entered /profile, not the target game 1");
    expect(assertInTargetGame("/g/0x004445/1/map", frontier)).toEqual({ chainId: "0x004445", gameId: 1 });
  });
});

describe("judgeBurst", () => {
  const trace = (sequence, entityId, phase, wallTimeMs, details) => ({
    sequence,
    entityId,
    phase,
    wallTimeMs,
    details,
  });
  const played = { startedAt: 1_000, targets: [{ army: 7 }, { army: 8 }], burst: [{ army: 7 }, { army: 8 }] };
  const armyMovement = [
    trace(1, 7, "move_requested", 500, { actionType: "move" }),
    trace(2, 7, "move_requested", 1_100, { actionType: "move" }),
    trace(3, 8, "move_requested", 1_250, { actionType: "explore" }),
    trace(4, 7, "tx_response_received", 1_220),
    trace(5, 7, "tx_confirmed", 1_300),
    trace(6, 8, "tx_response_received", 1_370),
    trace(7, 7, "movement_started", 1_310),
    trace(8, 8, "tx_confirmed", 1_460),
  ];
  // An explore may leave its army where it stood: it shows as its reveal rendered.
  const clientActions = [
    { operation: "explore_reveal", entityId: 8, phases: { click: 400, rendered: 600 } },
    { operation: "explore_reveal", entityId: 8, phases: { click: 1_250, rendered: 1_490 } },
  ];

  it("times each order from its right-click to its answer, Herald's status and its move or its reveal on screen", () => {
    expect(judgeBurst(played, { armyMovement, clientActions })).toEqual({
      status: "completed",
      spanMs: 150,
      orders: [
        { army: 7, order: "move", requestedAt: 1_100, answeredMs: 120, confirmedMs: 200, visibleMs: 210 },
        { army: 8, order: "explore", requestedAt: 1_250, answeredMs: 120, confirmedMs: 210, visibleMs: 240 },
      ],
    });
  });

  it("fails a burst whose explore never rendered its reveal, and blocks one with a single army", () => {
    expect(judgeBurst(played, { armyMovement, clientActions: clientActions.slice(0, 1) })).toMatchObject({
      status: "failed",
      reason: "army 8's order never showed on screen",
    });
    expect(judgeBurst({ ...played, targets: [{ army: 7 }] }, { armyMovement, clientActions })).toMatchObject({
      status: "blocked",
      reason: "1 armies offered an order: a burst needs two",
    });
  });
});

it("groups a window's pipelines by the material three names them after, most first", () => {
  expect(
    pipelinesByMaterial([
      [1, "renderPipeline_Fleet Ownership sail_165"],
      [2, "renderPipeline_Fleet Ownership sail_166"],
      [3, "renderPipeline_Terrain ground_9"],
    ]),
  ).toEqual({ "Fleet Ownership sail": 2, "Terrain ground": 1 });
});

it("adds up the time the page waited on each kind of program's link, longest first", () => {
  expect(
    linkWaitsByKind([
      [1, 120.04, "gl 1 out color"],
      [2, 900.26, "gl 1 out terrainTint"],
      [3, 80.02, "gl 1 out color"],
    ]),
  ).toEqual({ "gl 1 out terrainTint": 900.3, "gl 1 out color": 200.1 });
});
