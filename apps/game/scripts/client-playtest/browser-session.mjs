import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import { SESSION_ARGS, spawnAgentBrowser } from "../lib/agent-browser.mjs";
import { holdPageTouch } from "../lib/page-touch.mjs";
import { wordAt } from "../words-table.mjs";
import { GAME_PLAYABLE } from "../proof-wait.mjs";
import { DESKTOP_MIN_WIDTH, HUD_LAYOUT_EXPRESSION, MAP_SHARE_EXPRESSION } from "./hud-layout.mjs";
import { backOffSync, watchFor } from "./wait.mjs";

const AGENT_BROWSER_RETRIES = 2;
const AGENT_BROWSER_RETRY_DELAY_MS = 2_000;
const RETRYABLE_COMMANDS = new Set(["console", "errors", "eval", "screenshot"]);
const STILL_FORMAT = ["--screenshot-format", "jpeg", "--screenshot-quality", "90"];
const TRANSIENT_FAILURE_PATTERNS = [
  "CDP command timed out",
  "Failed to read: Resource temporarily unavailable",
  "daemon may be busy or unresponsive",
];
/** The page's size, 1920 by 1080 unless the run asks for another (`--viewport`); steps read it as they play. */
export const VIEWPORT = { width: 1920, height: 1080 };

/** Plays the run at another page size. */
export const setViewport = ({ width, height }) => Object.assign(VIEWPORT, { width, height });

/** agent-browser's options that launch the browser; createBrowserSession gives them, never one command. */
const LAUNCH_OPTIONS = new Set([
  "--args",
  "--cdp",
  "--executable-path",
  "--headed",
  "--ignore-https-errors",
  "--init-script",
  "--profile",
  "--webgpu",
]);

/**
 * One agent-browser session on one browser profile: commands as a player gives them, and reads of what the page shows.
 * Every command names the same launch settings. A command whose settings differ relaunches the browser without the
 * page, its viewport or the flags the browser started with, so a command that names one of its own is refused.
 * `chromeArgs` adds flags to the GPU ones; `initScript` runs before each page's own scripts.
 */
const evaluatedOf = (printed) => {
  const parsed = JSON.parse(printed || "null");
  return typeof parsed === "string" ? parsed : JSON.stringify(parsed);
};

export const readOf = (printed) => JSON.parse(evaluatedOf(printed) || "null");

export function createBrowserSession(
  session,
  { cdpUrl = null, chromeArgs = [], executablePath, headed, initScript, profile },
) {
  const sessionArgs = cdpUrl
    ? ["--session", session, "--cdp", cdpUrl, ...(initScript ? ["--init-script", initScript] : [])]
    : [
        "--session",
        session,
        "--profile",
        profile,
        "--ignore-https-errors",
        "--args",
        [...SESSION_ARGS, ...chromeArgs].join(","),
        ...(initScript ? ["--init-script", initScript] : []),
        ...(executablePath ? ["--executable-path", executablePath] : []),
        ...(headed ? ["--headed"] : []),
      ];
  let finger = null;
  const invoke = (commandArgs) => spawnAgentBrowser([...sessionArgs, ...commandArgs], { maxBuffer: 256 * 1024 * 1024 });

  const run = (commandArgs, { allowFailure = false } = {}) => {
    const launchOption = commandArgs.find((arg) => LAUNCH_OPTIONS.has(arg));
    if (launchOption) {
      throw new Error(`${launchOption} launches the browser: give it to createBrowserSession, not one command`);
    }
    let result = invoke(commandArgs);
    for (let retry = 1; retry <= AGENT_BROWSER_RETRIES && isTransientFailure(commandArgs, result); retry += 1) {
      backOffSync(AGENT_BROWSER_RETRY_DELAY_MS * retry);
      result = invoke(commandArgs);
    }
    if (result.status !== 0 && !allowFailure) {
      throw new Error(result.stderr.trim() || result.stdout.trim() || `agent-browser ${commandArgs[0]} failed`);
    }
    return result.stdout.trim();
  };

  // agent-browser prints an evaluated string as JSON; this returns the page's value as the string it was.
  const evaluate = (expression) => evaluatedOf(run(["eval", expression]));
  const read = (expression) => readOf(run(["eval", expression]));
  const pressWhereDrawn = (selector) => {
    if (read(`document.querySelector(${JSON.stringify(selector)}) !== null`)) run(["click", selector]);
  };

  return {
    run,
    eval: evaluate,
    read,
    click: (name) => run(["find", "role", "button", "click", "--name", name, "--exact"]),
    clickTab: (name) => run(["find", "role", "tab", "click", "--name", name, "--exact"]),
    press: (key) => run(["press", key]),
    tap: (offset) => (finger ? finger.tap(screenPoint(offset)) : run(["batch", ...tapCommands(offset)])),
    openRealmCard: () => {
      if (read(`Boolean(document.querySelector('section[data-hud-part][aria-label="${wordAt("realm")}"]'))`)) return;
      pressWhereDrawn(ARMIES_BACK);
      if (!read('Boolean(document.querySelector("[data-frame-realm]"))')) run(["click", '[data-place-key="menu"]']);
      run(["click", '[data-frame-realm]:has([data-store="labor"])']);
    },
    openArmies: () => pressWhereDrawn(ARMIES_DOOR),
    showPlaces: () => pressWhereDrawn(ARMIES_BACK),
    tapPlace: (word) => {
      pressWhereDrawn(ARMIES_BACK);
      const at = read(placeSlotExpression(word));
      if (at) {
        run(["batch", `mouse move ${at.x} ${at.y}`, "mouse down", "mouse up"]);
        return;
      }
      const menu = read(placeSlotExpression("Menu"));
      if (!menu) throw new Error(`The place bar shows no ${word}`);
      const listed = `section[aria-label="Menu"] button[aria-label="${word}"]`;
      if (!read(`Boolean(document.querySelector('${listed}'))`))
        run(["batch", `mouse move ${menu.x} ${menu.y}`, "mouse down", "mouse up"]);
      run(["find", "role", "button", "click", "--name", word, "--exact"]);
    },
    viewChoices: () => read(VIEW_CHOICES_EXPRESSION),
    wheel: (offset, distance) =>
      run(["batch", `mouse move ${screenPoint(offset).join(" ")}`, `mouse wheel ${distance}`]),
    hover: (offset) => run(["mouse", "move", ...screenPoint(offset).map(String)]),
    rightClick: (offset) => run(["batch", ...rightClickCommands(offset)]),
    doubleClick: (offset) => {
      run(["batch", ...tapCommands(offset), ...tapCommands(offset)]);
      // agent-browser's mouse sends each click on its own, so the dblclick a browser fires on the second is sent here.
      evaluate(doubleClickExpression(screenPoint(offset)));
    },
    screenshot: (path) => run(["screenshot", ...STILL_FORMAT, stillPath(path)]),
    observe: () => read(OBSERVE_EXPRESSION),
    orderBar: () => read(ORDER_BAR_EXPRESSION),
    armies: () => {
      pressWhereDrawn(ARMIES_DOOR);
      return read(ARMIES_EXPRESSION);
    },
    hudLayout: () => read(HUD_LAYOUT_EXPRESSION),
    mapShare: () => read(MAP_SHARE_EXPRESSION),
    openOwnTab: () => (cdpUrl ? run(["tab", "new"]) : ""),
    tapWithTouch: () => {
      finger ??= holdPageTouch(session);
    },
    close: () => {
      finger?.close();
      if (cdpUrl) run(["tab", "close"], { allowFailure: true });
      return run(["close"], { allowFailure: true });
    },
  };
}

/** A point given from the page's centre, in whole pixels: agent-browser's mouse takes no fraction (an odd size's centre). */
export const screenPoint = ([dx, dy]) => [Math.round(VIEWPORT.width / 2 + dx), Math.round(VIEWPORT.height / 2 + dy)];

/**
 * The centre of a phone's place-bar slot, found by its word: a count of what is unread stands beside the word in the
 * button's name, so the name alone does not find it.
 */
const placeSlotExpression = (word) => `JSON.stringify((() => {
  const slot = [...document.querySelectorAll('[aria-label="Places"] button')].find(
    (button) =>
      button.getAttribute("aria-label") === ${JSON.stringify(word)} ||
      button.lastElementChild?.textContent.trim() === ${JSON.stringify(word)},
  );
  const rect = slot?.getBoundingClientRect();
  return rect ? { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) } : null;
})())`;

const VIEW_CHOICES_EXPRESSION = `JSON.stringify([...document.querySelectorAll('[data-surface-deep-switch] [role="tab"][data-depth]:not(:disabled)')].map((tab) => ({
  word: (tab.getAttribute("aria-label") ?? tab.textContent).trim(),
  shown: tab.getAttribute("aria-selected") === "true",
})))`;

function tapCommands(offset) {
  const [x, y] = screenPoint(offset);
  return [`mouse move ${x} ${y}`, "mouse down", "mouse up"];
}

const doubleClickExpression = ([x, y]) =>
  `document.elementFromPoint(${x}, ${y})?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true, view: window, detail: 2, clientX: ${x}, clientY: ${y} })) ?? false`;

function rightClickCommands(offset) {
  const [x, y] = screenPoint(offset);
  return [`mouse move ${x} ${y}`, "mouse down right", "mouse up right"];
}

const ARMIES_DOOR = '[data-place-key="armies"][aria-expanded="false"]';
const ARMIES_BACK = '[data-armies-back], [data-place-key="armies"][aria-expanded="true"]';

export const LIT_BUTTONS =
  'button[aria-pressed="true"], [aria-label="Places"] [role="tab"][aria-selected="true"], [aria-label="Places"] [aria-current="page"]';

/**
 * What a player can see that says where they are: the route's scene, the scene the renderer last drew, the lit place,
 * open sheets, the HUD's panels drawn (each by its name), selection, zoom.
 */
const OBSERVE_EXPRESSION = `JSON.stringify({
  path: location.pathname,
  scene: /\\/(map|hex)$/.exec(location.pathname)?.[1] ?? null,
  rendered: window.__rendererDiagnostics?.sceneName ?? null,
  drawnMsAgo: window.__playtest?.drawnMsAgo() ?? null,
  selection: window.__eternumMapSelection ?? null,
  place:
    document.querySelector('[data-place-switch]')?.dataset.place ??
    document.querySelector('[aria-label="Places"] [aria-current="page"]')?.textContent.trim() ??
    document.querySelector('[data-surface-deep-switch] [role="tab"][aria-selected="true"]')?.textContent.trim() ??
    document.querySelector('[aria-label="Map view"] [role="tab"][aria-selected="true"]')?.textContent.trim() ??
    null,
  dialogs: [...document.querySelectorAll('[role="dialog"]')].map((dialog) => dialog.getAttribute("aria-label")),
  panels: [...document.querySelectorAll("section.ui-panel[aria-label], [data-kit-sheet][aria-label]")]
    .filter((panel) => panel.checkVisibility({ visibilityProperty: true }))
    .map((panel) => panel.getAttribute("aria-label")),
  pressed: [...document.querySelectorAll('${LIT_BUTTONS}')].map((button) => button.getAttribute("aria-label")),
  worldmapDistance: JSON.parse(localStorage.getItem("eternum-camera-zoom") ?? "null")?.state?.worldmapDistance ?? null,
  playable: ${GAME_PLAYABLE},
  timeOrigin: performance.timeOrigin,
  now: performance.now(),
})`;

// The player's army buttons on the HUD, each with the stamina its meter shows. An open slot (Deploy, or one waiting for
// an earlier slot) is drawn as a row like an army's, its meter the stamina its army would start on: it is no army.
const ARMIES_EXPRESSION = `JSON.stringify((() => {
  const stamina = (element) => Number(element.querySelector('[role="meter"]')?.getAttribute("aria-valuenow") ?? NaN);
  return [...document.querySelectorAll('[aria-label="Armies"] button[aria-pressed]')]
    .filter((button) => button.checkVisibility() && !button.disabled && button.getAttribute("aria-label") !== "Deploy")
    .map((button) => ({ label: button.getAttribute("aria-label"), stamina: stamina(button) }));
})())`;

// A button's text ends with its key hint; the leading words are its name.
/** The order bar a phone's tap pinned: the order its row names, and whether a cost of it is short; null with none. */
const ORDER_BAR_EXPRESSION = `JSON.stringify((() => {
  const bar = [...document.querySelectorAll("section[aria-label]")].find((section) =>
    /^(Explore|Move)$/.test(section.getAttribute("aria-label")),
  );
  return bar ? { verb: bar.getAttribute("aria-label"), short: Boolean(bar.querySelector('[data-tone="bad"]')) } : null;
})())`;

/** A busy machine times out CDP calls now and then; a read can be asked again, an action cannot. */
function stillPath(path) {
  if (!path.endsWith(".jpg")) throw new Error(`a still is written as JPEG: name it .jpg, not ${path}`);
  return path;
}

function isTransientFailure(commandArgs, result) {
  const output = `${result.stderr}\n${result.stdout}`;
  return (
    result.status !== 0 &&
    RETRYABLE_COMMANDS.has(commandArgs[0]) &&
    TRANSIENT_FAILURE_PATTERNS.some((pattern) => output.includes(pattern))
  );
}

/**
 * A DevTools connection to the run's page, for what page scripts cannot do: throttle the CPU, and see a cross-origin
 * request's connection. Chrome drops its overrides when the connection closes, so it stays open for the whole run.
 */
export async function openPageDevTools(browser) {
  const cdpUrl = browser.run(["get", "cdp-url"]);
  const socket = new WebSocket(cdpUrl);
  await new Promise((resolveOpen, reject) => {
    socket.onopen = resolveOpen;
    socket.onerror = () => reject(new Error("Could not open the browser's DevTools connection"));
  });
  const replies = new Map();
  const listeners = [];
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) replies.get(message.id)?.(message);
    else listeners.forEach((listener) => listener(message));
  };
  let nextId = 0;
  const send = (method, params = {}, sessionId) =>
    new Promise((resolveReply, reject) => {
      nextId += 1;
      replies.set(nextId, (reply) =>
        reply.error ? reject(new Error(`${method}: ${reply.error.message}`)) : resolveReply(reply.result),
      );
      socket.send(JSON.stringify({ id: nextId, method, params, sessionId }));
    });

  const { targetInfos } = await send("Target.getTargets");
  // The browser may hold a new-tab page beside the one this run drives.
  const drivenUrl = browser.run(["get", "url"]);
  const page = targetInfos.find((target) => target.type === "page" && target.url === drivenUrl);
  if (!page) throw new Error(`No DevTools target for the driven page ${drivenUrl}`);
  const { sessionId } = await send("Target.attachToTarget", { targetId: page.targetId, flatten: true });
  await send("Target.activateTarget", { targetId: page.targetId });
  await send("Page.bringToFront", {}, sessionId);
  return {
    send: (method, params) => send(method, params, sessionId),
    /** A command to the browser itself (its tabs), not the driven page. */
    sendToBrowser: (method, params) => send(method, params),
    /** The driven page's tab, and the browser's DevTools address, for a connection of its own. */
    targetId: page.targetId,
    cdpUrl,
    /** Calls `listener` with every event the browser sends; the returned function stops it. */
    onEvent: (listener) => {
      listeners.push(listener);
      return () => listeners.splice(listeners.indexOf(listener), 1);
    },
    close: () => socket.close(),
  };
}

/**
 * A phone's touch below a desktop's width, none at a desktop's (DevTools' Emulation.setTouchEmulationEnabled): with it
 * `(pointer: coarse)` matches and the page counts touch points, as on a phone. Headless Chrome has no pointer at all, so
 * without it a phone-width page draws no phone rule (a finger's size). A page's mouse commands still play as before.
 */
const touchEmulation = (width) => ({ enabled: width < DESKTOP_MIN_WIDTH, maxTouchPoints: 5 });

/**
 * A finger on the screen at an offset from its centre, lifted after `ms`, through DevTools' touch input: the page gets
 * the touch pointer events a phone sends, which the map's gesture recognizer reads (a short press a tap, one past its
 * 500 ms a hold).
 */
export const touchAt = (devTools, offset, ms) => touchPoint(devTools, screenPoint(offset), ms);

export async function touchPoint(devTools, [x, y], ms) {
  await devTools.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await watchFor(ms);
  await devTools.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

export function mouseDrag(browser, offset, [across, down], moves = 10) {
  const [x, y] = screenPoint(offset);
  browser.run(["batch", `mouse move ${x} ${y}`, "mouse down"]);
  for (let move = 1; move <= moves; move += 1)
    browser.run(["mouse", "move", String(x + (across * move) / moves), String(y + (down * move) / moves)]);
  browser.run(["mouse", "up"]);
}

export async function touchDrag(devTools, offset, [across, down], moves = 10) {
  const [x, y] = screenPoint(offset);
  await devTools.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let move = 1; move <= moves; move += 1) {
    const share = move / moves;
    const touchPoints = [{ x: x + across * share, y: y + down * share }];
    await devTools.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints });
  }
  await devTools.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

/** That touch on the driven page, held while `devTools` stays open. */
export const touchAtPhoneWidth = (devTools, width) =>
  devTools.send("Emulation.setTouchEmulationEnabled", touchEmulation(width));

/**
 * Every JSON-RPC POST the page makes to a node (the shard's, the L2's), by host (the play POST is
 * `starknet_addInvokeTransaction`), with whether it went out on a
 * reused connection and what a fresh one cost, how it was answered (the HTTP status, and the JSON-RPC error if the node
 * refused it), and every CORS preflight the browser sent before one (`rpcMethod` "preflight"). The RPC host sends no
 * Timing-Allow-Origin, so only DevTools sees this. Its clock is not the page's: these are durations and connection
 * facts, in send order, never page times.
 */
export async function recordRpcSends(devTools) {
  const sends = new Map();
  devTools.onEvent(({ method, params }) => {
    if (method === "Network.requestWillBeSent" && isRpcRequest(params.request)) {
      sends.set(params.requestId, {
        host: new URL(params.request.url).host,
        rpcMethod: rpcMethodOf(params.request),
        startedAt: params.timestamp,
      });
    }
    const send = sends.get(params?.requestId);
    if (method === "Network.responseReceived" && send) {
      Object.assign(send, { status: params.response.status, ...describeConnection(params.response) });
    }
    if (method === "Network.loadingFinished" && send) {
      send.totalMs = round((params.timestamp - send.startedAt) * 1000);
      if (send.rpcMethod !== "preflight")
        readRpcError(devTools, params.requestId).then((error) => (send.rpcError = error));
    }
  });
  await devTools.send("Network.enable");
  return () => [...sends.values()].map(({ startedAt, ...send }) => send);
}

/**
 * Holds the page's order sends (`starknet_addInvokeTransaction`) at the network, so a step can act while an order is in
 * flight for as long as it needs, then lets them reach the node or answers them as a node refusing the transaction
 * does (a JSON-RPC validation failure), without them ever reaching it. Every other RPC request passes at once, and
 * nothing is paused once the gate is closed.
 */
export async function openOrderSendGate(devTools) {
  const held = [];
  let closed = false;
  const stopListening = devTools.onEvent(({ method, params }) => {
    if (method !== "Fetch.requestPaused") return;
    if (isOrderSend(params.request)) held.push({ requestId: params.requestId, id: rpcIdOf(params.request) });
    else void devTools.send("Fetch.continueRequest", { requestId: params.requestId });
  });
  await devTools.send("Fetch.enable", { patterns: [{ urlPattern: "*/rpc/*", requestStage: "Request" }] });
  const release = () =>
    Promise.all(held.splice(0).map(({ requestId }) => devTools.send("Fetch.continueRequest", { requestId })));
  return {
    held: () => held.length,
    release,
    refuse: () =>
      Promise.all(
        held.splice(0).map(({ requestId, id }) => devTools.send("Fetch.fulfillRequest", refusal(requestId, id))),
      ),
    lose: () =>
      Promise.all(
        held
          .splice(0)
          .map(({ requestId }) => devTools.send("Fetch.failRequest", { requestId, errorReason: "ConnectionReset" })),
      ),
    close: async () => {
      if (closed) return;
      closed = true;
      await release();
      await devTools.send("Fetch.disable");
      stopListening();
    },
  };
}

/**
 * Serves the page the models found under `directory` in place of the deployed ones at the same path below `/models/`,
 * whatever their content hash: a heavier test asset measured in the real client. Every other request passes untouched.
 * Returns the models it served so far, by path.
 */
export async function serveModelOverrides(devTools, directory) {
  const overrides = new Map(listModels(directory).map((path) => [relative(directory, path), path]));
  const served = [];
  devTools.onEvent(({ method, params }) => {
    if (method !== "Fetch.requestPaused") return;
    const model = modelPathOf(params.request.url);
    const override = overrides.get(model);
    if (!override) return void devTools.send("Fetch.continueRequest", { requestId: params.requestId });
    served.push(model);
    void devTools.send("Fetch.fulfillRequest", {
      requestId: params.requestId,
      responseCode: 200,
      responseHeaders: [
        { name: "content-type", value: "model/gltf-binary" },
        { name: "access-control-allow-origin", value: "*" },
      ],
      body: readFileSync(override).toString("base64"),
    });
  });
  await devTools.send("Fetch.enable", { patterns: [{ urlPattern: "*.glb*", requestStage: "Request" }] });
  return () => [...served];
}

const listModels = (directory) =>
  readdirSync(directory, { recursive: true })
    .filter((path) => path.endsWith(".glb"))
    .map((path) => join(directory, path));

/** A model's path below `/models/` without the content hash a release names it with: `realms/city.glb`. */
export const modelPathOf = (url) =>
  new URL(url).pathname.replace(/^\/models\//, "").replace(/\.[0-9a-f]{8,}\.glb$/, ".glb");

const rpcIdOf = (request) => JSON.parse(request.postData ?? "{}").id ?? null;

/** The node's answer to a transaction its account refuses: Starknet's VALIDATION_FAILURE. */
const refusal = (requestId, id) => ({
  requestId,
  responseCode: 200,
  responseHeaders: [
    { name: "content-type", value: "application/json" },
    { name: "access-control-allow-origin", value: "*" },
  ],
  body: Buffer.from(
    JSON.stringify({ jsonrpc: "2.0", id, error: { code: 55, message: "Account validation failed", data: "refused" } }),
  ).toString("base64"),
});

const isOrderSend = (request) => request.method === "POST" && rpcMethodOf(request) === "starknet_addInvokeTransaction";

/** The node's JSON-RPC error for a request it answered, or null; unread bodies count as unknown, not as accepted. */
const readRpcError = (devTools, requestId) =>
  devTools.send("Network.getResponseBody", { requestId }).then(
    ({ body }) => JSON.parse(body).error?.message ?? null,
    () => "unread",
  );

const isRpcRequest = (request) =>
  (request.method === "POST" || request.method === "OPTIONS") && /\/rpc\//.test(new URL(request.url).pathname);

const rpcMethodOf = (request) =>
  request.method === "OPTIONS" ? "preflight" : (/"method"\s*:\s*"(\w+)"/.exec(request.postData ?? "")?.[1] ?? null);

function describeConnection({ connectionReused, timing }) {
  const span = (from, to) => (timing && timing[from] >= 0 && timing[to] >= 0 ? round(timing[to] - timing[from]) : null);
  return {
    connectionReused,
    connectMs: span("connectStart", "connectEnd"),
    tlsMs: span("sslStart", "sslEnd"),
    waitMs: span("sendEnd", "receiveHeadersEnd"),
  };
}

const round = (value) => Math.round(value * 10) / 10;
