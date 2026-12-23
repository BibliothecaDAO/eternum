import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

import { serveClientAtOrigin } from "./client-at-origin.mjs";
import { coldLinksScript } from "./cold-links.mjs";
import { Cancelled } from "./run-owner.mjs";
import { readUntil, watchFor } from "./wait.mjs";
import {
  LAB_PAGE_READY,
  distribution,
  flattenScalars,
  linkWaitsByKind,
  pipelinesByMaterial,
  round,
  spread,
  summarizeGpuMemory,
} from "./evidence.mjs";
import { GAME_PLAYABLE } from "../proof-wait.mjs";
import { wordAt } from "../words-table.mjs";
import { sharedWords } from "@bibliothecadao/types";
import { GRAPHICS_QUALITIES, writeGraphicsPreferences } from "../../src/three/graphics-preferences.ts";
import { CAMERA_ZOOM_STORAGE_KEY } from "../../src/hooks/store/use-camera-zoom-store.ts";

const PROBE_SOURCE = readFileSync(new URL("./probe.js", import.meta.url), "utf8");
const ENTRY_WAIT_MS = 120_000;
const freshLinkSalt = () => 1 + Math.floor(Math.random() * 1e9);
const SCENE_WAIT_MS = 30_000;
const MENU_WAIT_MS = 5_000;
const STILL_MS = 20_000;
const PROFILE_MS = 5_000;
const PROFILE_SAMPLE_US = 5_000;
const SLOW_LINK_MS = 500;
const PROFILE_WAIT_MS = 60_000;
const POLL_MS = 250;
const CALL_WAIT_MS = 15_000;
const MB = 1024 * 1024;
const HEAP_SAMPLE_EVERY_MINUTES = 5;
const SCENE_HOLD_MS = 10_000;
const PAN_THERE_AND_BACK = ["KeyD", "KeyD", "KeyS", "KeyS", "KeyA", "KeyA", "KeyW", "KeyW"];
const PAN_MS_PER_KEY = 1_500;
const PANS_AWAY_AND_BACK = 10;
const SNAPSHOT_WAIT_MS = 300_000;

const graphicsWrites = (choice) => {
  const writes = [];
  writeGraphicsPreferences({ setItem: (key, value) => writes.push([key, value]) }, choice);
  return writes;
};
const [[GRAPHICS_KEY]] = graphicsWrites({ quality: GRAPHICS_QUALITIES[0], shadows: true });
const DEFAULT_CAMERA = `localStorage.removeItem(${JSON.stringify(CAMERA_ZOOM_STORAGE_KEY)});`;
const seededGraphics = (choice) =>
  graphicsWrites(choice)
    .map(([key, value]) => `localStorage.setItem(${JSON.stringify(key)}, ${JSON.stringify(value)});`)
    .join("");

async function openDeviceTab(cdpUrl, owner, graphics, linkSalt) {
  const { webSocketDebuggerUrl } = await (await fetch(new URL("/json/version", cdpUrl))).json();
  const address = new URL(webSocketDebuggerUrl);
  address.host = new URL(cdpUrl).host;
  const socket = new WebSocket(address);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = () => reject(new Error(`Could not reach the device's DevTools at ${cdpUrl}`));
  });
  const replies = new Map();
  const listeners = new Map();
  let nextId = 0;
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) replies.get(message.id)?.(message);
    else listeners.get(message.method)?.(message.params);
  };
  const send = (method, params = {}, sessionId, waitMs = CALL_WAIT_MS) =>
    new Promise((resolve, reject) => {
      nextId += 1;
      AbortSignal.timeout(waitMs).addEventListener("abort", () =>
        reject(new Error(`${method}: the device did not answer`)),
      );
      replies.set(nextId, (reply) => {
        if (reply.error) reject(new Error(`${method}: ${reply.error.message}`));
        else resolve(reply.result);
      });
      socket.send(JSON.stringify({ id: nextId, method, params, sessionId }));
    });
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const tab = (method, params, waitMs) => send(method, params, sessionId, waitMs);
  for (const domain of ["Page", "Runtime", "Network", "Performance"]) await tab(`${domain}.enable`);
  await send("Target.activateTarget", { targetId });
  await tab("Page.bringToFront");
  await tab("Page.addScriptToEvaluateOnNewDocument", { source: PROBE_SOURCE });
  await tab("Page.addScriptToEvaluateOnNewDocument", { source: DEFAULT_CAMERA });
  if (graphics) await tab("Page.addScriptToEvaluateOnNewDocument", { source: seededGraphics(graphics) });
  if (linkSalt) await tab("Page.addScriptToEvaluateOnNewDocument", { source: coldLinksScript(linkSalt) });
  const evaluate = async (expression) =>
    (await tab("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })).result.value;
  return {
    tab,
    evaluate,
    listen: (method, listener) => {
      listeners.set(method, listener);
      return () => listeners.delete(method);
    },
    pause: owner.sleep,
    awayFor: async (ms) => {
      const away = await send("Target.createTarget", { url: "about:blank" });
      await send("Target.activateTarget", { targetId: away.targetId });
      try {
        await watchFor(ms, { pause: owner.sleep });
      } finally {
        await send("Target.activateTarget", { targetId });
        await tab("Page.bringToFront");
        await send("Target.closeTarget", { targetId: away.targetId }).catch(() => undefined);
      }
    },
    targetId,
    browserUrl: address.href,
    close: async () => {
      await send("Target.closeTarget", { targetId }).catch(() => undefined);
      socket.close();
    },
  };
}

async function waitFor(device, expression, timeoutMs) {
  const read = () => device.evaluate(expression).catch(() => null);
  return (await readUntil(read, Boolean, timeoutMs, { everyMs: POLL_MS, pause: device.pause })) || null;
}

const ENTERED = `(() => {
  const entry = (window.__eternumGameEntryTimeline ?? []).find((milestone) => milestone.name === "world-interactive");
  if (!${GAME_PLAYABLE}) return null;
  const loads = performance.getEntriesByType("resource");
  return {
    interactiveMs: Math.round(entry.timestamp),
    syncMs: window.__eternumGameEntryDurations?.["initial-sync"] ?? null,
    renderer: window.__rendererDiagnostics?.activeMode ?? window.__rendererDiagnostics?.mode ?? null,
    fallbackReason: window.__rendererDiagnostics?.fallbackReason ?? null,
    graphics: localStorage.getItem(${JSON.stringify(GRAPHICS_KEY)}),
    gpuValidationErrors: window.__rendererDiagnostics?.gpuTelemetry?.uncapturedErrorCount ?? 0,
    steps: Object.fromEntries(window.__eternumGameEntryTimeline.map((milestone) => [milestone.name, Math.round(milestone.timestamp)])),
    requests: loads.length,
    wireMb: loads.reduce((total, load) => total + (load.transferSize || 0), 0) / ${MB},
  };
})()`;

async function enterTheGame(device, url, cold) {
  await device.tab("Network.setCacheDisabled", { cacheDisabled: cold });
  await device.tab("Page.navigate", { url });
  const entered = await waitFor(device, ENTERED, ENTRY_WAIT_MS);
  return entered ? { ...entered, wireMb: round(entered.wireMb) } : { interactiveMs: null };
}

const gpuValidationErrorCount = async (device) =>
  (await device.evaluate("window.__rendererDiagnostics?.gpuTelemetry?.uncapturedErrorCount ?? 0")) ?? 0;

async function holdStill(device) {
  const from = await device.evaluate("performance.now()");
  const errorsBefore = await gpuValidationErrorCount(device);
  await watchFor(STILL_MS, { pause: device.pause });
  return framesSince(device, from, errorsBefore);
}

async function panAwayAndBack(device) {
  const from = await device.evaluate("performance.now()");
  const errorsBefore = await gpuValidationErrorCount(device);
  for (let pan = 0; pan < PANS_AWAY_AND_BACK; pan += 1) {
    for (const key of PAN_THERE_AND_BACK) {
      await device.evaluate(`window.__playtest.pan(${JSON.stringify([key])}, ${PAN_MS_PER_KEY})`);
    }
  }
  return framesSince(device, from, errorsBefore);
}

async function framesSince(device, from, errorsBefore) {
  const to = await device.evaluate("performance.now()");
  const probe = JSON.parse(await device.evaluate(`window.__playtest.read(${from})`));
  const intervals = probe.frames.slice(1).map((t, index) => t - probe.frames[index]);
  const frameMs = distribution(intervals) ?? {};
  const longFrames = probe.loafs.filter((loaf) => loaf.start >= from);
  const gpuWork = (kind) => round(probe.gpu.reduce((total, frame) => total + (frame?.[kind] ?? 0), 0));
  const perFrame = (values) => {
    const { p50, p95 } = distribution(values) ?? {};
    return { p50, p95 };
  };
  return {
    visible: await device.evaluate("document.visibilityState"),
    shadersCompiled: gpuWork("shaders"),
    programsLinked: gpuWork("pipelines"),
    programKinds: pipelinesByMaterial(probe.pipelineLabels),
    gpuCallMs: gpuWork("callMs"),
    uploadedMb: round(gpuWork("uploadBytes") / MB),
    frameMs: { p50: round(frameMs.p50), p95: round(frameMs.p95), p99: round(frameMs.p99) },
    fps: round(intervals.length / ((to - from) / 1000)),
    drawnFps: round(probe.draws.slice(1).filter((draws) => draws > 0).length / ((to - from) / 1000)),
    drawCalls: perFrame(probe.draws),
    triangles: perFrame(probe.vertices.map((vertices) => vertices / 3)),
    frameScriptMs: perFrame(probe.callbackMs),
    gpuFrameMs: perFrame(probe.gpuDoneMs),
    gpuMemory: summarizeGpuMemory(probe.gpuMemory),
    longFrames: longFrames.length,
    worstLongFrameMs: round(Math.max(0, ...longFrames.map((loaf) => loaf.durationMs))),
    longFrameMs: longFrameCost(longFrames),
    gpuValidationErrors: (await gpuValidationErrorCount(device)) - errorsBefore,
    longFrameScripts: longFrameScripts(longFrames),
    ...(await memory(device)),
  };
}

async function memory(device) {
  const { metrics } = await device.tab("Performance.getMetrics");
  const metric = (name) => metrics.find((entry) => entry.name === name)?.value ?? null;
  return { heapMb: round(metric("JSHeapUsedSize") / MB), domNodes: metric("Nodes") };
}

const pressAt = (selector) => `(() => {
  const control = document.querySelector(${JSON.stringify(selector)});
  if (!control) return null;
  performance.clearMarks("scene:hex:presentable");
  performance.clearMarks("scene:map:presentable");
  const pressedAt = performance.now();
  control.click();
  return pressedAt;
})()`;

const REALM = wordAt("realm");
const CHAT = wordAt("chatWord");
const OPEN_CHAT = `(document.querySelector('[data-chat-strip]') ?? document.querySelector('[aria-label="Places"] button[aria-label="${CHAT}"]'))`;
const CLOSE_CHAT = `document.querySelector('[data-chat-pane] button[aria-label="${wordAt("close")}"]')?.click()`;
const [SURFACE, ...LOWER_LAYERS] = sharedWords.layerNames;
const REALM_BUTTON = `[data-place-switch] button[aria-label="${REALM}"]`;
const OPEN_LAYER_MENU = `document.querySelector('[data-place-pill][aria-expanded="false"]')?.click() ?? null`;
const layerRow = (word) => `[data-surface-deep-switch] [role="tab"][aria-label="${word}"]:not(:disabled)`;

async function pressLayerRow(device, word) {
  await device.evaluate(OPEN_LAYER_MENU);
  await waitFor(device, `Boolean(document.querySelector('[data-surface-deep-switch] [role="tab"]'))`, MENU_WAIT_MS);
  return device.evaluate(pressAt(layerRow(word)));
}

const presentedAt = (scene) => `performance.getEntriesByName("scene:${scene}:presentable").at(-1)?.startTime ?? null`;

async function sceneShown(device, pressedAt, scene, missing) {
  if (pressedAt === null) return { switchMs: null, missing };
  const shownAt = await waitFor(device, presentedAt(scene), SCENE_WAIT_MS);
  return switchTimed(device, pressedAt, shownAt);
}

const goToRealm = async (device) => sceneShown(device, await device.evaluate(pressAt(REALM_BUTTON)), "hex", REALM);

const goToSurface = async (device) => sceneShown(device, await pressLayerRow(device, SURFACE), "map", SURFACE);

const lastWorkerAnswer = (workers, pressedAt, shownAt) => {
  const answers = workers.filter((work) => work.kind === "answered" && work.t <= shownAt).map((work) => work.t);
  return answers.length ? Math.round(Math.max(...answers) - pressedAt) : null;
};

async function switchTimed(device, pressedAt, shownAt) {
  if (shownAt === null) return { switchMs: null };
  const probe = JSON.parse(await device.evaluate(`window.__playtest.read(${pressedAt})`));
  const downloads = probe.resources.filter((load) => load.start >= pressedAt && load.start <= shownAt);
  const links = probe.programLinks.filter(([t]) => t <= shownAt);
  return {
    switchMs: Math.round(shownAt - pressedAt),
    programsLinked: probe.gpu
      .filter((_, index) => probe.frames[index] <= shownAt)
      .reduce((total, frame) => total + (frame?.pipelines ?? 0), 0),
    blockedMs: round(
      probe.loafs.filter((loaf) => loaf.start <= shownAt).reduce((total, loaf) => total + loaf.durationMs, 0),
    ),
    downloads: downloads.length,
    wireMb: round(downloads.reduce((total, load) => total + (load.transferBytes || 0), 0) / MB),
    lastDownloadMs: downloads.length ? Math.round(Math.max(...downloads.map((load) => load.end)) - pressedAt) : 0,
    programKinds: pipelinesByMaterial(probe.pipelineLabels.filter(([t]) => t <= shownAt)),
    programCodeShapes: new Set(probe.programCodeShapes.filter(([t]) => t <= shownAt).map(([, shape]) => shape)).size,
    linkWaitMs: round(links.reduce((total, [, ms]) => total + ms, 0)),
    linkWaitsByKind: linkWaitsByKind(links),
    workersStarted: probe.workers.filter((work) => work.kind === "started" && work.t <= shownAt).length,
    lastWorkerAnswerMs: lastWorkerAnswer(probe.workers, pressedAt, shownAt),
  };
}

async function holdChatOpen(device, evidenceDir, distDir) {
  const opened = await device.evaluate(
    `(() => { const toggle = ${OPEN_CHAT}; toggle?.click(); return Boolean(toggle); })()`,
  );
  if (!opened) return { missing: CHAT };
  console.log(JSON.stringify({ chatHold: "open", at: new Date().toISOString() }));
  const open = await holdStill(device);
  await device.evaluate(WITHOUT_BACKDROP_BLUR);
  console.log(JSON.stringify({ chatHold: "open without blur", at: new Date().toISOString() }));
  const withoutBlur = await holdStill(device);
  await device.evaluate(`document.getElementById("bench-without-blur")?.remove()`);
  const profiled = await attempt(() => profileOpenChat(device, evidenceDir, distDir));
  const rows = await device.evaluate(`document.querySelectorAll("[data-message-id]").length`);
  await device.evaluate(CLOSE_CHAT);
  console.log(JSON.stringify({ chatHold: "closed", at: new Date().toISOString() }));
  return { ...open, rows, withoutBlur, profiled };
}

async function profileOpenChat(device, evidenceDir, distDir) {
  const { samples, scripts } = await profiled(device, { evidenceDir, distDir, name: "chat-open" }, () =>
    watchFor(PROFILE_MS, { pause: device.pause }),
  );
  return { samples, scripts };
}

async function profiled(device, { evidenceDir, distDir, name }, work) {
  await device.tab("Profiler.enable");
  await device.tab("Profiler.setSamplingInterval", { interval: PROFILE_SAMPLE_US });
  await device.tab("Profiler.start");
  const result = await work();
  const { profile } = await device.tab("Profiler.stop", {}, PROFILE_WAIT_MS);
  mkdirSync(evidenceDir, { recursive: true });
  writeFileSync(join(evidenceDir, `${name}.cpuprofile`), JSON.stringify(profile));
  const scripts = [...new Set(profile.nodes.map((node) => node.callFrame.url).filter(isBuiltScript))];
  for (const url of distDir ? scripts : []) copySourceMap(url, distDir, evidenceDir);
  return { result, samples: profile.samples.length, scripts: scripts.length };
}

const isBuiltScript = (url) => /\/assets\/[^/]+\.js$/.test(url);

function copySourceMap(url, distDir, evidenceDir) {
  const file = basename(new URL(url).pathname);
  const map = join(distDir, "assets", `${file}.map`);
  if (existsSync(map)) copyFileSync(map, join(evidenceDir, `${file}.map`));
}

const WITHOUT_BACKDROP_BLUR = `(() => {
  const style = document.createElement("style");
  style.id = "bench-without-blur";
  style.textContent = "*, *::before, *::after { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }";
  document.head.append(style);
})()`;

const longFrameCost = (longFrames) => {
  const sum = (part) => longFrames.reduce((total, loaf) => total + part(loaf), 0);
  return {
    script: round(sum((loaf) => loaf.scriptMs)),
    styleAndLayout: round(sum((loaf) => loaf.styleLayoutMs)),
    rest: round(sum((loaf) => Math.max(0, loaf.durationMs - loaf.scriptMs - loaf.styleLayoutMs))),
  };
};

function longFrameScripts(longFrames) {
  const byScript = {};
  for (const { fn, invoker, source, durationMs } of longFrames.flatMap((loaf) => loaf.scripts)) {
    const name = `${fn || invoker} ${source}`;
    byScript[name] = (byScript[name] ?? 0) + durationMs;
  }
  const top = Object.entries(byScript)
    .sort((left, right) => right[1] - left[1])
    .slice(0, 5);
  return Object.fromEntries(top.map(([name, ms]) => [name, round(ms)]));
}

async function timeEachLayer(device, keepStill) {
  const layers = {};
  for (const layer of LOWER_LAYERS) {
    const switched = await attempt(() => switchLayer(device, layer));
    if (!switched.switchMs) continue;
    layers[layer] = { ...switched, still: await attempt(() => holdStill(device)) };
    await keepStill(layer.toLowerCase());
  }
  if (Object.keys(layers).length > 0) await attempt(() => switchLayer(device, SURFACE));
  return layers;
}
const PLACE_NOW = `document.querySelector("[data-place-switch]")?.dataset.place ?? document.querySelector('[data-surface-deep-switch] [role="tab"][aria-selected="true"]')?.textContent.trim() ?? null`;

async function switchLayer(device, word) {
  const pressedAt = await pressLayerRow(device, word);
  if (pressedAt === null) return { switchMs: null, missing: word };
  const shownAt = await waitFor(
    device,
    `(${PLACE_NOW}) === ${JSON.stringify(word)} ? performance.now() : null`,
    SCENE_WAIT_MS,
  );
  return switchTimed(device, pressedAt, shownAt);
}

async function programsAroundEntry(device, interactiveAt) {
  const { pipelineLabels, programCodeShapes, programLinks } = JSON.parse(
    await device.evaluate("window.__playtest.read(0)"),
  );
  const before = pipelineLabels.filter(([t]) => t < interactiveAt);
  const linksBefore = programLinks.filter(([t]) => t < interactiveAt);
  const after = pipelineLabels.filter(([t]) => t >= interactiveAt);
  const kindsBefore = new Set(before.map(([, kind]) => kind));
  return {
    beforeReady: before.length,
    beforeReadyCodeShapes: new Set(programCodeShapes.filter(([t]) => t < interactiveAt).map(([, shape]) => shape)).size,
    afterReady: after.length,
    afterReadyOfAKindBuiltBefore: after.filter(([, kind]) => kindsBefore.has(kind)).length,
    beforeReadyLinkWaitMs: round(linksBefore.reduce((total, [, ms]) => total + ms, 0)),
    beforeReadyLinkWaitsByKind: linkWaitsByKind(linksBefore),
  };
}

async function comeBackAfter(device, minutes) {
  const pageBefore = await device.evaluate("performance.timeOrigin");
  await device.awayFor(minutes * 60_000);
  const pageAfter = await device.evaluate("performance.timeOrigin");
  if (pageAfter !== pageBefore) {
    const entered = await waitFor(device, ENTERED, ENTRY_WAIT_MS);
    return { reloaded: true, interactiveMs: entered?.interactiveMs ?? null };
  }
  const backAt = await device.evaluate("performance.now()");
  const heardAt = await waitFor(
    device,
    `JSON.parse(window.__playtest.read(${backAt})).messages.find((message) => message.arrived >= ${backAt})?.arrived ?? null`,
    SCENE_WAIT_MS,
  );
  return {
    reloaded: false,
    firstHeraldMessageMs: heardAt === null ? null : Math.round(heardAt - backAt),
    still: await attempt(() => holdStill(device)),
  };
}

async function saveStill(device, dir, name) {
  const { data } = await device.tab("Page.captureScreenshot", { format: "png" });
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${name}.png`), Buffer.from(data, "base64"));
  return { still: name };
}

async function saveEntryLinks(device, dir, entry) {
  const { programLinks } = JSON.parse(await device.evaluate("window.__playtest.read(0)"));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `entry-links-${entry}.json`), JSON.stringify(programLinks));
  return { links: programLinks.length };
}

async function saveLabStill(device, gameUrl, path, dir, index) {
  await device.tab("Page.navigate", { url: new URL(`/lab/${path}`, gameUrl).href });
  if (!(await waitFor(device, LAB_PAGE_READY, ENTRY_WAIT_MS))) return { missing: path };
  await holdStill(device);
  return saveStill(device, dir, `lab-${index + 1}`);
}

async function saveSlowPrograms(device, dir) {
  const links = JSON.parse(await device.evaluate(`window.__playtest.slowLinks(${SLOW_LINK_MS})`));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "slow-programs.json"), JSON.stringify(links));
  return { slowPrograms: links.length };
}

async function heapOverPlay(device, minutes, evidenceDir) {
  const samples = [];
  let realmSwitches = [];
  for (let minute = 0; minute <= minutes; minute += 1) {
    const startedAt = Date.now();
    if (minute % HEAP_SAMPLE_EVERY_MINUTES === 0 || minute === minutes) {
      samples.push({
        ...(await retainedHeap(device, minute)),
        realmSwitchMs: distribution(realmSwitches)?.p50 ?? null,
      });
      realmSwitches = [];
      if (isSnapshotMinute(minute, minutes)) await saveHeapSnapshot(device, evidenceDir, minute);
    }
    if (minute === minutes) break;
    realmSwitches.push((await playAMinute(device)).switchMs);
    await watchFor(Math.max(0, 60_000 - (Date.now() - startedAt)), { pause: device.pause });
  }
  return samples;
}

async function playAMinute(device) {
  const realm = await goToRealm(device);
  await watchFor(SCENE_HOLD_MS, { pause: device.pause });
  await goToSurface(device);
  await device.evaluate(`window.__playtest.pan(${JSON.stringify(PAN_THERE_AND_BACK)}, ${PAN_MS_PER_KEY})`);
  return realm;
}

const isSnapshotMinute = (minute, minutes) =>
  minute === HEAP_SAMPLE_EVERY_MINUTES || (minute === minutes && minute > HEAP_SAMPLE_EVERY_MINUTES);

async function saveHeapSnapshot(device, dir, minute) {
  const chunks = [];
  const stopListening = device.listen("HeapProfiler.addHeapSnapshotChunk", ({ chunk }) => chunks.push(chunk));
  try {
    await device.tab("HeapProfiler.takeHeapSnapshot", { reportProgress: false }, SNAPSHOT_WAIT_MS);
  } finally {
    stopListening();
  }
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `heap-${minute}min.heapsnapshot`), chunks.join(""));
}

async function retainedHeap(device, minute) {
  await device.evaluate("window.__playtest.forget()");
  await device.tab("HeapProfiler.collectGarbage");
  return { minute, ...(await memory(device)) };
}

const unlessCancelled = (error) => {
  if (error instanceof Cancelled) throw error;
  return { error: error.message };
};

const attempt = (measure) => measure().catch(unlessCancelled);

async function measureOnDevice({
  owner,
  cdpUrl,
  gameUrl,
  heapMinutes,
  awayMinutes,
  distDir,
  evidenceDir,
  profileEntry,
  graphics,
  labStills,
  coldLinks,
}) {
  const device = await openDeviceTab(cdpUrl, owner, graphics, coldLinks ? freshLinkSalt() : null);
  const keepStill = (name) => attempt(() => saveStill(device, evidenceDir, name));
  const build = distDir
    ? await serveClientAtOrigin({
        cdpUrl: device.browserUrl,
        targetId: device.targetId,
        distDir,
        origin: gameUrl,
        codeOnly: true,
      })
    : null;
  try {
    const inProfile = (name, work) =>
      profileEntry ? profiled(device, { evidenceDir, distDir, name }, work).then(({ result }) => result) : work();
    const cold = await attempt(() => inProfile("entry", () => enterTheGame(device, gameUrl, true)));
    const mapStill = await attempt(() => inProfile("map-still", () => holdStill(device)));
    const entryPrograms = cold.interactiveMs
      ? await attempt(() => programsAroundEntry(device, cold.interactiveMs))
      : null;
    const coldEntryLinks = await attempt(() => saveEntryLinks(device, evidenceDir, "cold"));
    await keepStill("map");
    const mapStillAgain = await attempt(() => holdStill(device));
    const chatOpen = await attempt(() => holdChatOpen(device, evidenceDir, distDir));
    const layers = await timeEachLayer(device, keepStill);
    const realm = await attempt(() => inProfile("realm-press", () => goToRealm(device)));
    const realmStill = realm.switchMs ? await attempt(() => holdStill(device)) : null;
    if (realmStill) await keepStill("realm");
    const slowPrograms = await attempt(() => saveSlowPrograms(device, evidenceDir));
    const map = await attempt(() => goToSurface(device));
    const pans = await attempt(() => inProfile("pans", () => panAwayAndBack(device)));
    const warm = await attempt(() => enterTheGame(device, gameUrl, false));
    const warmEntryLinks = await attempt(() => saveEntryLinks(device, evidenceDir, "warm"));
    const heap = await attempt(() => heapOverPlay(device, heapMinutes, evidenceDir));
    const returns = {};
    for (const minutes of awayMinutes) returns[`${minutes}min`] = await attempt(() => comeBackAfter(device, minutes));
    const labPages = [];
    for (const [index, path] of labStills.entries())
      labPages.push(await attempt(() => saveLabStill(device, gameUrl, path, evidenceDir, index)));
    return {
      evidence: { coldEntryLinks, slowPrograms, warmEntryLinks, labPages },
      returns,
      cold,
      mapStill,
      entryPrograms,
      mapStillAgain,
      chatOpen,
      layers,
      realm,
      realmStill,
      map,
      pans,
      warm,
      heap,
    };
  } finally {
    await build?.stop();
    await device.close();
  }
}

const liveFrontierGames = async (baseUrl) => {
  const { shard } = await (await fetch(new URL("/api/directory", baseUrl))).json();
  return shard.games
    .filter((game) => game.mode === "frontier" && game.status === "Live")
    .map((game) => ({
      name: game.name,
      url: new URL(`/g/${shard.chainId}/${game.game_id}/map`, baseUrl).href,
    }));
};

const heapTrend = (heap) =>
  heap.length > 1 ? round((heap.at(-1).heapMb - heap[0].heapMb) / (heap.at(-1).minute - heap[0].minute)) : null;

const labTarget = (baseUrl, scenario) => ({
  name: `lab-${scenario}`,
  url: new URL(`/lab/game?scenario=${scenario}`, baseUrl).href,
});

export async function runDevicePasses({
  owner,
  record,
  games,
  cdpUrl,
  baseUrl,
  iterations,
  heapMinutes,
  awayMinutes = [],
  distDir,
  labScenarios,
  benchDir,
  profileEntry = false,
  graphics = null,
  labStills = [],
  coldLinks = false,
}) {
  const everyTarget = labScenarios
    ? labScenarios.map((scenario) => labTarget(baseUrl, scenario))
    : [...(await liveFrontierGames(baseUrl)), labTarget(baseUrl, "deep")];
  const unknown = (games ?? []).filter((name) => !everyTarget.some((game) => game.name === name));
  if (unknown.length > 0) {
    throw new Error(
      `--games names no target: ${unknown.join(", ")}; the targets are ${everyTarget.map((game) => game.name).join(", ")}`,
    );
  }
  const targets = games ? everyTarget.filter((game) => games.includes(game.name)) : everyTarget;
  for (const game of targets) {
    const runs = [];
    for (let iteration = 1; iteration <= iterations; iteration += 1) {
      const measured = await measureOnDevice({
        owner,
        cdpUrl,
        gameUrl: game.url,
        heapMinutes,
        awayMinutes,
        distDir,
        evidenceDir: join(benchDir, `evidence-${game.name}-${iteration}`),
        profileEntry,
        graphics,
        labStills,
        coldLinks,
      }).catch(unlessCancelled);
      runs.push({
        iteration,
        ...measured,
        retainedHeapMbPerMinute: Array.isArray(measured.heap) ? heapTrend(measured.heap) : null,
      });
    }
    const scalars = runs.map(({ heap, ...run }) => flattenScalars(run));
    const keys = [...new Set(scalars.flatMap((one) => Object.keys(one)))].sort();
    record({
      name: `device-${game.name}`,
      game,
      iterations: runs,
      summary: Object.fromEntries(keys.map((key) => [key, spread(scalars.map((one) => one[key]))])),
      exitCode: runs.every((run) => !run.error && run.cold?.interactiveMs) ? 0 : 1,
    });
  }
}

export const formatDevicePass = (pass) =>
  [
    `${pass.name} (${pass.iterations.length} runs${
      pass.iterations.some((run) => run.error)
        ? `, errors: ${pass.iterations
            .map((run) => run.error)
            .filter(Boolean)
            .join("; ")}`
        : ""
    })`,
    ...Object.entries(pass.summary)
      .filter(([, value]) => value)
      .map(([key, value]) => `  ${key}: ${value.median} [${value.min}-${value.max}] n=${value.n}`),
  ].join("\n");
