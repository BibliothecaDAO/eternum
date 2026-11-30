import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { serveClientAtOrigin } from "./client-at-origin.mjs";
import { Cancelled } from "./run-owner.mjs";
import { distribution, flattenScalars, pipelinesByMaterial, round, spread } from "./evidence.mjs";
import { wordAt } from "../words-table.mjs";
import { LAYER_NAMES } from "@bibliothecadao/types";

const PROBE_SOURCE = readFileSync(new URL("./probe.js", import.meta.url), "utf8");
const ENTRY_WAIT_MS = 120_000;
const SCENE_WAIT_MS = 30_000;
const STILL_MS = 20_000;
const POLL_MS = 250;
const CALL_WAIT_MS = 15_000;
const MB = 1024 * 1024;
const HEAP_SAMPLE_EVERY_MINUTES = 5;
const SCENE_HOLD_MS = 10_000;
const PAN_THERE_AND_BACK = ["KeyD", "KeyD", "KeyS", "KeyS", "KeyA", "KeyA", "KeyW", "KeyW"];
const PAN_MS_PER_KEY = 1_500;
const SNAPSHOT_WAIT_MS = 300_000;

async function openDeviceTab(cdpUrl, owner) {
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
      const unanswered = setTimeout(() => reject(new Error(`${method}: the device did not answer`)), waitMs);
      replies.set(nextId, (reply) => {
        clearTimeout(unanswered);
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
  const evaluate = async (expression) =>
    (await tab("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })).result.value;
  return {
    tab,
    evaluate,
    listen: (method, listener) => {
      listeners.set(method, listener);
      return () => listeners.delete(method);
    },
    sleep: (ms) => owner.sleep(ms),
    awayFor: async (ms) => {
      const away = await send("Target.createTarget", { url: "about:blank" });
      await send("Target.activateTarget", { targetId: away.targetId });
      try {
        await owner.sleep(ms);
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
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    const value = await device.evaluate(expression).catch(() => null);
    if (value) return value;
    await device.sleep(POLL_MS);
  }
  return null;
}

const ENTERED = `(() => {
  const entry = (window.__eternumGameEntryTimeline ?? []).find((milestone) => milestone.name === "world-interactive");
  if (!entry) return null;
  const loads = performance.getEntriesByType("resource");
  return {
    interactiveMs: Math.round(entry.timestamp),
    syncMs: window.__eternumGameEntryDurations?.["initial-sync"] ?? null,
    renderer: window.__rendererDiagnostics?.activeMode ?? window.__rendererDiagnostics?.mode ?? null,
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

async function holdStill(device) {
  const from = await device.evaluate("performance.now()");
  await device.sleep(STILL_MS);
  const probe = JSON.parse(await device.evaluate(`window.__playtest.read(${from})`));
  const intervals = probe.frames.slice(1).map((t, index) => t - probe.frames[index]);
  const frameMs = distribution(intervals) ?? {};
  const longFrames = probe.loafs.filter((loaf) => loaf.start >= from);
  const gpuWork = (kind) => round(probe.gpu.reduce((total, frame) => total + (frame?.[kind] ?? 0), 0));
  return {
    visible: await device.evaluate("document.visibilityState"),
    shadersCompiled: gpuWork("shaders"),
    programsLinked: gpuWork("pipelines"),
    programKinds: pipelinesByMaterial(probe.pipelineLabels),
    gpuCallMs: gpuWork("callMs"),
    uploadedMb: round(gpuWork("uploadBytes") / MB),
    frameMs: { p50: round(frameMs.p50), p95: round(frameMs.p95), p99: round(frameMs.p99) },
    fps: round(intervals.length / (STILL_MS / 1000)),
    longFrames: longFrames.length,
    worstLongFrameMs: round(Math.max(0, ...longFrames.map((loaf) => loaf.durationMs))),
    ...(await memory(device)),
  };
}

async function memory(device) {
  const { metrics } = await device.tab("Performance.getMetrics");
  const metric = (name) => metrics.find((entry) => entry.name === name)?.value ?? null;
  return { heapMb: round(metric("JSHeapUsedSize") / MB), domNodes: metric("Nodes") };
}

const pressPlace = (names) => `(() => {
  const names = ${JSON.stringify(names)};
  const control = [...document.querySelectorAll("button, [role=tab], a")].find((element) =>
    names.some((name) => element.textContent.trim().startsWith(name) || element.getAttribute("aria-label")?.startsWith(name)),
  );
  if (!control) return null;
  performance.clearMarks("scene:hex:presentable");
  performance.clearMarks("scene:map:presentable");
  const pressedAt = performance.now();
  control.click();
  return pressedAt;
})()`;

const presentedAt = (scene) => `performance.getEntriesByName("scene:${scene}:presentable").at(-1)?.startTime ?? null`;

async function switchScene(device, names, scene) {
  const pressedAt = await device.evaluate(pressPlace(names));
  if (pressedAt === null) return { switchMs: null, missing: names[0] };
  const shownAt = await waitFor(device, presentedAt(scene), SCENE_WAIT_MS);
  return switchTimed(device, pressedAt, shownAt);
}

const lastWorkerAnswer = (workers, pressedAt, shownAt) => {
  const answers = workers.filter((work) => work.kind === "answered" && work.t <= shownAt).map((work) => work.t);
  return answers.length ? Math.round(Math.max(...answers) - pressedAt) : null;
};

async function switchTimed(device, pressedAt, shownAt) {
  if (shownAt === null) return { switchMs: null };
  const probe = JSON.parse(await device.evaluate(`window.__playtest.read(${pressedAt})`));
  const downloads = probe.resources.filter((load) => load.start >= pressedAt && load.start <= shownAt);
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
    workersStarted: probe.workers.filter((work) => work.kind === "started" && work.t <= shownAt).length,
    lastWorkerAnswerMs: lastWorkerAnswer(probe.workers, pressedAt, shownAt),
  };
}

const [SURFACE, ...LOWER_LAYERS] = LAYER_NAMES;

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
  await device.evaluate(`document.querySelector('[data-place-pill][aria-expanded="false"]')?.click() ?? null`);
  await device.sleep(500);
  const pressedAt = await device.evaluate(`(() => {
    const tab = [...document.querySelectorAll('[role="tab"], button')].find((element) => element.textContent.trim().startsWith(${JSON.stringify(word)}));
    if (!tab) return null;
    const pressedAt = performance.now();
    tab.click();
    return pressedAt;
  })()`);
  if (pressedAt === null) return { switchMs: null, missing: word };
  const shownAt = await waitFor(
    device,
    `(${PLACE_NOW}) === ${JSON.stringify(word)} ? performance.now() : null`,
    SCENE_WAIT_MS,
  );
  return switchTimed(device, pressedAt, shownAt);
}

async function programsAroundEntry(device, interactiveAt) {
  const { pipelineLabels, programCodeShapes } = JSON.parse(await device.evaluate("window.__playtest.read(0)"));
  const before = pipelineLabels.filter(([t]) => t < interactiveAt);
  const after = pipelineLabels.filter(([t]) => t >= interactiveAt);
  const kindsBefore = new Set(before.map(([, kind]) => kind));
  return {
    beforeReady: before.length,
    beforeReadyCodeShapes: new Set(programCodeShapes.filter(([t]) => t < interactiveAt).map(([, shape]) => shape)).size,
    afterReady: after.length,
    afterReadyOfAKindBuiltBefore: after.filter(([, kind]) => kindsBefore.has(kind)).length,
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
    await device.sleep(Math.max(0, 60_000 - (Date.now() - startedAt)));
  }
  return samples;
}

async function playAMinute(device) {
  const realm = await switchScene(device, [wordAt("REALM")], "hex");
  await device.sleep(SCENE_HOLD_MS);
  await switchScene(device, [wordAt("WORLD"), LAYER_NAMES[0]], "map");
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

const foundingStep = (playItem) => `(() => {
  if ((window.__eternumGameEntryTimeline ?? []).some((milestone) => milestone.name === "world-interactive")) return "playing";
  const create = [...document.querySelectorAll("button")].find((button) => button.textContent.trim() === ${JSON.stringify(wordAt("COUNTDOWN_WORDS.create"))} && !button.disabled);
  if (create) { create.click(); return "create"; }
  const orders = [...document.querySelectorAll(".aspect-picker__order")];
  if (orders.length > 0 && !orders.some((order) => order.hasAttribute("data-chosen"))) { orders[0].click(); return "order"; }
  const aspect = [...document.querySelectorAll(".app-aspect-card")].find((card) => !card.disabled);
  if (aspect) { aspect.click(); return "aspect"; }
  const verb = document.querySelector('[data-play-item="${playItem}"] :is([data-play-verb="play"], [data-play-verb="resume"]):not([disabled])');
  if (verb) { verb.click(); return verb.dataset.playVerb; }
  return null;
})()`;

async function foundARealmIfNone(owner, cdpUrl, baseUrl, game) {
  const device = await openDeviceTab(cdpUrl, owner);
  const pressed = [];
  try {
    await device.tab("Page.navigate", { url: new URL("/", baseUrl).href });
    const startedAt = Date.now();
    while (Date.now() - startedAt < ENTRY_WAIT_MS) {
      const step = await device.evaluate(foundingStep(game.playItem)).catch(() => null);
      if (step === "playing") return { pressed, playing: true };
      if (step && pressed.at(-1) !== step) pressed.push(step);
      await device.sleep(2_000);
    }
    return { pressed, playing: false };
  } finally {
    await device.close();
  }
}

const unlessCancelled = (error) => {
  if (error instanceof Cancelled) throw error;
  return { error: error.message };
};

const attempt = (measure) => measure().catch(unlessCancelled);

async function measureOnDevice({ owner, cdpUrl, gameUrl, heapMinutes, awayMinutes, distDir, evidenceDir }) {
  const device = await openDeviceTab(cdpUrl, owner);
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
    const cold = await attempt(() => enterTheGame(device, gameUrl, true));
    const mapStill = await attempt(() => holdStill(device));
    const entryPrograms = cold.interactiveMs
      ? await attempt(() => programsAroundEntry(device, cold.interactiveMs))
      : null;
    await keepStill("map");
    const mapStillAgain = await attempt(() => holdStill(device));
    const layers = await timeEachLayer(device, keepStill);
    const realm = await attempt(() => switchScene(device, [wordAt("REALM")], "hex"));
    const realmStill = realm.switchMs ? await attempt(() => holdStill(device)) : null;
    if (realmStill) await keepStill("realm");
    const map = await attempt(() => switchScene(device, [wordAt("WORLD"), LAYER_NAMES[0]], "map"));
    const warm = await attempt(() => enterTheGame(device, gameUrl, false));
    const heap = await attempt(() => heapOverPlay(device, heapMinutes, evidenceDir));
    const returns = {};
    for (const minutes of awayMinutes) returns[`${minutes}min`] = await attempt(() => comeBackAfter(device, minutes));
    return {
      returns,
      cold,
      mapStill,
      entryPrograms,
      mapStillAgain,
      layers,
      realm,
      realmStill,
      map,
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
      playItem: `${shard.chainId}:${game.game_id}`,
      url: new URL(`/g/${shard.chainId}/${game.game_id}/map`, baseUrl).href,
    }));
};

const heapTrend = (heap) =>
  heap.length > 1 ? round((heap.at(-1).heapMb - heap[0].heapMb) / (heap.at(-1).minute - heap[0].minute)) : null;

const labTarget = (baseUrl, scenario) => ({
  name: `lab-${scenario}`,
  playItem: null,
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
    const founding = game.playItem
      ? await foundARealmIfNone(owner, cdpUrl, baseUrl, game).catch(unlessCancelled)
      : null;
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
      founding,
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
