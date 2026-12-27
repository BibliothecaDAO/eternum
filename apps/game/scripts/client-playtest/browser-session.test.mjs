// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { JSDOM } from "jsdom";

import { afterEach, expect, it, vi } from "vitest";

import {
  createBrowserSession,
  modelPathOf,
  screenPoint,
  serveModelOverrides,
  setViewport,
} from "./browser-session.mjs";
import { wordAt } from "../words-table.mjs";

const { spawnSync } = vi.hoisted(() => ({ spawnSync: vi.fn(() => ({ status: 0, stdout: "", stderr: "" })) }));
vi.mock("node:child_process", async (original) => ({ ...(await original()), spawnSync }));

it("rounds fractional offsets once for tap, hover, right-click and both double-click paths", () => {
  spawnSync.mockClear();
  const browser = createBrowserSession("pointer-proof", { profile: "/tmp/pointer-proof" });
  const offset = [10.6, -20.4];
  browser.tap(offset);
  browser.hover(offset);
  browser.rightClick(offset);
  browser.doubleClick(offset);
  // Each command follows the session's launch settings, which end with the browser's flags.
  const commands = spawnSync.mock.calls.map(([, args]) => args.slice(args.indexOf("--args") + 2));
  expect(commands).toEqual([
    ["batch", "mouse move 971 520", "mouse down", "mouse up"],
    ["mouse", "move", "971", "520"],
    ["batch", "mouse move 971 520", "mouse down right", "mouse up right"],
    ["batch", "mouse move 971 520", "mouse down", "mouse up", "mouse move 971 520", "mouse down", "mouse up"],
    [
      "eval",
      'document.elementFromPoint(971, 520)?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true, view: window, detail: 2, clientX: 971, clientY: 520 })) ?? false',
    ],
  ]);
});

it("drives a browser already running through its DevTools address in a tab of its own, closing only that tab and its connection", () => {
  spawnSync.mockClear();
  const browser = createBrowserSession("remote-proof", { cdpUrl: "http://127.0.0.1:9400", initScript: "/probe.js" });
  browser.openOwnTab();
  browser.run(["get", "url"]);
  browser.close();

  expect(spawnSync.mock.calls.map(([, args]) => args.slice(args.indexOf("--session")))).toEqual([
    ["--session", "remote-proof", "--cdp", "http://127.0.0.1:9400", "--init-script", "/probe.js", "tab", "new"],
    ["--session", "remote-proof", "--cdp", "http://127.0.0.1:9400", "--init-script", "/probe.js", "get", "url"],
    ["--session", "remote-proof", "--cdp", "http://127.0.0.1:9400", "--init-script", "/probe.js", "tab", "close"],
    ["--session", "remote-proof", "--cdp", "http://127.0.0.1:9400", "--init-script", "/probe.js", "close"],
  ]);
});

it("opens no tab of its own in a browser it launched", () => {
  spawnSync.mockClear();
  createBrowserSession("local-proof", { profile: "/tmp/local-proof" }).openOwnTab();

  expect(spawnSync).not.toHaveBeenCalled();
});

const made = [];
afterEach(() => made.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })));

/** A DevTools connection that records what the page was answered and lets a test pause a request. */
function fakeDevTools() {
  const sent = [];
  let listener = () => {};
  return {
    sent,
    onEvent: (callback) => (listener = callback),
    send: async (method, params) => sent.push({ method, params }),
    pause: (requestId, url) => listener({ method: "Fetch.requestPaused", params: { requestId, request: { url } } }),
  };
}

it("names a deployed model by its path below models, without its content hash", () => {
  expect(modelPathOf("https://play.realms.party/models/frontier/painted/hearth.cf0fab2c01b9.glb")).toBe(
    "frontier/painted/hearth.glb",
  );
  expect(modelPathOf("https://127.0.0.1:4174/models/realms/city.glb")).toBe("realms/city.glb");
});

it("answers a model found in the override directory with its bytes, and lets every other request through", async () => {
  const directory = mkdtempSync(join(tmpdir(), "model-overrides-"));
  made.push(directory);
  mkdirSync(join(directory, "realms"));
  writeFileSync(join(directory, "realms/city.glb"), "heavier city");
  const devTools = fakeDevTools();

  const served = await serveModelOverrides(devTools, directory);
  devTools.pause("a", "https://play.realms.party/models/realms/city.0123456789ab.glb");
  devTools.pause("b", "https://play.realms.party/models/frontier/painted/city.0123456789ab.glb");

  expect(devTools.sent[0]).toEqual({
    method: "Fetch.enable",
    params: { patterns: [{ urlPattern: "*.glb*", requestStage: "Request" }] },
  });
  const [fulfilled, passed] = devTools.sent.slice(1);
  expect(fulfilled.method).toBe("Fetch.fulfillRequest");
  expect(fulfilled.params.requestId).toBe("a");
  expect(Buffer.from(fulfilled.params.body, "base64").toString()).toBe("heavier city");
  expect(passed).toEqual({ method: "Fetch.continueRequest", params: { requestId: "b" } });
  expect(served()).toEqual(["realms/city.glb"]);
});

it("aims a press in whole pixels on a page of odd size, as agent-browser's mouse takes no fraction", () => {
  setViewport({ width: 412, height: 915 });
  expect(screenPoint([0, 0])).toEqual([206, 458]);
  expect(screenPoint([-10, 3])).toEqual([196, 461]);
  setViewport({ width: 1920, height: 1080 });
});

it("refuses a launch option on one command, which would relaunch the browser without the page's settings", () => {
  const browser = createBrowserSession("launch-option", { profile: join(tmpdir(), "never-launched") });

  for (const option of ["--ignore-https-errors", "--args", "--headed", "--init-script"]) {
    expect(() => browser.run(["open", "https://127.0.0.1:4173/", option])).toThrow(
      `${option} launches the browser: give it to createBrowserSession, not one command`,
    );
  }
});

it("writes every still as JPEG at quality 90 and refuses a name that says otherwise", () => {
  spawnSync.mockClear();
  const browser = createBrowserSession("still-proof", { profile: "/tmp/still-proof" });
  browser.screenshot("/out/step.jpg");

  expect(spawnSync.mock.calls.map(([, args]) => args.slice(args.indexOf("--args") + 2))).toEqual([
    ["screenshot", "--screenshot-format", "jpeg", "--screenshot-quality", "90", "/out/step.jpg"],
  ]);
  expect(() => browser.screenshot("/out/step.png")).toThrow(
    "a still is written as JPEG: name it .jpg, not /out/step.png",
  );
  expect(spawnSync).toHaveBeenCalledTimes(1);
});

it.each([
  ["Realm", "hex", "Realm"],
  ["Veil", "map", "World"],
])("observes the place the place switch names (%s) before the tab bar's lit scene", (place, scene, lit) => {
  const dom = new JSDOM(
    `<div role="tablist" data-place-switch data-place="${place}"><button role="tab">Realm</button></div><nav aria-label="Places"><button aria-current="page">${lit}</button></nav>`,
    { url: `https://play.test/game/${scene}`, runScripts: "outside-only" },
  );
  dom.window.__rendererDiagnostics = { sceneName: scene };
  spawnSync.mockImplementationOnce((_command, args) => {
    const expression = args[args.indexOf("eval") + 1];
    return { status: 0, stdout: JSON.stringify(dom.window.eval(expression)), stderr: "" };
  });
  try {
    expect(createBrowserSession("pill-proof", { profile: "/tmp/pill-proof" }).observe()).toMatchObject({
      scene,
      place,
    });
  } finally {
    dom.window.close();
  }
});

it.each([
  ["shut", ["batch", "find"]],
  ["open", ["find"]],
])("reaches Settings when the Menu that lists it is %s", (menu, sent) => {
  const settings = wordAt("settingsWord");
  const dom = new JSDOM(
    `<nav aria-label="Places"><button aria-label="Menu">Menu</button></nav>${menu === "open" ? `<section aria-label="Menu"><button aria-label="${settings}"></button></section>` : ""}`,
    { url: "https://play.test/game/map", runScripts: "outside-only" },
  );
  const silent = spawnSync.getMockImplementation();
  spawnSync.mockClear();
  spawnSync.mockImplementation((_command, args) => {
    const at = args.indexOf("eval");
    return { status: 0, stdout: at < 0 ? "" : JSON.stringify(dom.window.eval(args[at + 1]) ?? null), stderr: "" };
  });
  try {
    createBrowserSession("menu-proof", { profile: "/tmp/menu-proof" }).tapPlace(settings);
    const verbs = spawnSync.mock.calls.flatMap(([, args]) => args.filter((arg) => ["batch", "find"].includes(arg)));
    expect(verbs).toEqual(sent);
  } finally {
    spawnSync.mockImplementation(silent);
    dom.window.close();
  }
});

it.each(["Deep", "Hollow"])(
  "observes the phone's visible %s layer rather than inferring Map from its switch",
  (layer) => {
    const dom = new JSDOM(
      `<div data-surface-deep-switch><button role="tab" aria-selected="false">Surface</button><button role="tab" aria-selected="true" aria-haspopup="menu">${layer}</button></div><nav aria-label="Places"><button data-switch="realm">Realm</button></nav>`,
      {
        url: "https://play.test/game/map",
        runScripts: "outside-only",
      },
    );
    dom.window.__rendererDiagnostics = { sceneName: "map" };
    spawnSync.mockImplementationOnce((_command, args) => {
      const expression = args[args.indexOf("eval") + 1];
      return { status: 0, stdout: JSON.stringify(dom.window.eval(expression)), stderr: "" };
    });
    try {
      expect(createBrowserSession("layer-proof", { profile: "/tmp/layer-proof" }).observe()).toMatchObject({
        scene: "map",
        rendered: "map",
        place: layer,
      });
    } finally {
      dom.window.close();
    }
  },
);

it.each([
  ["while the gate still stands over the world", ' data-place="gate"', ["world-interactive"], false],
  ["before the world is interactive", "", ["overlay-ready"], false],
  ["once the gate has left", "", ["overlay-ready", "world-interactive"], true],
])("calls the game playable only when a press reaches it: %s", (_when, place, reached, playable) => {
  const dom = new JSDOM(`<html${place}><body></body></html>`, {
    url: "https://play.test/game/map",
    runScripts: "outside-only",
  });
  dom.window.__eternumGameEntryTimeline = reached.map((name) => ({ name }));
  spawnSync.mockImplementationOnce((_command, args) => {
    const expression = args[args.indexOf("eval") + 1];
    return { status: 0, stdout: JSON.stringify(dom.window.eval(expression)), stderr: "" };
  });
  try {
    expect(createBrowserSession("gate-proof", { profile: "/tmp/gate-proof" }).observe().playable).toBe(playable);
  } finally {
    dom.window.close();
  }
});

it("reads a page whose document has not begun as not yet playable", () => {
  const dom = new JSDOM("", { url: "https://play.test/game/map", runScripts: "outside-only" });
  dom.window.document.documentElement.remove();
  spawnSync.mockImplementationOnce((_command, args) => ({
    status: 0,
    stdout: JSON.stringify(dom.window.eval(args[args.indexOf("eval") + 1])),
    stderr: "",
  }));
  try {
    expect(createBrowserSession("bare-page", { profile: "/tmp/bare-page" }).observe().playable).toBe(false);
  } finally {
    dom.window.close();
  }
});

it("reads unlocked inline depth tabs from viewChoices with exact catalog labels", () => {
  const dom = new JSDOM(
    `<div data-surface-deep-switch><button role="tab" aria-label="Realm" aria-selected="false">Realm</button><button role="tab" aria-label="Surface" aria-selected="false">Surface</button><button role="tab" data-depth="1" aria-label="Veil" aria-selected="true">Veil</button><button role="tab" data-depth="2" aria-label="Hollow" aria-selected="false">Hollow</button><button role="tab" data-depth="3" aria-label="Deep" aria-selected="false" disabled>Deep</button></div>`,
    { url: "https://play.test/game/map", runScripts: "outside-only" },
  );
  spawnSync.mockImplementationOnce((_command, args) => {
    const expression = args[args.indexOf("eval") + 1];
    return { status: 0, stdout: JSON.stringify(dom.window.eval(expression)), stderr: "" };
  });
  try {
    expect(createBrowserSession("choices-proof", { profile: "/tmp/choices-proof" }).viewChoices()).toEqual([
      { word: "Veil", shown: true },
      { word: "Hollow", shown: false },
    ]);
  } finally {
    dom.window.close();
  }
});
