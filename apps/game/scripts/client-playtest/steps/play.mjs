import { ACTION_ANSWER_WINDOW_MS, TransactionNoAnswerError } from "@bibliothecadao/eternum/game-client";
import { sharedWords } from "@bibliothecadao/types";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { FRONTIER_SEASON } from "../../../../../config/source/frontier/season.ts";
import { blocked, completed, describeOrders, failed, judgeNextOrder, refusalErrors } from "../evidence.mjs";
import { watchReleaseMove } from "../stale-release.mjs";
import { readUntil, watchFor } from "../wait.mjs";
import { wordAt } from "../../words-table.mjs";
import { openOrderSendGate } from "../browser-session.mjs";
import { judgeHudLayout } from "../hud-layout.mjs";
import { labelCount } from "../map-labels.mjs";
import {
  BURST_SELECT_WAIT_MS,
  ENTER_ON_MAP,
  FRONTIER_MAP,
  HUD_WORDS,
  NEIGHBOUR_RING,
  NO_SELECTION_REPORT,
  ORDER_OUTCOME_WAIT_MS,
  ORDER_SEND_WAIT_MS,
  ROUTE_HEX_EXPRESSION,
  SCENE_WAIT_MS,
  SHEET_WAIT_MS,
  SKIN_WAIT_MS,
  TAP_PASSES,
  armySelected,
  buttonNamed,
  letThePickedArmyGo,
  deployFromTheDock,
  exploreBesideArmy,
  explored,
  firstEntrySteps,
  focusTheArmyFromItsDock,
  focusTheReadiestArmy,
  goTo,
  hexesApart,
  idledOn,
  inScene,
  isIn,
  keepTheViewBefore,
  linesLoggedDuring,
  onADesktop,
  openPlace,
  openTheFeed,
  orderBesideArmy,
  orderVerb,
  ordersPlanned,
  panTheMap,
  panned,
  pickArmy,
  selectTheReadiestArmy,
  sheetButton,
  visitOtherRealms,
  waitFor,
  zoomOutAndIn,
  zoomedOutAndIn,
} from "./shared.mjs";

export const SPECTATOR_STEPS = [
  { name: "enter-on-map", watchMs: 8_000, verify: inScene("map") },
  { name: "hud-layout", play: readTheHudLayout, watchMs: 0, verify: hudLaidOut(inScene("map")) },
  { name: "map-idle", play: keepTheViewBefore, watchMs: 10_000, verify: idledOn(inScene("map")) },
  { name: "pan", play: panTheMap, watchMs: 1_000, verify: panned(inScene("map")) },
  { name: "zoom", play: zoomOutAndIn, watchMs: 1_000, verify: zoomedOutAndIn(inScene("map")) },
  { name: "season", play: readTheSeason, watchMs: 1_000, verify: seasonReadAndClosed },
  { name: "open-feed-event", play: openAFeedEvent, watchMs: 3_000, verify: openedInThePage },
  { name: "visit-realm", play: visitOtherRealms, watchMs: 0, verify: visitedInThePage },
  { name: "steady", watchMs: 60_000, verify: inScene("map") },
];

export const MAP_FRAME_STEPS = SPECTATOR_STEPS.filter((step) =>
  ["enter-on-map", "map-idle", "pan", "zoom"].includes(step.name),
);

export const PLAYER_STEPS = [
  ENTER_ON_MAP,
  { name: "hud-layout", play: readTheHudLayout, watchMs: 0, verify: hudLaidOut(inScene("map")) },
  { name: "select-army", play: selectTheReadiestArmy, watchMs: 3_000, verify: armySelected },
  { name: "wheat-store", play: openAndCloseWheatStore, watchMs: 1_000, verify: storeOpenedAndClosed },
  ...nextOrderSteps(),
  { name: "explore-1", play: exploreBesideArmy, watchMs: 6_000, verify: explored },
  { name: "explore-2", play: exploreBesideArmy, watchMs: 6_000, verify: explored },
  nextOrderStep("next-order-deselect", queueThenOpenTheRealm, {
    next: ["queued", "dropped:not-selected"],
    confirmed: 1,
  }),
];

export const UNANSWERED_ORDER_STEPS = [
  { name: "open-map", play: goTo("Map", "map"), watchMs: 3_000, verify: inScene("map") },
  {
    name: "order-unanswered",
    play: (input) => (onADesktop() ? { desktop: true } : orderWithNoAnswer(input)),
    watchMs: 2_000,
    verify: judgeUnansweredOrder,
  },
];

async function readTheHudLayout({ browser }) {
  return { layout: browser.hudLayout() };
}

function hudLaidOut(onMap) {
  return ({ seen, played }) => {
    const scene = onMap({ seen });
    return scene.status === "completed" ? judgeHudLayout(played.layout) : scene;
  };
}

async function readTheSeason({ browser }) {
  await openPlace(browser, HUD_WORDS.season);
  const opened = await readUntil(() => browser.observe(), showsSeasonBoard, SHEET_WAIT_MS);
  if (onADesktop()) await openPlace(browser, HUD_WORDS.season);
  else browser.click(HUD_WORDS.close);
  const closed = await readUntil(
    () => browser.observe(),
    (seen) => !showsSeasonBoard(seen),
    SHEET_WAIT_MS,
  );
  return { desktop: onADesktop(), opened, closed };
}

async function openAFeedEvent({ browser }) {
  const before = browser.observe();
  const from = browser.read(ROUTE_HEX_EXPRESSION);
  const feed = onADesktop() ? undefined : await openTheFeed(browser);
  if (feed === false) return { feed, row: null };
  const row = browser.read(
    `JSON.stringify(document.querySelector("button[data-feed-line]")?.textContent.trim() ?? null)`,
  );
  if (!row) return { feed, row: null };
  browser.run(["click", "button[data-feed-line]"]);
  await waitFor(browser, (seen) => seen.playable && seen.scene === "map", SCENE_WAIT_MS);
  const to = browser.read(ROUTE_HEX_EXPRESSION);
  const feedLeftOpen = feed
    ? !(await waitFor(browser, (seen) => !seen.panels.includes(HUD_WORDS.feed), FEED_CLOSES_MS))
    : undefined;
  if (feedLeftOpen) await openTheFeed(browser);
  return {
    feed,
    row,
    from,
    to,
    apart: hexesApart(from, to),
    feedLeftOpen,
    reloaded: browser.observe().timeOrigin !== before.timeOrigin,
  };
}

const FEED_CLOSES_MS = 3_000;

function openedInThePage({ seen, played }) {
  if (played.feed === false) return failed(`the ${HUD_WORDS.feed} did not open`, played);
  if (!played.row) return blocked("the Feed showed no story that opens a place", played);
  if (played.reloaded) return failed("the page loaded again to open the story", played);
  if (!played.to) return failed("the story's address names no hex", played);
  const scene = inScene("map")({ seen });
  if (scene.status !== "completed") return scene;
  const missed = placeMissed(seen, played.to);
  return missed ? failed(`the story's place: ${missed}`, played) : completed(played);
}

function placeMissed(seen, address) {
  const hex = seen.selection?.hex;
  if (!hex) return "nothing was selected";
  if (hex.col - address.col !== hex.row - address.row)
    return `the selected tile ${JSON.stringify(hex)} is not the address's ${JSON.stringify(address)}`;
  const camera = seen.selection?.camera;
  if (camera?.col !== hex.col || camera?.row !== hex.row)
    return `the camera looks at ${JSON.stringify(camera ?? null)}, not the selected tile ${JSON.stringify(hex)}`;
  return null;
}

function visitedInThePage({ played }) {
  const [first] = played.visits;
  if (!first?.row) return blocked("the Season's board listed no other realm to visit", played);
  for (const [index, visit] of played.visits.entries()) {
    const missed = visitMissed(visit);
    if (missed) return failed(`visit ${index + 1} (${visit.row ?? "no row"}): ${missed}`, played);
  }
  return completed(played);
}

function visitMissed(visit) {
  if (!visit.row) return "the Season's board listed no realm to visit";
  if (visit.reloaded) return "the page loaded again";
  if (!visit.realm) return "the realm never opened";
  if (!visit.map) return "the map never opened on it";
  if (hexesApart(visit.realmHex, visit.mapHex) !== 0)
    return `the map opened at ${JSON.stringify(visit.mapHex)}, not the realm's ${JSON.stringify(visit.realmHex)}`;
  const scene = inScene("map")({ seen: visit.seen });
  if (scene.status !== "completed") return scene.reason;
  const realm = visit.seen.selection?.structure;
  if (!realm?.realm || realm.ownedByViewer) return "it is not the realm selected";
  return placeMissed(visit.seen, visit.mapHex);
}

function seasonReadAndClosed({ played }) {
  if (played.desktop && !played.opened.pressed.includes(HUD_WORDS.season))
    return failed("the Season place was not lit", played);
  if (!showsSeasonBoard(played.opened)) return failed("the Season's board was not drawn", played);
  if (showsSeasonBoard(played.closed)) return failed("the Season's board did not close", played);
  return completed(played);
}

const SEASON_NAME = sharedWords.seasonName(FRONTIER_SEASON);
const showsSeasonBoard = ({ panels }) => panels.some((name) => name.startsWith(SEASON_NAME));

const WHEAT_STORE = 'section[aria-label="Realm"] [data-store="wheat"]';

async function openAndCloseWheatStore({ browser }) {
  const card = () => browser.read(`Boolean(document.querySelector('[data-store-card="wheat"]'))`);
  const store = () => browser.read(`Boolean(document.querySelector(${JSON.stringify(WHEAT_STORE)}))`);
  browser.read(
    `(() => { if (!document.querySelector('section[aria-label="Realm"]')) document.querySelector('[data-frame-realm]')?.click(); return true; })()`,
  );
  await readUntil(store, Boolean, SHEET_WAIT_MS);
  browser.run(["click", WHEAT_STORE]);
  const opened = await readUntil(card, Boolean, SHEET_WAIT_MS);
  browser.run(["click", WHEAT_STORE]);
  const closed = await readUntil(card, (shown) => !shown, SHEET_WAIT_MS);
  return { opened, closed };
}

function storeOpenedAndClosed({ played }) {
  if (!played.opened) return failed("the Wheat store card did not open");
  if (played.closed) return failed("the Wheat store card did not close");
  return completed(played);
}

export const OWNERSHIP_RING_STEPS = [
  { name: "enter-on-map", watchMs: 8_000, verify: inScene("map") },
  { name: "unselected-idle", play: clearTheSelection, watchMs: 10_000, verify: nothingSelected },
  { name: "select-realm", play: tapTheCentre, watchMs: 5_000, verify: ownRealmSelected },
  { name: "selected-idle", watchMs: 10_000, verify: ownRealmSelected },
  { name: "selected-pan", play: panTheMap, watchMs: 1_000, verify: pannedWithOwnRealmSelected },
  { name: "cleared-idle", play: clearTheSelection, watchMs: 10_000, verify: nothingSelected },
];

const EQUIP_WAIT_MS = 120_000;

const EQUIP_MARKS = `JSON.stringify(Object.fromEntries(performance.getEntriesByType("mark").filter((mark) => mark.name.startsWith("equip:")).map((mark) => [mark.name.slice(6), Math.round(mark.startTime)])))`;

const CLEAR_EQUIP_MARKS = `performance.getEntriesByType("mark").filter((mark) => mark.name.startsWith("equip:")).forEach((mark) => performance.clearMarks(mark.name))`;

const UNWORN_OWNED_SKINS = `JSON.stringify(document.querySelector('[data-skin][data-equipped]') === null ? [] : [...document.querySelectorAll('[data-skin][data-standing="owned"]:not([data-equipped])')].map((card) => card.dataset.skin).sort((a, b) => (b === "base") - (a === "base")))`;

const wornCard = (skin) => `document.querySelector('[data-skin="${skin}"][data-equipped]') !== null`;

export function cosmeticsEquipSteps() {
  return [
    firstEntrySteps()[0],
    { name: "app-seal-code", play: applySealCode, watchMs: 0, opensPage: true, verify: sealHeld },
    {
      name: "app-equip-cold",
      play: equipTimed("app-equip-cold", true),
      watchMs: 0,
      opensPage: true,
      verify: equipShown,
    },
    { name: "app-equip-warm", play: equipTimed("app-equip-warm", false), watchMs: 0, verify: equipShown },
  ];
}

const SEAL_LINE = `document.querySelector('[data-ware="seal"]')`;

const SEAL_HELD = `(${SEAL_LINE}?.textContent.includes(${JSON.stringify(wordAt("shop.giftPass"))}) ?? false)`;

const SEAL_REVEALED = `document.querySelector('[role="dialog"][aria-label=${JSON.stringify(wordAt("shop.sealYours"))}]') !== null`;

const SEAL_ROW = `JSON.stringify(${SEAL_LINE} !== null)`;

const CODE_FIELD = "[data-code-entry] input";

const CODE_BOX_SHOWN = `JSON.stringify(document.querySelector("${CODE_FIELD}") !== null)`;

async function applySealCode({ browser }) {
  browser.run(["eval", "location.assign('/shop')"]);
  if (!(await readUntil(() => browser.read(SEAL_ROW), Boolean, SKIN_WAIT_MS)))
    return { missing: "the Shop shows no Ancient Seal" };
  if (browser.read(`JSON.stringify(${SEAL_HELD})`)) return { held: true, already: true };
  browser.click(wordAt("sealCode.haveCode"));
  if (!(await readUntil(() => browser.read(CODE_BOX_SHOWN), Boolean, SKIN_WAIT_MS)))
    return { missing: "the Shop opened no code box" };
  const codeFile = process.env.PERF_SEAL_CODE_FILE;
  if (!codeFile) return { missing: "PERF_SEAL_CODE_FILE names no code to apply" };
  const [code] = JSON.parse(readFileSync(codeFile, "utf8")).codes;
  browser.run(["fill", CODE_FIELD, code]);
  browser.run(["eval", `window.__playtest?.watch("seal-revealed", ${JSON.stringify(SEAL_REVEALED)})`]);
  const pressedAt = Math.round(browser.read("JSON.stringify(performance.now())"));
  browser.click(wordAt("sealCode.redeem"));
  if (!(await readUntil(() => browser.read(`JSON.stringify(${SEAL_REVEALED})`), Boolean, EQUIP_WAIT_MS))) {
    browser.run(["fill", CODE_FIELD, ""]);
    return { held: false };
  }
  const revealedAt = browser.read(`JSON.stringify(window.__playtest?.seenAt("seal-revealed") ?? null)`);
  browser.click(wordAt("shop.collect"));
  if (!(await readUntil(() => browser.read(CODE_BOX_SHOWN), Boolean, SKIN_WAIT_MS)))
    return { missing: "Collect led to no code box" };
  browser.click(wordAt("close"));
  const held = Boolean(await readUntil(() => browser.read(`JSON.stringify(${SEAL_HELD})`), Boolean, SKIN_WAIT_MS));
  return { held, pressToRevealedMs: revealedAt === null ? null : revealedAt - pressedAt };
}

function sealHeld({ played }) {
  if (played.missing) return failed(played.missing, played);
  if (!played.held) return failed("the applied Ancient Seal code never showed held", played);
  return completed(played.already ? { already: true } : { pressToRevealedMs: played.pressToRevealedMs });
}

const equipTimed =
  (watch, freshPage) =>
  async ({ browser }) => {
    if (freshPage) browser.run(["eval", "location.assign('/cosmetics')"]);
    const skins = await readUntil(
      () => browser.read(UNWORN_OWNED_SKINS),
      (found) => found.length > 0,
      SKIN_WAIT_MS,
    );
    const equip = wordAt("cosmetics.equip");
    for (const skin of skins) {
      browser.run(["click", `[data-skin="${skin}"]`]);
      if (!(await readUntil(() => browser.read(buttonNamed(equip)), Boolean, SKIN_WAIT_MS))) continue;
      browser.run(["eval", CLEAR_EQUIP_MARKS]);
      browser.run(["eval", `window.__playtest?.watch(${JSON.stringify(watch)}, ${JSON.stringify(wornCard(skin))})`]);
      const pressedAt = Math.round(browser.read("JSON.stringify(performance.now())"));
      browser.click(equip);
      const worn = await readUntil(() => browser.read(`JSON.stringify(${wornCard(skin)})`), Boolean, EQUIP_WAIT_MS);
      const wornAt = browser.read(`JSON.stringify(window.__playtest?.seenAt(${JSON.stringify(watch)}) ?? null)`);
      return { skin, worn, pressedAt, wornAt, marks: browser.read(EQUIP_MARKS) };
    }
    return { missing: `no owned skin offers ${equip} (${skins.join(", ") || "none unworn"})` };
  };

export function equipSegments({ pressedAt, wornAt, marks }) {
  const between = (from, to) => (marks[from] !== undefined && marks[to] !== undefined ? marks[to] - marks[from] : null);
  return {
    accountMs: between("pressed", "account"),
    gameClientMs: between("account", "attached"),
    sendMs: between("attached", "sent"),
    confirmMs: between("sent", "applied"),
    shownMs: between("applied", "shown"),
    pressToWornMs: wornAt === null ? null : wornAt - pressedAt,
    failed: marks.failed !== undefined,
  };
}

function equipShown({ played }) {
  if (played.missing) return failed(played.missing, played);
  const segments = equipSegments(played);
  if (!played.worn) return failed(`the ${played.skin} card never showed equipped`, { ...played, segments });
  return completed({ skin: played.skin, ...segments });
}

export function armyManagementSteps() {
  let armyId;
  const count = (browser) =>
    browser.read(`JSON.stringify(document.querySelector('${labelCount(`army:${armyId}`)}')?.textContent ?? null)`);
  const press = async (browser, verb, asked = false) => {
    const within = asked ? '[data-kit-sheet] [role="alertdialog"]' : "[data-kit-sheet]";
    const button = await readUntil(() => browser.read(sheetButton(`^${verb}$`, within)), Boolean, SHEET_WAIT_MS);
    if (!button) throw new Error(`Army sheet has no ${verb} button`);
    browser.tap(button.offset);
  };
  return [
    ...FRONTIER_MAP.opening,
    {
      name: "deploy-rehearsal-army",
      play: async ({ browser }) => {
        armyId = undefined;
        const before = browser.armies().map(({ label }) => label);
        await deployFromTheDock({ browser }, 10);
        const arrived = await readUntil(
          () => browser.armies().find(({ label }) => !before.includes(label)),
          Boolean,
          ORDER_OUTCOME_WAIT_MS,
        );
        if (!arrived) return { arrived: false };
        await pickArmy(browser, arrived.label);
        armyId = browser.observe().selection?.army?.id;
        browser.click(arrived.label);
        return { armyId, troops: count(browser) };
      },
      watchMs: 10_000,
      verify: ({ played }) =>
        played.armyId && played.troops === "10"
          ? completed(played)
          : failed("small army not deployed and selected", played),
    },
    {
      name: "delete-rehearsal-army",
      play: async ({ browser, extraScreenshot }) => {
        if (!armyId || browser.observe().selection?.army?.id !== armyId) return { armyId, selected: false };
        await press(browser, "Delete");
        const loss = browser.read(
          `JSON.stringify(document.querySelector('[role="alertdialog"]')?.textContent ?? null)`,
        );
        const fits = browser.read(`JSON.stringify((() => {
          const dialog = document.querySelector('[role="alertdialog"]');
          const sheet = dialog?.closest('[data-kit-sheet]');
          if (!dialog || !sheet) return false;
          const bounds = sheet.getBoundingClientRect();
          return [dialog, ...dialog.querySelectorAll('button')].every((element) => {
            const rect = element.getBoundingClientRect();
            return rect.left >= Math.max(0, bounds.left) && rect.right <= Math.min(innerWidth, bounds.right);
          });
        })())`);
        extraScreenshot("delete-confirmation");
        if (!fits || !loss?.includes(wordAt("armyManagement.loss"))) return { loss, fits };
        await press(browser, "Cancel", true);
        const retained = count(browser) === "10";
        if (!retained) return { armyId, loss, retained };
        await press(browser, "Delete");
        await press(browser, "Delete", true);
        const removed = await readUntil(
          () => count(browser) === null && !browser.observe().selection?.army,
          Boolean,
          ORDER_OUTCOME_WAIT_MS,
        );
        return { armyId, loss, fits, retained, removed };
      },
      watchMs: 10_000,
      verify: ({ played }) =>
        played.fits && played.retained && played.removed
          ? completed(played)
          : failed("army deletion or cancellation did not settle", played),
    },
  ];
}

function ownRealmSelected({ seen }) {
  const onMap = inScene("map")({ seen });
  if (onMap.status !== "completed") return onMap;
  const { selection } = seen;
  if (!selection) return failed(NO_SELECTION_REPORT);
  if (!selection.structure)
    return failed(`no structure is selected (hex ${JSON.stringify(selection.hex)})`, { selection });
  if (!selection.structure.realm || !selection.structure.ownedByViewer) {
    return failed(`structure ${selection.structure.id} is selected, not the player's own realm`, { selection });
  }
  if (!(selection.ringedHexes >= 1)) return failed("the selected realm's holdings are not ringed", { selection });
  return completed({ selection });
}

async function pannedWithOwnRealmSelected(input) {
  const pan = await panned(inScene("map"))(input);
  if (pan.status !== "completed") return pan;
  const selected = ownRealmSelected(input);
  return selected.status === "completed"
    ? completed({ ...pan, ...selected })
    : { ...selected, viewChange: pan.viewChange };
}

function nothingSelected({ seen }) {
  const onMap = inScene("map")({ seen });
  if (onMap.status !== "completed") return onMap;
  const { selection } = seen;
  if (!selection) return failed(NO_SELECTION_REPORT);
  if (selection.hex || selection.structure || selection.ringedHexes > 0) {
    return failed("the map still holds a selection or rings", { selection });
  }
  return completed({ selection });
}

async function clearTheSelection({ browser }) {
  browser.press("Escape");
  browser.press("Escape");
  return {};
}

async function tapTheCentre({ browser }) {
  browser.tap([0, 0]);
  return {};
}

const RELEASE_ATTEMPTS_WATCH_MS = 10_000;

async function waitForTheOrderToLand(browser, pause) {
  const orders = () => browser.observe().selection?.army?.orders ?? null;
  await readUntil(orders, (count) => count === 0, ORDER_SEND_WAIT_MS, { pause });
  await readUntil(orders, (count) => count !== 0, ORDER_OUTCOME_WAIT_MS, { pause });
}

export async function moveAcrossRelease({ base, browser, devTools, extraScreenshot, owner }) {
  if (onADesktop()) throw new Error("stale-release needs the phone viewport for tap then Enter");
  const ready = `${base}-release-ready.json`;
  const applied = `${base}-release-applied.json`;
  if (existsSync(ready) || existsSync(applied)) throw new Error("release evidence already exists; use a new run");
  let army = await focusTheArmyFromItsDock(browser);
  if (!army) {
    await deployFromTheDock({ browser });
    await readUntil(() => browser.armies().length > 0, Boolean, ORDER_OUTCOME_WAIT_MS, { pause: owner.sleep });
    army = await focusTheArmyFromItsDock(browser);
  }
  if (!army) return { army };
  await exploreBesideArmy({ browser, extraScreenshot });
  await waitForTheOrderToLand(browser, owner.sleep);
  const observation = watchReleaseMove(devTools);
  const gate = await openOrderSendGate(devTools);
  try {
    const move = await orderBesideArmy({ browser, extraScreenshot }, "Move");
    const target = move.target;
    if (!target) return { army, target, offered: move.offered };
    const firstSent = await readUntil(() => gate.held() > 0, Boolean, ORDER_SEND_WAIT_MS);
    if (!firstSent) return { army, target, firstSent };
    await observation.before();
    extraScreenshot("held");
    writeFileSync(ready, JSON.stringify({ ready: true }), { mode: 0o600, flag: "wx" });
    const released = await readUntil(
      () => {
        owner.throwIfCancelled();
        return existsSync(applied);
      },
      Boolean,
      180_000,
    );
    if (!released) throw new Error("release application deadline; held move not used as proof");
    const lines = await linesLoggedDuring(browser, () => gate.close());
    const message = browser.read("JSON.stringify(document.body.innerText)");
    extraScreenshot("refused");
    await watchFor(RELEASE_ATTEMPTS_WATCH_MS, { pause: owner.sleep });
    const cost = await observation.measure();
    writeFileSync(`${base}-release-observed.json`, JSON.stringify({ observed: true, cost }), {
      mode: 0o600,
      flag: "wx",
    });
    return {
      army,
      target,
      firstSent,
      applied: true,
      stale: cost.attempts.some((attempt) => attempt.staleRelease),
      cost,
      message,
      provokedErrors: refusalErrors(lines),
    };
  } finally {
    await gate.close();
    observation.stop();
  }
}

function nextOrderSteps() {
  return [
    nextOrderStep("next-order-run", queueTheTileAfter, { next: ["queued", "run"], confirmed: 2 }),
    nextOrderStep(
      "next-order-replaced",
      queueThenReplace,
      { next: ["queued", "dropped:replaced", "queued", "run"], confirmed: 2 },
      { needsOther: true },
    ),
    nextOrderStep("next-order-cancel", queueThenCancel, { next: ["queued", "dropped:cancelled"], confirmed: 1 }),
    nextOrderStep("next-order-escape", queueThenEscape, { next: ["queued", "dropped:cancelled"], confirmed: 1 }),
    nextOrderStep(
      "next-order-refused",
      queueTheTileAfter,
      { next: ["queued", "dropped:refused"], confirmed: 0 },
      { refuse: true },
    ),
  ];
}

function nextOrderStep(name, whileInFlight, expected, { refuse = false, needsOther = false } = {}) {
  const play = withOrderInFlight(whileInFlight, { refuse, needsOther });
  return {
    name,
    play: (input) => (onADesktop() ? { desktop: true } : play(input)),
    watchMs: 8_000,
    verify: ({ played, actionLatency, window }) =>
      played.desktop
        ? blocked(DESKTOP_ORDERS)
        : judgeNextOrder({
            expected,
            played,
            orders: describeOrders({ armyTrace: actionLatency.armyMovement, ...window }),
          }),
  };
}

const DESKTOP_ORDERS = "a desktop orders from the map at once: the queued next order is a phone's";

function withOrderInFlight(whileInFlight, { refuse, needsOther }) {
  return async ({ browser, devTools, extraScreenshot }) => {
    const army = await focusTheReadiestArmy(browser);
    if (!army) return { army };
    const { scanned, targets } = await findOrderTiles(browser, army, needsOther ? threeOrderTiles : orderTiles);
    if (!targets) return { army, scanned };
    const gate = await openOrderSendGate(devTools);
    try {
      browser.tap(targets.first);
      browser.press("Enter");
      const firstSent = await readUntil(() => gate.held() > 0, Boolean, ORDER_SEND_WAIT_MS);
      if (!firstSent) return { army, scanned, targets, firstSent };
      const played = await whileInFlight({ browser, targets, extraScreenshot });
      if (!refuse) {
        await gate.release();
        return { army, scanned, targets, firstSent, ...played };
      }
      const provokedErrors = refusalErrors(await linesLoggedDuring(browser, () => gate.refuse()));
      return { army, scanned, targets, firstSent, ...played, provokedErrors };
    } finally {
      await gate.close();
    }
  };
}

const NO_ANSWER_LINE = new TransactionNoAnswerError("0x0").message;

const WATCH_FOR_NO_ANSWER = `(() => {
  const line = ${JSON.stringify(NO_ANSWER_LINE)};
  const seen = (window.__noAnswerSeen = { lostAt: performance.now(), logged: null, shown: null });
  const logError = console.error;
  console.error = (...parts) => {
    if (seen.logged === null && parts.some((part) => part?.name === "TransactionNoAnswerError")) seen.logged = performance.now();
    logError(...parts);
  };
  const shown = () => {
    if (seen.shown === null && document.body.textContent.includes(line)) seen.shown = performance.now();
  };
  new MutationObserver(shown).observe(document.body, { subtree: true, childList: true, characterData: true });
  return true;
})()`;

const NO_ANSWER_SEEN = `JSON.stringify((({ lostAt, logged, shown }) => ({
  loggedAfterMs: logged === null ? null : Math.round(logged - lostAt),
  shownAfterMs: shown === null ? null : Math.round(shown - lostAt),
}))(window.__noAnswerSeen))`;

const NO_ANSWER_SAID_WITHIN_MS = ACTION_ANSWER_WINDOW_MS + 15_000;

async function orderWithNoAnswer({ browser, devTools, extraScreenshot, owner }) {
  const { army, scanned, targets, deployed } = await armyWithAnOrder(browser, owner);
  if (!targets) return { army, scanned, deployed };
  const gate = await openOrderSendGate(devTools);
  try {
    browser.tap(targets.first);
    browser.press("Enter");
    const firstSent = await readUntil(() => gate.held() > 0, Boolean, ORDER_SEND_WAIT_MS);
    if (!firstSent) return { army, scanned, targets, firstSent };
    extraScreenshot("held");
    browser.read(WATCH_FOR_NO_ANSWER);
    let said = null;
    const lines = await linesLoggedDuring(browser, async () => {
      await gate.lose();
      said = await readUntil(
        () => browser.read(NO_ANSWER_SEEN),
        (seen) => seen.shownAfterMs !== null,
        NO_ANSWER_SAID_WITHIN_MS,
        {
          pause: owner.sleep,
        },
      );
    });
    said ??= browser.read(NO_ANSWER_SEEN);
    extraScreenshot("after");
    const ordersOffered = browser.observe().selection?.army?.orders ?? null;
    return { army, targets, firstSent, said, ordersOffered, provokedErrors: refusalErrors(lines) };
  } finally {
    await gate.close();
  }
}

async function armyWithAnOrder(browser, owner) {
  const army = await focusTheReadiestArmy(browser);
  const found = army ? await findOrderTiles(browser, army, oneOrderTile) : { scanned: [], targets: null };
  if (found.targets) return { army, ...found };
  await letThePickedArmyGo(browser);
  const deployed = await deployFromTheDock({ browser });
  const fresh = deployed.locate
    ? await readUntil(deployed.locate, Boolean, ORDER_OUTCOME_WAIT_MS, { pause: owner.sleep })
    : null;
  if (!fresh) return { army, ...found, deployed: { sheet: deployed.sheet, arrived: false } };
  const freshArmy = await focusTheReadiestArmy(browser);
  return { army: freshArmy, ...(await findOrderTiles(browser, freshArmy, oneOrderTile)), deployed: { arrived: true } };
}

function judgeUnansweredOrder({ played }) {
  if (played.desktop) return blocked(DESKTOP_ORDERS);
  if (!played.army) return blocked("no army to order");
  if (!played.targets) return blocked("no tile beside the army offered an order", played);
  if (!played.firstSent) return failed("the order never left for the network", played);
  if (played.said?.shownAfterMs == null)
    return failed(`no answer came and the page did not say so within ${NO_ANSWER_SAID_WITHIN_MS} ms`, played);
  return completed(played);
}

async function findOrderTiles(browser, army, pick) {
  let scanned = [];
  for (let pass = 1; pass <= TAP_PASSES; pass += 1) {
    scanned = await scanTheRing(browser, army);
    const targets = pick(scanned);
    if (targets) return { scanned, targets };
    await waitFor(browser, ordersPlanned, BURST_SELECT_WAIT_MS);
  }
  return { scanned, targets: null };
}

async function scanTheRing(browser, army) {
  const scanned = [];
  for (const offset of NEIGHBOUR_RING) {
    browser.tap(offset);
    const stillPicked = browser.observe().pressed.includes(army);
    scanned.push({ offset, verb: stillPicked ? orderVerb(browser.orderBar()) : null });
    if (!stillPicked) await pickArmy(browser, army);
  }
  browser.press("Escape");
  return scanned;
}

function orderTiles(scanned) {
  const pairs = scanned
    .map((tile, index) => [tile, scanned[(index + 1) % scanned.length]])
    .filter((pair) => pair.every(offersOrder));
  const moves = (tiles) => tiles.filter(({ verb }) => verb === "Move").length;
  const [first, after] = pairs.toSorted((left, right) => moves(right) - moves(left))[0] ?? [];
  if (!first) return null;
  const other = scanned.find((tile) => offersOrder(tile) && tile !== first && tile !== after);
  return { first: first.offset, after: after.offset, other: other?.offset ?? null };
}

const offersOrder = ({ verb }) => verb === "Explore" || verb === "Move";

const threeOrderTiles = (scanned) => {
  const targets = orderTiles(scanned);
  return targets?.other ? targets : null;
};

const oneOrderTile = (scanned) => {
  const tile = scanned.find(offersOrder);
  return tile ? { first: tile.offset } : null;
};

async function queueTheTileAfter({ browser, targets, extraScreenshot }) {
  browser.tap(targets.after);
  return { queuedShown: nextOrderShown(browser), queuedScreenshot: extraScreenshot("queued") };
}

async function queueThenReplace({ browser, targets, extraScreenshot }) {
  browser.tap(targets.other);
  const queuedShown = nextOrderShown(browser);
  browser.tap(targets.after);
  return { queuedShown, replacedShown: nextOrderShown(browser), queuedScreenshot: extraScreenshot("queued") };
}

async function queueThenCancel({ browser, targets, extraScreenshot }) {
  const queued = await queueTheTileAfter({ browser, targets, extraScreenshot });
  browser.run(["find", "role", "button", "click", "--name", "Cancel"]);
  return { ...queued, shownAfterCancel: nextOrderShown(browser) };
}

async function queueThenEscape({ browser, targets, extraScreenshot }) {
  const queued = await queueTheTileAfter({ browser, targets, extraScreenshot });
  browser.press("Escape");
  return { ...queued, shownAfterEscape: nextOrderShown(browser) };
}

async function queueThenOpenTheRealm({ browser, targets, extraScreenshot }) {
  const queued = await queueTheTileAfter({ browser, targets, extraScreenshot });
  browser.click("Realm");
  await waitFor(browser, (seen) => isIn(seen, "Realm", "hex"), SCENE_WAIT_MS);
  return queued;
}

const nextOrderShown = (browser) => browser.read(`Boolean(document.querySelector('[aria-label="Next order Queued"]'))`);
