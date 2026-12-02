import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { JSDOM } from "jsdom";
import { afterEach, expect, it, vi } from "vitest";

import { wordAt } from "../words-table.mjs";
import { runDevicePasses } from "./device-bench.mjs";

const BASE_URL = "https://play.example";
const GAME_URL = `${BASE_URL}/g/0x1/7/map`;

const signedInPage = () => {
  const dom = new JSDOM(
    `<button data-press="create">${wordAt("COUNTDOWN_WORDS.create")}</button>
     <div class="aspect-picker__order" data-press="order"></div>
     <button class="app-aspect-card" data-press="aspect"></button>
     <div data-play-item="0x1:7"><button data-play-verb="play" data-press="play">Play</button></div>
     <button data-day-continue data-press="day summary"></button>
     <button data-press="realm">${wordAt("REALM")}</button>
     <button data-press="map">${wordAt("WORLD")}</button>`,
    { runScripts: "outside-only" },
  );
  const { window } = dom;
  const pressed = [];
  window.document.addEventListener("click", (event) => pressed.push(event.target.dataset.press));
  window.__eternumGameEntryTimeline = [{ name: "world-interactive", timestamp: 1 }];
  const emptyProbe = {
    frames: [],
    loafs: [],
    gpu: [],
    pipelineLabels: [],
    programCodeShapes: [],
    resources: [],
    workers: [],
    messages: [],
  };
  window.__playtest = { read: () => JSON.stringify(emptyProbe), forget: () => undefined, pan: () => undefined };
  window.performance.getEntriesByName = () => [{ startTime: window.performance.now() }];
  window.performance.getEntriesByType = () => [];
  window.performance.clearMarks = () => undefined;
  return { window, pressed };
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

it("opens a signed-in game only by its map link and presses only the realm and map switches, never Play, founding or the day summary", async () => {
  const page = signedInPage();
  const device = fakeDevice(page);
  const records = [];

  await runDevicePasses({
    owner: { sleep: async () => undefined },
    record: (pass) => records.push(pass),
    games: ["testnet-7"],
    cdpUrl: "http://127.0.0.1:9222",
    baseUrl: BASE_URL,
    iterations: 1,
    heapMinutes: 1,
    benchDir: mkdtempSync(join(tmpdir(), "device-bench-")),
  });

  expect(device.navigated).toEqual([GAME_URL, GAME_URL]);
  expect(page.pressed).toEqual(["realm", "map", "realm", "map"]);
  expect(records.map(({ name, exitCode }) => ({ name, exitCode }))).toEqual([
    { name: "device-testnet-7", exitCode: 0 },
  ]);
});
