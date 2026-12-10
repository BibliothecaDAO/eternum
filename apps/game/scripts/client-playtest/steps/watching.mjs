import { writeFileSync } from "node:fs";
import {
  completed,
  failed,
  compareCensus,
  judgeAfterDoorway,
  LAB_PAGE_READY_SEEN,
  LAB_PAGE_READY_WATCH,
} from "../evidence.mjs";
import { readUntil, watchFor } from "../wait.mjs";
import {
  PLAYABLE_WAIT_MS,
  exploreBesideArmy,
  goTo,
  holdStill,
  inScene,
  panTheMapForTheSession,
  reloadOn,
  setWindowState,
  tabShown,
  visitOtherRealms,
  waitFor,
  zoomOutAndIn,
} from "./shared.mjs";

export const entrySteps = (labScenario = null) => [
  { name: "after-entry", play: readWhatKeepsRunning, watchMs: 0, verify: inScene("map") },
  {
    name: "reload-on-map",
    play: reloadOn("Map", "map", labScenario),
    watchMs: 0,
    opensPage: true,
    verify: inScene("map"),
  },
  { name: "after-reload", play: readWhatKeepsRunning, watchMs: 0, verify: inScene("map") },
];

const LEFTOVER_WINDOW_MS = 10_000;

async function readWhatKeepsRunning({ browser }) {
  const before = browser.read("window.__playtest.census()");
  await watchFor(LEFTOVER_WINDOW_MS);
  const keepsRunning = compareCensus(before, browser.read("window.__playtest.census()"));
  const dismissedAt = browser.read(DISMISSED_AT_EXPRESSION);
  const { frames, readAt } =
    dismissedAt === null ? { frames: [], readAt: null } : browser.read(`window.__playtest.framesFrom(${dismissedAt})`);
  const doorwayFrames = { dismissedAt, frames, readAt };
  return {
    keepsRunning,
    doorwayFrames,
    afterDoorway: judgeAfterDoorway({ dismissedAt: dismissedAt ?? Number.NaN, frames }),
  };
}

const DISMISSED_AT_EXPRESSION = `JSON.stringify(
  (window.__eternumGameEntryTimeline ?? []).find((milestone) => milestone.name === "overlay-dismissed")?.timestamp ?? null
)`;

const GAME_SESSION_MS = 10 * 60_000;

const LAB_PAGE_SESSION_MS = 3 * 60_000;

const WATCH_IDLE_MS = 15 * 60_000;

const WATCH_PLAY_MS = 15 * 60_000;

const HIDDEN_TAB_MS = 60_000;

const SESSION_FAILED_MOVES_IN_A_ROW = 3;

const LAB_DRAG_MOVES = 12;

const LAB_WHEEL_NOTCHES = 8;

const LAB_WHEEL_GAP_MS = 120;

const zoomTheMapForTheSession = { name: "zoom", play: zoomOutAndIn };

const travelToOtherRealms = { name: "travel", play: visitOtherRealms };

const openTheRealmAndComeBack = {
  name: "realm",
  play: async (context) => {
    await goTo("Realm", "hex")(context);
    await goTo("Map", "map")(context);
  },
};

const labCanvasBox = (browser) =>
  browser.read(`JSON.stringify((() => {
    const canvas = document.querySelector("[data-debug-route] canvas");
    canvas.scrollIntoView({ block: "center" });
    const box = canvas.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2, width: box.width, height: box.height };
  })())`);

function dragOnTheLabCanvas(browser, button, [across, down]) {
  const box = labCanvasBox(browser);
  const at = (share) => [box.x + across * box.width * share, box.y + down * box.height * share].map(Math.round);
  browser.run(["batch", `mouse move ${at(0).join(" ")}`, `mouse down ${button}`]);
  for (let move = 1; move <= LAB_DRAG_MOVES; move += 1) {
    browser.run(["mouse", "move", ...at(move / LAB_DRAG_MOVES).map(String)]);
  }
  browser.run(["mouse", "up", button]);
}

async function turnTheLabWheel(browser, deltaY) {
  const box = labCanvasBox(browser);
  browser.run(["mouse", "move", String(Math.round(box.x)), String(Math.round(box.y))]);
  for (let notch = 0; notch < LAB_WHEEL_NOTCHES; notch += 1) {
    browser.run(["mouse", "wheel", String(deltaY)]);
    await watchFor(LAB_WHEEL_GAP_MS);
  }
}

const panTheLab = {
  name: "pan",
  play: ({ browser }) => {
    dragOnTheLabCanvas(browser, "left", [0.3, 0.15]);
    dragOnTheLabCanvas(browser, "left", [-0.3, -0.15]);
  },
};

const ZOOM_HOLD_MS = 2_500;

const zoomTheLab = {
  name: "zoom",
  play: async ({ browser }) => {
    await turnTheLabWheel(browser, 100);
    await watchFor(ZOOM_HOLD_MS);
    await turnTheLabWheel(browser, -100);
    await watchFor(ZOOM_HOLD_MS);
  },
};

const orbitTheLab = {
  name: "orbit",
  play: ({ browser }) => {
    dragOnTheLabCanvas(browser, "right", [0.25, 0]);
    dragOnTheLabCanvas(browser, "right", [-0.25, 0]);
  },
};

const holdTheLabStill = { name: "still", play: holdStill };

export const GAME_SESSION_MOVES = [panTheMapForTheSession, zoomTheMapForTheSession, openTheRealmAndComeBack];

export const LIVE_SESSION_MOVES = [panTheMapForTheSession, zoomTheMapForTheSession, travelToOtherRealms];

const LAB_PAGE_SESSION_MOVES = [panTheLab, zoomTheLab, orbitTheLab, holdTheLabStill];

function playSession(moves, defaultMs) {
  return async (context) => {
    const sessionMs = context.sessionMs ?? defaultMs;
    const startedAt = Date.now();
    const played = [];
    for (let index = 0; Date.now() - startedAt < sessionMs && !isSessionStuck(played); index += 1) {
      const move = moves[index % moves.length];
      context.browser.run(["eval", `performance.mark(${JSON.stringify(`session:${move.name}`)})`]);
      played.push(await playSessionMove(move, context, startedAt));
    }
    return { sessionMs, moves: played };
  };
}

async function playSessionMove(move, context, startedAt) {
  const atMs = Date.now() - startedAt;
  try {
    await move.play(context);
    return { name: move.name, atMs, ms: Date.now() - startedAt - atMs };
  } catch (error) {
    return { name: move.name, atMs, ms: Date.now() - startedAt - atMs, error: error.message };
  }
}

const isSessionStuck = (played) =>
  played.length >= SESSION_FAILED_MOVES_IN_A_ROW &&
  played.slice(-SESSION_FAILED_MOVES_IN_A_ROW).every((move) => move.error);

function sessionPlayed(shown) {
  return (context) => {
    const { moves } = context.played;
    const failedMoves = moves.filter((move) => move.error);
    if (moves.length === 0) return failed("the session played no move");
    if (isSessionStuck(moves)) return failed(`the session stopped: ${failedMoves.at(-1).error}`, context.played);
    const scene = shown(context);
    if (scene.status !== "completed") return scene;
    return failedMoves.length * 4 > moves.length
      ? failed(`${failedMoves.length} of ${moves.length} moves threw, first: ${failedMoves[0].error}`, context.played)
      : completed({ moves: moves.length, failedMoves: failedMoves.length });
  };
}

const labPageDrawn = ({ played }) =>
  played.labPageReady ? completed() : failed("the lab page does not show its terrain drawn");

const isLabPageReady = (browser) => browser.read(LAB_PAGE_READY_SEEN).readyMs !== null;

const withLabPageReady = (play) => async (context) => ({
  ...(await play(context)),
  labPageReady: isLabPageReady(context.browser),
});

async function reloadTheLabPage({ browser }) {
  const before = browser.observe().timeOrigin;
  browser.run(["eval", "setTimeout(() => location.reload(), 0)"]);
  const seen = () => {
    try {
      return browser.read(LAB_PAGE_READY_SEEN);
    } catch {
      return null;
    }
  };
  const reopened = await readUntil(seen, (shown) => shown !== null && shown.timeOrigin !== before, PLAYABLE_WAIT_MS);
  if (reopened !== null && reopened.timeOrigin !== before) browser.run(["eval", LAB_PAGE_READY_WATCH]);
  const ready = (await readUntil(
    seen,
    (shown) => shown !== null && shown.timeOrigin !== before && shown.readyMs !== null,
    PLAYABLE_WAIT_MS,
  )) ?? { timeOrigin: before, readyMs: null };
  return { reloaded: ready.timeOrigin !== before, readyMs: ready.readyMs, labPageReady: ready.readyMs !== null };
}

async function idleThenHideTheTab({ browser, sessionMs }) {
  const idleMs = sessionMs ?? WATCH_IDLE_MS;
  await watchFor(Math.max(0, idleMs - HIDDEN_TAB_MS));
  browser.run(["tab", "new"]);
  await watchFor(HIDDEN_TAB_MS);
  browser.run(["tab", "close"]);
  browser.run(["tab", "0"]);
  return { idleMs, hiddenMs: HIDDEN_TAB_MS };
}

const exploreBesideTheArmy = { name: "explore", play: exploreBesideArmy };

export const PLAYER_SESSION_MOVES = [...LIVE_SESSION_MOVES, openTheRealmAndComeBack, exploreBesideTheArmy];

export const perfSessionSteps = (moves, labScenario = null) => [
  ...entrySteps(labScenario),
  { name: "session", play: playSession(moves, GAME_SESSION_MS), watchMs: 0, verify: sessionPlayed(inScene("map")) },
];

const MEMORY_CHECKPOINT_MINUTES = [0, 10, 30];

async function saveHeapSnapshot({ base, devTools }) {
  const chunks = [];
  const stopListening = devTools.onEvent(({ method, params }) => {
    if (method === "HeapProfiler.addHeapSnapshotChunk") chunks.push(params.chunk);
  });
  try {
    await devTools.send("HeapProfiler.takeHeapSnapshot", { reportProgress: false });
  } finally {
    stopListening();
  }
  const snapshot = chunks.join("");
  writeFileSync(`${base}.heapsnapshot`, snapshot);
  return { heapSnapshot: `${base}.heapsnapshot`, bytes: snapshot.length };
}

const heapSnapshotSaved = ({ played }) =>
  played.bytes > 0 ? completed({ heapSnapshot: played.heapSnapshot }) : failed("no heap snapshot was written");

export const memorySessionSteps = (moves) =>
  MEMORY_CHECKPOINT_MINUTES.flatMap((minute, index) => {
    const heap = { name: `heap-${minute}`, play: saveHeapSnapshot, watchMs: 0, verify: heapSnapshotSaved };
    if (index === 0) return [heap];
    const playedMs = (minute - MEMORY_CHECKPOINT_MINUTES[index - 1]) * 60_000;
    const session = { name: `play-to-${minute}`, play: playSession(moves, playedMs), watchMs: 0 };
    return [{ ...session, verify: sessionPlayed(inScene("map")) }, heap];
  });

const RELOADS_IN_A_ROW = 10;

export const reloadsInARow = () =>
  Array.from({ length: RELOADS_IN_A_ROW }, (_, index) => ({
    name: `reload-${index + 1}`,
    play: reloadOn("Map", "map"),
    watchMs: 0,
    opensPage: true,
    verify: inScene("map"),
  }));

export const LAB_PAGE_PERF_STEPS = [
  { name: "page-still", play: withLabPageReady(holdStill), watchMs: 0, verify: labPageDrawn },
  { name: "reload-page", play: reloadTheLabPage, watchMs: 0, opensPage: true, verify: labPageDrawn },
  {
    name: "session",
    play: withLabPageReady(playSession(LAB_PAGE_SESSION_MOVES, LAB_PAGE_SESSION_MS)),
    watchMs: 0,
    verify: sessionPlayed(labPageDrawn),
  },
];

const BACK_WATCH_MS = 60_000;

export const OTHER_DEVICE_MOVES = [exploreBesideTheArmy, panTheMapForTheSession];

async function leaveTheTab({ devTools }, asleep) {
  await setWindowState(devTools, "minimized");
  await tabShown(devTools, "hidden");
  if (!asleep) return;
  await devTools.send("Network.enable");
  await devTools.send("Network.emulateNetworkConditions", OFFLINE);
  await devTools.send("Page.setWebLifecycleState", { state: "frozen" });
}

async function comeBackToTheTab({ browser, devTools }, { asleep, inAnotherTab }) {
  if (asleep) {
    await devTools.send("Page.setWebLifecycleState", { state: "active" });
    await devTools.send("Network.emulateNetworkConditions", { ...OFFLINE, offline: false });
  }
  if (inAnotherTab) {
    browser.run(["tab", "close"]);
    browser.run(["tab", "0"]);
  } else {
    await setWindowState(devTools, "normal");
    await tabShown(devTools, "visible");
  }
  const backAt = browser.read("performance.now()");
  await watchFor(BACK_WATCH_MS);
  return { backAt };
}

const OFFLINE = { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 };

const awayFor = (ms) => async (context) => {
  const awayMs = context.sessionMs ?? ms;
  await watchFor(awayMs);
  return { awayMs };
};

async function openTheGameInAnotherTab({ browser }) {
  const url = browser.run(["get", "url"]);
  browser.run(["tab", "new"]);
  browser.run(["open", url]);
  return { url, playable: await waitFor(browser, (seen) => seen.playable, PLAYABLE_WAIT_MS) };
}

export const awaySteps = ({ name, asleep, ms, elsewhere = null, inAnotherTab = false }) => {
  const left = { timeOrigin: null };
  const pageOrigin = (browser) => browser.read("JSON.stringify(performance.timeOrigin)");
  return [
    {
      name: `leave-${name}`,
      play: (context) => {
        left.timeOrigin = pageOrigin(context.browser);
        return inAnotherTab ? openTheGameInAnotherTab(context) : leaveTheTab(context, asleep);
      },
      watchMs: 0,
      opensPage: true,
      verify: () => completed(),
    },
    elsewhere
      ? {
          name: `elsewhere-${name}`,
          ...(!inAnotherTab && { as: "ally" }),
          play: playSession(elsewhere, ms),
          watchMs: 0,
          verify: () => completed(),
        }
      : { name: `away-${name}`, play: awayFor(ms), watchMs: 0, verify: () => completed() },
    {
      name: `back-${name}`,
      play: async (context) => ({
        ...(await comeBackToTheTab(context, { asleep, inAnotherTab })),
        reopened: pageOrigin(context.browser) !== left.timeOrigin,
      }),
      watchMs: 0,
      opensPage: true,
      verify: liveAgain(inScene("map")),
    },
  ];
};

const LIVE_HEAD_WITHIN_MS = 5_000;

const liveAgain = (verifyScene) => (context) => {
  const scene = verifyScene(context);
  if (scene.status !== "completed") return scene;
  const { backAt } = context.played;
  const heads = context.probe.messages.filter(
    (message) => message.type === "head" && message.arrived >= backAt && Number.isFinite(message.block),
  );
  const last = heads.at(-1);
  const stream = {
    headsAfterBack: heads.length,
    firstHeadAfterMs: heads[0] ? Math.round(heads[0].arrived - backAt) : null,
    lastHeadBeforeEndMs: last ? Math.round(context.probe.now - last.arrived) : null,
    blocks: last ? [heads[0].block, last.block] : null,
  };
  if (!last || context.probe.now - last.arrived > LIVE_HEAD_WITHIN_MS || last.block <= heads[0].block)
    return failed(`Herald's stream did not come back live within ${BACK_WATCH_MS} ms of the tab's return`, { stream });
  return completed({ ...scene, stream });
};

export const resumeSteps = (aways) => [...entrySteps(), ...aways.flatMap(awaySteps)];

export const IDLE_AWAYS = [
  { name: "hidden-15min", asleep: false, ms: 15 * 60_000 },
  { name: "asleep-15min", asleep: true, ms: 15 * 60_000 },
];

export const reloadWatchSteps = (moves) => [
  { name: "idle", play: idleThenHideTheTab, watchMs: 0, verify: inScene("map") },
  { name: "play", play: playSession(moves, WATCH_PLAY_MS), watchMs: 0, verify: sessionPlayed(inScene("map")) },
];
