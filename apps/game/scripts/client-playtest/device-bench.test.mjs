import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sharedWords } from "@bibliothecadao/types";
import { JSDOM } from "jsdom";
import { afterEach, expect, it, vi } from "vitest";

import { wordAt } from "../words-table.mjs";
import { runDevicePasses } from "./device-bench.mjs";

const BASE_URL = "https://play.example";
const GAME_URL = `${BASE_URL}/g/0x1/7/map`;

const [SURFACE, ...LOWER_LAYERS] = sharedWords.layerNames;

const toggleLayerMenu = (document, pressed) => {
  const pill = document.querySelector("[data-place-pill]");
  document.querySelector("[data-surface-deep-switch]")?.remove();
  pill.setAttribute("aria-expanded", String(pressed === pill));
  if (pressed !== pill) return;
  const rows = [
    `<button role="tab" aria-label="${SURFACE}" data-press="map"></button>`,
    ...LOWER_LAYERS.map((layer) => `<button role="tab" aria-label="${layer}" disabled></button>`),
  ];
  pill.insertAdjacentHTML("afterend", `<div data-surface-deep-switch>${rows.join("")}</div>`);
};

const signedInPage = (frameRecord = {}) => {
  const dom = new JSDOM(
    `<button data-press="create">${wordAt("launcherFounding.create")}</button>
     <div class="aspect-picker__order" data-press="order"></div>
     <button class="app-aspect-card" data-press="aspect"></button>
     <div data-play-item="0x1:7"><button data-play-verb="play" data-press="play">Play</button></div>
     <button data-day-continue data-press="day summary"></button>
     <nav aria-label="Places"><button aria-label="${wordAt("chatWord")}" data-press="chat"></button></nav>
     <section data-chat-pane><button aria-label="${wordAt("close")}" data-press="chat closed"></button></section>
     <div data-place-switch data-place="${SURFACE}">
       <button aria-label="${wordAt("realm")}" data-press="realm"></button>
       <button data-place-pill aria-expanded="false" data-press="layer menu"></button>
     </div>`,
    { runScripts: "outside-only", url: BASE_URL },
  );
  const { window } = dom;
  const pressed = [];
  const panned = [];
  window.document.addEventListener("click", (event) => pressed.push(event.target.dataset.press));
  window.document.addEventListener("click", (event) => toggleLayerMenu(window.document, event.target));
  window.__eternumGameEntryTimeline = [{ name: "world-interactive", timestamp: 1 }];
  const emptyProbe = {
    frames: [],
    loafs: [],
    gpu: [],
    draws: [],
    vertices: [],
    callbackMs: [],
    gpuDoneMs: [],
    gpuMemory: { textures: 0, textureBytes: 0, buffers: 0, bufferBytes: 0 },
    pipelineLabels: [],
    programCodeShapes: [],
    programLinks: [],
    resources: [],
    workers: [],
    messages: [],
  };
  window.__playtest = {
    read: () => JSON.stringify({ ...emptyProbe, ...frameRecord }),
    forget: () => undefined,
    pan: (keys) => panned.push(...keys),
    slowLinks: () => "[]",
  };
  window.performance.getEntriesByName = () => [{ startTime: window.performance.now() }];
  window.performance.getEntriesByType = () => [];
  window.performance.clearMarks = () => undefined;
  return { window, pressed, panned };
};

const fakeDevice = (page) => {
  const navigated = [];
  const answer = ({ method, params }) => {
    if (method === "Runtime.evaluate") return { result: { value: page.window.eval(params.expression) } };
    if (method === "Page.navigate") navigated.push(params.url);
    if (method === "Target.createTarget") return { targetId: "tab" };
    if (method === "Target.attachToTarget") return { sessionId: "session" };
    if (method === "Performance.getMetrics") return { metrics: [] };
    if (method === "Page.captureScreenshot") return { data: "" };
    return {};
  };
  class DevToolsSocket {
    constructor() {
      setTimeout(() => this.onopen());
    }
    send(raw) {
      const call = JSON.parse(raw);
      const result = answer(call);
      setTimeout(() => this.onmessage({ data: JSON.stringify({ id: call.id, result }) }));
    }
    close() {}
  }
  const directory = {
    shard: { chainId: "0x1", games: [{ name: "testnet-7", mode: "frontier", status: "Live", game_id: 7 }] },
  };
  const replies = {
    "/json/version": { webSocketDebuggerUrl: "ws://127.0.0.1:9222/devtools/browser/fake" },
    "/api/directory": directory,
  };
  vi.stubGlobal("WebSocket", DevToolsSocket);
  vi.stubGlobal("fetch", async (url) => ({ json: async () => replies[new URL(url).pathname] }));
  return { navigated };
};

afterEach(() => vi.unstubAllGlobals());

const benchOnce = async (heapMinutes, labStills = []) => {
  const records = [];
  await runDevicePasses({
    owner: { sleep: async () => undefined },
    record: (pass) => records.push(pass),
    games: ["testnet-7"],
    cdpUrl: "http://127.0.0.1:9222",
    baseUrl: BASE_URL,
    iterations: 1,
    heapMinutes,
    labStills,
    benchDir: mkdtempSync(join(tmpdir(), "device-bench-")),
  });
  return records;
};

const stepsAway = (keys, [forward, back]) =>
  keys.filter((key) => key === forward).length - keys.filter((key) => key === back).length;

it("opens a signed-in game only by its map link and presses only Chat and the place switch, never Play, founding, the day summary or a locked layer", async () => {
  const page = signedInPage();
  const device = fakeDevice(page);
  const records = await benchOnce(1);

  expect(device.navigated).toEqual([GAME_URL, GAME_URL]);
  expect(page.pressed).toEqual([
    "chat",
    "chat closed",
    "layer menu",
    "realm",
    "layer menu",
    "map",
    "realm",
    "layer menu",
    "map",
  ]);
  expect(records.map(({ name, exitCode }) => ({ name, exitCode }))).toEqual([
    { name: "device-testnet-7", exitCode: 0 },
  ]);
});

it("pans the map away and back ten times, ending where it started", async () => {
  const page = signedInPage();
  fakeDevice(page);

  await benchOnce(0);

  expect(page.panned).toHaveLength(80);
  expect([stepsAway(page.panned, ["KeyD", "KeyA"]), stepsAway(page.panned, ["KeyS", "KeyW"])]).toEqual([0, 0]);
});

it("keeps in the run what each still and link record came to, each lab page's still among them", async () => {
  const page = signedInPage();
  page.window.document.body.insertAdjacentHTML("beforeend", '<div data-debug-route data-ready="true"></div>');
  fakeDevice(page);

  const [record] = await benchOnce(0, ["biomes?camera=ground"]);

  expect(record.iterations[0].evidence).toEqual({
    coldEntryLinks: { links: 0 },
    slowPrograms: { slowPrograms: 0 },
    warmEntryLinks: { links: 0 },
    labPages: [{ still: "lab-1" }],
  });
});

it("reports the draw calls, triangles and GPU time of each still frame, from the probe's own frame record", async () => {
  const page = signedInPage({
    frames: [0, 16, 33],
    draws: [120, 120, 120],
    vertices: [900, 900, 900],
    gpuDoneMs: [9, 9, 9],
  });
  fakeDevice(page);

  const [record] = await benchOnce(0);

  expect(record.iterations[0].mapStill).toMatchObject({
    drawCalls: { p50: 120, p95: 120 },
    triangles: { p50: 300, p95: 300 },
    gpuFrameMs: { p50: 9, p95: 9 },
    gpuMemory: null,
  });
});

it("counts the frames that drew apart from the frames the page was called for, so a frame cap shows as drawn frames", async () => {
  const page = signedInPage({ frames: [0, 8, 16, 24, 32, 40, 48], draws: [0, 61, 0, 61, 0, 61, 0] });
  fakeDevice(page);

  const [record] = await benchOnce(0);

  const { fps, drawnFps } = record.iterations[0].mapStill;
  expect(drawnFps).toBeGreaterThan(0);
  expect(drawnFps / fps).toBeCloseTo(1 / 2, 1);
});

it("reports the WebGPU memory a still holds as the playtest does, buffers kept once its textures are gone", async () => {
  const page = signedInPage({
    frames: [0, 16, 33],
    gpuMemory: { textures: 0, textureBytes: 0, buffers: 3, bufferBytes: 2 * 1024 * 1024 },
  });
  fakeDevice(page);

  const [record] = await benchOnce(0);

  expect(record.iterations[0].mapStill.gpuMemory).toEqual({ textures: 0, textureMb: 0, buffers: 3, bufferMb: 2 });
});
