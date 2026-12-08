import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { distribution, flattenScalars, round, spread, sum } from "./evidence.mjs";

const MINUTE_MS = 60_000;
const PARTIAL_MINUTE_MS = 1_000;
const MISSED_FRAME_MS = 1000 / 30;
const BOUND_SHARE = 0.8;
const DISPLAY_FRAME_MS = 1000 / 60;
const DISPLAY_SHARE = 1.1;
const SESSION_STEPS = ["session", "play"];
const WARM_ENTRY_STEPS = ["reload-on-map", "reload-page"];
const BACK_STEP = "back-";
const APP_ACTION_STEP = "app-";
const SNAPSHOT_TYPES = ["snapshot", "scope"];
const LIVE_TYPES = ["head", "diff"];
const MB = 1024 * 1024;

export function readPassTranscripts(runDir) {
  return readdirSync(runDir)
    .filter((name) => name.endsWith("-transcript.json") && !name.includes("-ally-"))
    .map((name) => JSON.parse(readFileSync(join(runDir, name), "utf8")))
    .sort((left, right) => left.iteration - right.iteration);
}

export function measureIteration(transcript) {
  return {
    iteration: transcript.iteration,
    ok: transcript.ok,
    error: transcript.error,
    gpu: transcript.gpu,
    coldEntry: measureColdEntry(transcript),
    warmEntry: measureWarmEntry(transcript),
    exploring: measureSession(transcript),
    resumes: measureResumes(transcript),
    appActions: measureAppActions(transcript),
    reloads: transcript.reloads ?? [],
    crashes: transcript.crashes ?? [],
    pageLife: transcript.pageLife ?? [],
    steps: (transcript.steps ?? []).map(measureStepFrames),
  };
}

function measureStepFrames(step) {
  return {
    name: step.name,
    status: step.verdict?.status ?? null,
    frameMs: step.frames?.ms ?? null,
    scriptMs: step.frameCallbackMs ?? null,
    gpuMs: step.gpuDoneMs ?? null,
    draws: step.drawCalls ?? null,
    kTriangles: step.vertices ? { p50: round(step.vertices.p50 / 3000), max: round(step.vertices.max / 3000) } : null,
    longFrames: step.longFrames ? { count: step.longFrames.count, worstMs: step.longFrames.worstMs } : null,
    programs: step.gpu?.pipelines ?? null,
    uploadedMb: step.gpu?.uploadMb ?? null,
    heapFalls: step.heap?.falls ?? null,
    census: step.played?.parts
      ? { whole: step.played.whole, parts: step.played.parts, unweighed: step.played.unweighed ?? [] }
      : null,
  };
}

const STEP_BUDGET_COLUMNS = [
  ["frame p50", "frameMs.p50"],
  ["frame p95", "frameMs.p95"],
  ["frame max", "frameMs.max"],
  ["script p50", "scriptMs.p50"],
  ["script p95", "scriptMs.p95"],
  ["GPU p50", "gpuMs.p50"],
  ["GPU p95", "gpuMs.p95"],
  ["draws p50", "draws.p50"],
  ["draws max", "draws.max"],
  ["ktris p50", "kTriangles.p50"],
  ["ktris max", "kTriangles.max"],
  ["long n", "longFrames.count"],
  ["long worst", "longFrames.worstMs"],
  ["programs", "programs"],
  ["upload MB", "uploadedMb"],
  ["GC falls", "heapFalls.count"],
];

const valueAt = (record, path) => path.split(".").reduce((value, key) => value?.[key], record);

export function summarizeStepBudget(iterations) {
  const names = [...new Set(iterations.flatMap((iteration) => (iteration.steps ?? []).map((step) => step.name)))];
  return names.map((name) => {
    const runs = iterations.map((iteration) => iteration.steps?.find((step) => step.name === name)).filter(Boolean);
    return {
      name,
      completed: runs.filter((run) => run.status === "completed").length,
      runs: runs.length,
      columns: Object.fromEntries(
        STEP_BUDGET_COLUMNS.map(([label, path]) => [label, spread(runs.map((run) => valueAt(run, path)))]),
      ),
    };
  });
}

export function formatCensus(iterations) {
  return iterations.flatMap((iteration) =>
    (iteration.steps ?? [])
      .filter((step) => step.census)
      .flatMap((step) => [
        `  ${step.name}, run ${iteration.iteration}: the scene rendered until the GPU finished, ms per frame, ` +
          `${step.census.whole.frameMs} (CPU ${step.census.whole.cpuMs}, ${step.census.whole.draws} draws); ` +
          "each part on, then off, and what it saves:",
        ...step.census.parts.map(
          (part) =>
            `    ${part.label}: ${part.on.frameMs} -> ${part.off.frameMs}, saves ${part.savedMs}, ` +
            `CPU ${part.on.cpuMs} -> ${part.off.cpuMs}` +
            `${Number.isFinite(part.triangles) ? ` (${part.triangles} triangles, ${part.meshes} meshes)` : ""}`,
        ),
        ...step.census.unweighed.map(
          (part) =>
            `    not weighed, ${part.label}: drew ${part.on.draws} then ${part.off.draws} draws, ${part.ownDraws} of them its own, ` +
            "so the rest of the scene changed with it",
        ),
      ]),
  );
}

export function formatStepBudget(budget) {
  if (budget.length === 0) return [];
  const cell = (value) =>
    value ? (value.min === value.max ? `${value.median}` : `${value.median} [${value.min}-${value.max}]`) : "-";
  const rows = [
    ["step", "done", ...STEP_BUDGET_COLUMNS.map(([label]) => label)],
    ...budget.map((step) => [
      step.name,
      `${step.completed}/${step.runs}`,
      ...STEP_BUDGET_COLUMNS.map(([label]) => cell(step.columns[label])),
    ]),
  ];
  const widths = rows[0].map((_, column) => Math.max(...rows.map((row) => row[column].length)));
  return [
    "  per step, ms and counts per frame, median [min-max] over runs:",
    ...rows.map((row) => `  ${row.map((value, column) => value.padEnd(widths[column])).join("  ")}`.trimEnd()),
  ];
}

export function summarizePass(iterations) {
  const scalars = iterations.map(({ coldEntry, warmEntry, exploring, resumes, appActions }) =>
    flattenScalars({ coldEntry, warmEntry, exploring: exploring && withoutTimelines(exploring), resumes, appActions }),
  );
  const keys = [...new Set(scalars.flatMap((one) => Object.keys(one)))].sort();
  return Object.fromEntries(keys.map((key) => [key, spread(scalars.map((one) => one[key]))]));
}

function measureColdEntry(transcript) {
  const readyMs = transcript.game?.page
    ? transcript.metrics?.labPageReadyMs
    : milestoneAt(transcript.milestones, "world-interactive");
  return { readyMs: readyMs ?? null, ...measureDownloads(transcript.bootWindow?.loads) };
}

function measureWarmEntry(transcript) {
  const step = transcript.steps?.find((one) => WARM_ENTRY_STEPS.includes(one.name));
  if (!step) return null;
  const readyMs = step.played?.readyMs ?? milestoneAt(step.played?.milestones, "world-interactive");
  return { readyMs: readyMs ?? null, ...measureDownloads(step.loads) };
}

function measureDownloads(loads) {
  if (!loads) return {};
  const kind = (name) => loads.byKind?.[name] ?? { count: 0, kb: 0 };
  return {
    requests: loads.count,
    wireMb: toMbFromKb(loads.wireKb),
    unpackedMb: toMbFromKb(loads.kb),
    modelRequests: kind("model").count,
    modelMb: toMbFromKb(kind("model").kb),
    textureRequests: kind("texture").count,
    textureMb: toMbFromKb(kind("texture").kb),
  };
}

function measureSession(transcript) {
  const recorded = transcript.probes?.find(({ step }) => SESSION_STEPS.includes(step));
  if (!recorded?.probe) return null;
  const { probe } = recorded;
  const window = sessionWindow(probe, recorded.step);
  const frames = framesWithin(probe, window);
  const intervals = frameIntervals(probe, frames);
  const longFrames = probe.loafs.filter((loaf) => loaf.start >= window.from && loaf.start < window.to);
  const minutes = (window.to - window.from) / MINUTE_MS;
  const frameMs = distribution(intervals);
  const frameScriptMs = distribution(frames.map((index) => probe.callbackMs?.[index]));
  const gpuFrameMs = distribution(frames.map((index) => probe.gpuDoneMs?.[index]));
  return {
    minutes: round(minutes),
    frameMs,
    missedFramesPerMinute: round(intervals.filter((ms) => ms > MISSED_FRAME_MS).length / minutes),
    longFrames: {
      count: longFrames.length,
      perMinute: round(longFrames.length / minutes),
      totalMs: round(sum(longFrames.map((loaf) => loaf.durationMs))),
      blockingMs: round(sum(longFrames.map((loaf) => loaf.blockingMs))),
      worstMs: round(Math.max(0, ...longFrames.map((loaf) => loaf.durationMs))),
    },
    drawCalls: distribution(frames.map((index) => probe.draws[index])),
    triangles: distribution(frames.map((index) => probe.vertices?.[index] / 3)),
    frameScriptMs,
    gpuFrameMs,
    heapMb: trendOf(within(probe.heap, window)),
    gpuMemoryMb: trendOf(within(probe.gpuMemoryOverTime ?? [], window)),
    boundBy: boundOf({ frameMs, frameScriptMs, gpuFrameMs }),
    byMinute: timelineByMinute(probe, window, intervals, frames),
    byMove: framesByMove(probe, window),
  };
}

function measureResumes(transcript) {
  return Object.fromEntries(
    (transcript.probes ?? [])
      .filter(({ step }) => step.startsWith(BACK_STEP))
      .map(({ step, probe }) => {
        const played = transcript.steps?.find((one) => one.name === step)?.played;
        return [
          step.slice(BACK_STEP.length),
          probe && Number.isFinite(played?.backAt)
            ? { ...measureResume(probe, played.backAt), reopened: played.reopened ? 1 : 0 }
            : null,
        ];
      }),
  );
}

function measureAppActions(transcript) {
  return Object.fromEntries(
    (transcript.steps ?? [])
      .filter((step) => step.name.startsWith(APP_ACTION_STEP) && step.verdict?.status === "completed")
      .map(({ name, verdict }) => [
        name,
        Object.fromEntries(Object.entries(verdict).filter(([, value]) => typeof value === "number")),
      ]),
  );
}

function measureResume(probe, backAt) {
  const messages = probe.messages.filter((message) => message.arrived >= backAt);
  const caughtUp = caughtUpMessage(messages);
  const frames = probe.frames.filter((t) => t >= backAt);
  const longFrames = probe.loafs.filter((loaf) => loaf.start >= backAt);
  const ofTypes = (types) => messages.filter((message) => types.includes(message.type));
  return {
    firstFrameMs: frames.length ? round(frames[0] - backAt) : null,
    firstMessageMs: messages.length ? round(messages[0].arrived - backAt) : null,
    reconnects: ofTypes(["hello"]).length,
    caughtUpMs: caughtUp ? round(caughtUp.end - backAt) : null,
    snapshotMb: round(sum(ofTypes(SNAPSHOT_TYPES).map((message) => message.bytes)) / MB),
    diffs: ofTypes(["diff"]).length,
    diffMb: round(sum(ofTypes(["diff"]).map((message) => message.bytes)) / MB),
    handlingMs: round(sum(messages.map((message) => message.end - message.start))),
    longFrames: {
      count: longFrames.length,
      totalMs: round(sum(longFrames.map((loaf) => loaf.durationMs))),
      worstMs: round(Math.max(0, ...longFrames.map((loaf) => loaf.durationMs))),
    },
  };
}

function caughtUpMessage(messages) {
  const hello = messages.findLast((message) => message.type === "hello");
  const after = hello ? messages.slice(messages.indexOf(hello) + 1) : messages;
  return after.find(
    (message) =>
      message.type === "snapshot_end" ||
      (LIVE_TYPES.includes(message.type) && (!hello || message.block >= hello.block)),
  );
}

function sessionWindow(probe, step) {
  const from = probe.steps.find((one) => one.name === step)?.t ?? 0;
  const to = probe.steps.find((one) => one.name === `${step}:end`)?.t ?? probe.now;
  return { from, to };
}

function framesWithin(probe, { from, to }) {
  return probe.frames.flatMap((t, index) => (t >= from && t < to ? [index] : []));
}

function frameIntervals(probe, frames) {
  return frames.filter((index) => index > 0).map((index) => probe.frames[index] - probe.frames[index - 1]);
}

const within = (samples, { from, to }) => samples.filter(([t, value]) => t >= from && t < to && Number.isFinite(value));

function trendOf(samples) {
  if (samples.length === 0) return null;
  const values = samples.map(([, bytes]) => bytes / MB);
  return {
    startMb: round(values[0]),
    endMb: round(values.at(-1)),
    peakMb: round(Math.max(...values)),
    mbPerMinute: round(slopePerMinute(samples.map(([t], index) => [t, values[index]]))),
  };
}

function slopePerMinute(points) {
  if (points.length < 2) return 0;
  const meanT = sum(points.map(([t]) => t)) / points.length;
  const meanValue = sum(points.map(([, value]) => value)) / points.length;
  const covariance = sum(points.map(([t, value]) => (t - meanT) * (value - meanValue)));
  const variance = sum(points.map(([t]) => (t - meanT) ** 2));
  return variance === 0 ? 0 : (covariance / variance) * MINUTE_MS;
}

function boundOf({ frameMs, frameScriptMs, gpuFrameMs }) {
  if (!frameMs) return null;
  if (gpuFrameMs && gpuFrameMs.p50 >= frameMs.p50 * BOUND_SHARE) return "gpu";
  if (frameScriptMs && frameScriptMs.p50 >= frameMs.p50 * BOUND_SHARE) return "main-thread";
  return frameMs.p50 <= DISPLAY_FRAME_MS * DISPLAY_SHARE ? "display" : "unattributed";
}

function timelineByMinute(probe, window, intervals, frames) {
  const minutes = Math.max(1, Math.ceil((window.to - window.from - PARTIAL_MINUTE_MS) / MINUTE_MS));
  return Array.from({ length: minutes }, (_, minute) => {
    const span = {
      from: window.from + minute * MINUTE_MS,
      to: Math.min(window.to, window.from + (minute + 1) * MINUTE_MS),
    };
    const inSpan = frames.filter((index) => probe.frames[index] >= span.from && probe.frames[index] < span.to);
    const spanIntervals = frameIntervals(probe, inSpan);
    return {
      minute: minute + 1,
      frameP95Ms: distribution(spanIntervals)?.p95 ?? null,
      longFrameMs: round(
        sum(
          probe.loafs.filter((loaf) => loaf.start >= span.from && loaf.start < span.to).map((loaf) => loaf.durationMs),
        ),
      ),
      heapMb: round(lastValue(within(probe.heap, span)) / MB),
      gpuMemoryMb: round(lastValue(within(probe.gpuMemoryOverTime ?? [], span)) / MB),
    };
  });
}

const lastValue = (samples) => samples.at(-1)?.[1] ?? Number.NaN;

function framesByMove(probe, window) {
  const marks = (probe.marks ?? []).filter(
    (mark) => mark.name.startsWith("session:") && mark.t >= window.from && mark.t < window.to,
  );
  const byMove = {};
  for (const [index, mark] of marks.entries()) {
    const span = { from: mark.t, to: marks[index + 1]?.t ?? window.to };
    const move = (byMove[mark.name.slice("session:".length)] ??= { intervals: [], longFrameMs: 0 });
    move.intervals.push(...frameIntervals(probe, framesWithin(probe, span)));
    move.longFrameMs += sum(
      probe.loafs.filter((loaf) => loaf.start >= span.from && loaf.start < span.to).map((loaf) => loaf.durationMs),
    );
  }
  return Object.fromEntries(
    Object.entries(byMove).map(([name, { intervals, longFrameMs }]) => [
      name,
      { frameMs: distribution(intervals), longFrameMs: round(longFrameMs) },
    ]),
  );
}

const withoutTimelines = ({ byMinute, byMove, ...exploring }) => exploring;

function milestoneAt(milestones, name) {
  const milestone = (milestones ?? []).find((one) => one.name === name);
  return milestone ? Math.round(milestone.timestamp) : null;
}

const toMbFromKb = (kb) => round(kb / 1024);

const REPORTED_METRICS = [
  ["cold entry to interactive, ms", "coldEntry.readyMs"],
  ["cold entry requests", "coldEntry.requests"],
  ["cold entry downloaded, MB", "coldEntry.wireMb"],
  ["cold entry model requests", "coldEntry.modelRequests"],
  ["cold entry models, MB", "coldEntry.modelMb"],
  ["cold entry texture requests", "coldEntry.textureRequests"],
  ["cold entry textures, MB", "coldEntry.textureMb"],
  ["warm entry to interactive, ms", "warmEntry.readyMs"],
  ["warm entry requests", "warmEntry.requests"],
  ["warm entry downloaded, MB", "warmEntry.wireMb"],
  ["exploring minutes", "exploring.minutes"],
  ["frame interval p50, ms", "exploring.frameMs.p50"],
  ["frame interval p95, ms", "exploring.frameMs.p95"],
  ["frame interval p99, ms", "exploring.frameMs.p99"],
  ["frames over 33 ms per minute", "exploring.missedFramesPerMinute"],
  ["long frames per minute", "exploring.longFrames.perMinute"],
  ["long frames total, ms", "exploring.longFrames.totalMs"],
  ["worst long frame, ms", "exploring.longFrames.worstMs"],
  ["frame script p95, ms", "exploring.frameScriptMs.p95"],
  ["GPU frame p50, ms", "exploring.gpuFrameMs.p50"],
  ["GPU frame p95, ms", "exploring.gpuFrameMs.p95"],
  ["draw calls p50", "exploring.drawCalls.p50"],
  ["draw calls p95", "exploring.drawCalls.p95"],
  ["triangles p50", "exploring.triangles.p50"],
  ["triangles p95", "exploring.triangles.p95"],
  ["JS heap start, MB", "exploring.heapMb.startMb"],
  ["JS heap end, MB", "exploring.heapMb.endMb"],
  ["JS heap peak, MB", "exploring.heapMb.peakMb"],
  ["JS heap trend, MB per minute", "exploring.heapMb.mbPerMinute"],
  ["GPU memory start, MB", "exploring.gpuMemoryMb.startMb"],
  ["GPU memory end, MB", "exploring.gpuMemoryMb.endMb"],
  ["GPU memory peak, MB", "exploring.gpuMemoryMb.peakMb"],
  ["GPU memory trend, MB per minute", "exploring.gpuMemoryMb.mbPerMinute"],
];

export function formatPassTable(pass) {
  const resumeMetrics = Object.keys(pass.summary)
    .filter((key) => key.startsWith("resumes.") || key.startsWith("appActions."))
    .map((key) => [key.slice(key.indexOf(".") + 1).replaceAll(".", " "), key]);
  const rows = [...REPORTED_METRICS, ...resumeMetrics].flatMap(([label, key]) => {
    const value = pass.summary[key];
    return value ? [`  ${label}: ${value.median} [${value.min}-${value.max}] n=${value.n}`] : [];
  });
  const bounds = pass.iterations.map((iteration) => iteration.exploring?.boundBy ?? "-").join(", ");
  const reloads =
    pass.iterations.flatMap((iteration) => iteration.reloads).length +
    sum(
      pass.iterations.flatMap((iteration) => Object.values(iteration.resumes).map((resume) => resume?.reopened ?? 0)),
    );
  const crashes = pass.iterations.flatMap((iteration) => iteration.crashes).length;
  return [
    `${pass.name} (${pass.steps}, exit ${pass.exitCode}, ${pass.iterations.length} runs, GPU ${pass.iterations[0]?.gpu ?? "unknown"})`,
    ...rows,
    `  frames bounded by (per run): ${bounds}`,
    `  reloads: ${reloads}, crashes: ${crashes}`,
    ...formatStepBudget(summarizeStepBudget(pass.iterations)),
    ...formatCensus(pass.iterations),
  ].join("\n");
}
