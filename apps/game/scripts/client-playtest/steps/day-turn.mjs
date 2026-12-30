import release from "../../../../../contracts/l3/world-native/schema/release-definition.json" with { type: "json" };
import sharp from "sharp";
import { completed, failed, contextLossErrors } from "../evidence.mjs";
import { readUntil, watchFor } from "../wait.mjs";
import { wordAt } from "../../words-table.mjs";
import { continuePastTheDaySummary, ENTRY_DAY_SUMMARY_WAIT_MS } from "../player-entry.mjs";
import { POLL_MS, cameraAtRest, inScene, readInPage, setWindowState, tabShown } from "./shared.mjs";

export const labDayTurn = (scenario) => ({
  mode: "frontier",
  lab: scenario,
  chainId: "0x1ab9",
  gameId: 1,
});

export const labDayTurnSteps = (expected) => [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "day-summary", play: readTheDaySummary, watchMs: 0, verify: summaryShows(expected) },
  { name: "continue", play: continueIntoTheNewDay, watchMs: 0, verify: cameraOnTheNewSite },
];

export const RECORDED_DAY_2 = {
  totals: ["+7,246Essence", "+524Labor", "0Glory"],
  notice: null,
};

export const DAY_2_OUT_OF_REACH = {
  totals: ["—Essence", "—Labor", "0Glory"],
  notice: wordAt("dayTotalsUnknown"),
};

const { spacing: REALM_SPACING } = release.definition.settlement;

const labSiteOnRow = (row) => ({ col: REALM_SPACING * 6.5, row: REALM_SPACING * row });

const LAB_DAY_2_SITE = labSiteOnRow(4.5);
const LAB_DAY_3_SITE = labSiteOnRow(8.5);

const DAY_SUMMARY_WAIT_MS = 90_000;

const NEW_DAY_WAIT_MS = 20_000;

const DAY_END_STATE = `JSON.stringify({
  phase: document.querySelector("[data-day-end]")?.dataset.dayEnd ?? "day",
  card: document.querySelector("section[aria-label$=' complete']")?.getAttribute("aria-label") ?? null,
  totals: [...document.querySelectorAll("section[aria-label$=' complete'] [data-total]")].map((cell) => cell.textContent),
  notice: document.querySelector("section[aria-label$=' complete'] :is([role='status'], [role='alert'])")?.textContent ?? null,
  camera: window.__eternumMapSelection?.camera ?? null,
})`;

export async function readTheDaySummary({ browser }) {
  return readUntil(
    () => browser.read(DAY_END_STATE),
    (shown) => shown.card !== null,
    DAY_SUMMARY_WAIT_MS,
  );
}

export function summaryShows(expected) {
  return ({ played }) => {
    if (played.card !== "Day 2 complete") return failed(`the summary shown is ${played.card ?? "none"}`, played);
    if (JSON.stringify(played.totals) !== JSON.stringify(expected.totals))
      return failed(`the summary counts ${played.totals.join(", ")}`, played);
    if (played.notice !== expected.notice)
      return failed(
        `the summary says ${JSON.stringify(played.notice)}, not ${JSON.stringify(expected.notice)}`,
        played,
      );
    return completed(played);
  };
}

async function continueIntoTheNewDay({ browser, owner }) {
  const before = browser.read(DAY_END_STATE);
  if (!(await continuePastTheDaySummary(browser, owner, ENTRY_DAY_SUMMARY_WAIT_MS)))
    throw new Error("the day's summary offered no button to go on");
  await readUntil(
    () => browser.read(DAY_END_STATE),
    (shown) => shown.phase === "day",
    NEW_DAY_WAIT_MS,
  );
  await cameraAtRest(browser);
  return { before, after: browser.read(DAY_END_STATE) };
}

const onSite = (on, site) => on && Math.abs(on.col - site.col) <= 1 && Math.abs(on.row - site.row) <= 1;
const cameraOnSite =
  (site, day) =>
  ({ played }) => {
    const { before, after } = played;
    if (after.phase !== "day") return failed(`the screen is still on the day's end (${after.phase})`, played);
    const on = after.camera;
    if (!onSite(on, site))
      return failed(
        `the camera looks at ${JSON.stringify(on)}, not the realm's ${day} site ${JSON.stringify(site)}`,
        played,
      );
    return completed({ before: before.camera, after: on, site });
  };

const cameraOnTheNewSite = cameraOnSite(LAB_DAY_3_SITE, "day-3");

export function labDayTurnAsleepSteps() {
  const night = {};
  return [
    { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
    {
      name: "tab-sleeps",
      play: async (context) => Object.assign(night, await sleepThroughTheDayEnd(context)),
      watchMs: 0,
      verify: sleptBeforeTheEnd,
    },
    {
      name: "tab-wakes",
      play: (context) => wakeTheTab(context, night),
      watchMs: 0,
      verify: ({ played }) => wokeIntoTheEndedDay(played, night),
    },
    { name: "continue", play: continueIntoTheNewDay, watchMs: 0, verify: cameraOnTheNewSite },
    {
      name: "map-draws",
      play: readTheMapDrawn,
      watchMs: 0,
      verify: ({ played }) => mapDrawsAsBeforeSleep(played, night),
    },
  ];
}

export const labDayLaterNoSummarySteps = [
  { name: "enter-on-map", watchMs: 0, verify: inScene("map") },
  { name: "into-the-new-day", play: waitForTheNewDay, watchMs: 0, verify: cameraOnTheNewSiteWithNoSummary },
];

const ASLEEP_MS = 80_000;

const WOKEN_WAIT_MS = 90_000;

const DAY_END_PASS_MS = 20_000;

const DARK_LEVEL = 12;

const BLACK_MAP_SHARE = 0.5;

const MAP_BAND = { left: 0.1, top: 0.3, width: 0.8, height: 0.3 };

const TAB_STATE = `JSON.stringify({
  visibility: document.visibilityState,
  gpu: document.getElementById("main-canvas")?.getContext("webgl2") ? "webgl2" : "webgpu",
  streams: window.__labChain?.streams ?? null,
  loadedAt: performance.timeOrigin,
})`;

const TAB_GOES_AWAY = `(() => {
  const lost = document.getElementById("main-canvas")?.getContext("webgl2")?.getExtension("WEBGL_lose_context");
  lost?.loseContext();
  window.__labChain?.silence();
  return JSON.stringify({ visibility: document.visibilityState, contextLost: Boolean(lost) });
})()`;

async function readTheMapBand(devTools, path) {
  const { data } = await devTools.send("Page.captureScreenshot", { format: "png" });
  const image = Buffer.from(data, "base64");
  const { width, height } = await sharp(image).metadata();
  const band = {
    left: Math.round(width * MAP_BAND.left),
    top: Math.round(height * MAP_BAND.top),
    width: Math.round(width * MAP_BAND.width),
    height: Math.round(height * MAP_BAND.height),
  };
  await sharp(image).toFile(path);
  const grey = await sharp(image).extract(band).greyscale().raw().toBuffer();
  const dark = grey.filter((level) => level < DARK_LEVEL).length / grey.length;
  return { path, band, dark: Math.round(dark * 1000) / 1000 };
}

async function sleepThroughTheDayEnd({ base, browser, devTools }) {
  const awake = { ...browser.read(DAY_END_STATE), tab: await readInPage(devTools, TAB_STATE) };
  const mapAwake = await readTheMapBand(devTools, `${base}-awake.png`);
  const loggedBefore = consoleLines(browser).length;
  await setWindowState(devTools, "minimized");
  await tabShown(devTools, "hidden");
  const away = await readInPage(devTools, TAB_GOES_AWAY);
  await devTools.send("Page.setWebLifecycleState", { state: "frozen" });
  await watchFor(ASLEEP_MS);
  return { awake, mapAwake, away, loggedBefore };
}

const consoleLines = (browser) =>
  browser
    .run(["console"], { allowFailure: true })
    .split("\n")
    .map((line) => line.trim());

function sleptBeforeTheEnd({ played }) {
  const { awake, away } = played;
  if (awake.phase !== "day" || awake.card !== null)
    return failed(
      `day 2 had already ended (${awake.phase}, ${awake.card ?? "no card"}) before the tab went away`,
      played,
    );
  if (away.visibility !== "hidden")
    return failed(`the tab stayed ${away.visibility} with its window minimized`, played);
  if (awake.tab.gpu === "webgl2" && !away.contextLost)
    return failed("the tab's WebGL context could not be lost", played);
  return completed(played);
}

async function wakeTheTab({ browser, devTools, extraScreenshot }, { loggedBefore }) {
  await devTools.send("Page.setWebLifecycleState", { state: "active" });
  await setWindowState(devTools, "normal");
  await tabShown(devTools, "visible");
  extraScreenshot("woken");
  const shown = await readUntil(
    () => readWhileLoading(browser),
    (state) => state?.card !== null && state?.card !== undefined,
    WOKEN_WAIT_MS,
  );
  const provokedErrors = contextLossErrors(consoleLines(browser).slice(loggedBefore));
  return { ...shown, tab: await readInPage(devTools, TAB_STATE), provokedErrors };
}

function readWhileLoading(browser) {
  try {
    return browser.read(DAY_END_STATE);
  } catch {
    return null;
  }
}

function wokeIntoTheEndedDay(played, night) {
  const shown = summaryShows(RECORDED_DAY_2)({ played });
  if (shown.status !== "completed") return shown;
  const before = night.awake.tab;
  const rebooted = played.tab.loadedAt !== before.loadedAt;
  if (before.gpu === "webgl2" && !rebooted)
    return failed("the tab lost its WebGL context and did not boot again: its map stays black", played);
  if (before.gpu === "webgpu" && played.tab.streams < 2)
    return failed("Herald's silent stream was never dropped: the tab still waits on the slept socket", played);
  return completed({ ...played, rebooted });
}

async function readTheMapDrawn({ base, devTools }) {
  return readTheMapBand(devTools, `${base}-map.png`);
}

function mapDrawsAsBeforeSleep(played, night) {
  const awake = night.mapAwake;
  if (played.dark > awake.dark + BLACK_MAP_SHARE)
    return failed(`the map is black (${played.dark} of its middle band, ${awake.dark} before the tab slept)`, {
      awake,
      drawn: played,
    });
  return completed({ awake, drawn: played });
}

function waitForADayTurn(timeoutMs) {
  return async ({ browser }) => {
    const before = browser.read(DAY_END_STATE);
    const phases = [before.phase];
    const readPhase = () => {
      const shown = browser.read(DAY_END_STATE);
      if (phases.at(-1) !== shown.phase) phases.push(shown.phase);
      return shown;
    };
    const turned = (shown) => shown.card !== null || (phases.length > 1 && shown.phase === "day");
    await readUntil(readPhase, turned, timeoutMs, { everyMs: POLL_MS });
    await cameraAtRest(browser);
    return { before, after: browser.read(DAY_END_STATE), phases };
  };
}

function waitForTheNewDay(context) {
  return waitForADayTurn(DAY_END_PASS_MS)(context);
}

function cameraOnTheNewSiteWithNoSummary({ played }) {
  if (played.after.card !== null) return failed(`a summary shows (${played.after.card}) for a day not played`, played);
  const camera = cameraOnTheNewSite({ played });
  return camera.status === "completed" ? completed({ ...camera, phases: played.phases }) : camera;
}

const SEASON_OPENS_WAIT_MS = 60_000;

export const LAB_SEASON_OPENS_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "into-day-1", play: waitForADayTurn(SEASON_OPENS_WAIT_MS), watchMs: 0, verify: dayOneTurnedOntoTheRealm },
];

const LAB_DAY_1_SITE = labSiteOnRow(0.5);

const cameraOnTheFirstSite = cameraOnSite(LAB_DAY_1_SITE, "day-1");

function dayOneTurnedOntoTheRealm({ played }) {
  if (played.phases.length < 2) return failed("day 1 began with no turn played", played);
  if (played.after.card !== null) return failed(`a summary shows (${played.after.card}) before any day`, played);
  const camera = cameraOnTheFirstSite({ played });
  return camera.status === "completed" ? completed({ ...camera, phases: played.phases }) : camera;
}

export const watchedDayTurnSteps = [
  { name: "enter-on-map", watchMs: 3000, verify: inScene("map") },
  {
    name: "follow-realm",
    watchMs: 1000,
    play: async ({ browser }) => {
      const before = browser.read(DAY_END_STATE);
      const after = await readUntil(
        () => browser.read(DAY_END_STATE),
        (shown) => shown.phase !== "day" || shown.card !== null || onSite(shown.camera, LAB_DAY_3_SITE),
        SEASON_OPENS_WAIT_MS,
      );
      await cameraAtRest(browser);
      return { before, after, rest: browser.read(DAY_END_STATE) };
    },
    verify: ({ played }) => {
      if (!onSite(played.before.camera, LAB_DAY_2_SITE))
        return failed("Watch opened away from its day-2 Realm", played);
      if (played.after.phase !== "day" || played.after.card !== null)
        return failed("Spectator saw the player's summary", played);
      return cameraOnTheNewSiteWithNoSummary({
        played: { before: played.before, after: played.rest, phases: [played.after.phase] },
      });
    },
  },
];
