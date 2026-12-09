import {
  ACTION_ANSWER_WINDOW_MS,
  deepAxialToTile,
  deepGateTiles,
  deepLayout,
  deepSiteCount,
  TransactionNoAnswerError,
} from "@bibliothecadao/eternum/game-client";
import { ECONOMY_STEPS } from "./economy-steps.mjs";
import { balanceChange, troopChange } from "./lab-answers.mjs";
import {
  sharedWords,
  aspects,
  DEEP_BEASTS,
  deepSites,
  layerName,
  REALM_LEVELS,
  TroopType,
  ResourcesIds,
  RESOURCE_PRECISION,
  resourceName,
} from "@bibliothecadao/types";
import release from "../../../../contracts/l3/world-native/schema/release-definition.json" with { type: "json" };
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  blocked,
  completed,
  describeOrders,
  failed,
  judgeBurst,
  judgeExplore,
  judgeNextOrder,
  judgePlateStamina,
  refusalErrors,
  contextLossErrors,
  compareCensus,
  judgeAfterDoorway,
  LAB_PAGE_READY_SEEN,
  LAB_PAGE_READY_WATCH,
} from "./evidence.mjs";
import { watchReleaseMove } from "./stale-release.mjs";
import { MAP_CAMERA, sameCameraHex } from "../proof-wait.mjs";
import { readUntil, readUntilStill, watchFor } from "./wait.mjs";
import { holdingsStep, labPayPickerStep, purchasesStep } from "./pay-proof.mjs";
import {
  aspectPreselectedStep,
  cosmeticsLoadStep,
  invitePopupStep,
  realmCardStep,
  supplyBuyStep,
  walletScreensStep,
} from "./player-screens.mjs";
import { walletSendStep } from "./wallet-send.mjs";
import { wordAt, wordTemplateAt } from "../words-table.mjs";
import {
  nativeBaneConstants as baneRules,
  nativeOathConstants as oathRules,
  nativeResearchConstants as researchRules,
  nativeRuleConstants as rules,
} from "../../../../contracts/l3/world-native/schema/balance.gen.ts";
import { openOrderSendGate, touchAt, VIEWPORT } from "./browser-session.mjs";
import {
  answerStandingPrompts,
  DAY_SUMMARY_GO_ON,
  declineStandingPopup,
  ENTRY_BUTTON,
  findHomeCardEntry,
} from "./player-entry.mjs";
import { allApplied, gameShardOf, receiptsOf, SENT_ACTIONS, sentSince } from "./chain-receipts.mjs";
import { judgeClickToResult, measureClickToResult } from "./click-latency.mjs";
import { proveResultOnScreen, startResultCapture } from "./result-capture.mjs";
import { measureFrameChanges, recordFrames } from "./frames.mjs";
import { againstTheirThings, judgePlates, PLATES_EXPRESSION } from "./plates.mjs";
import { DESKTOP_MIN_WIDTH, judgeHudLayout, MAP_LEAST_SHARE } from "./hud-layout.mjs";

/**
 * The playtest's steps. Each plays through the controls a player uses, then checks what a player would see, and is
 * judged completed, blocked (the game refused, for a reason a player meets too) or failed. Only completed steps are
 * evidence for what they name.
 */

const VEIL = layerName(1);
const HOLLOW = layerName(2);
const SEASON_QUESTS = release.definition.economy.quests.Some;
const QUEST_LABOR_GRANT = String(BigInt(SEASON_QUESTS.labor) * BigInt(RESOURCE_PRECISION));
const QUEST_ESSENCE_GRANT = String(BigInt(SEASON_QUESTS.essence) * BigInt(RESOURCE_PRECISION));
const T2_KNIGHT_STAMINA_MAX = release.definition.rules.troop_stamina_config.stamina_knight_max * 1.2;
const KNIGHT_OATH_TIER_ONE_PRICE = release.definition.structures.research.find(
  ({ row, tier }) => row === researchRules.ROW_KNIGHT_OATHS && tier === 1,
)?.price;
if (!KNIGHT_OATH_TIER_ONE_PRICE) throw new Error("Release definition missing Knight Oath tier-1 price");
const SCENE_WAIT_MS = 15_000;
const SCENE_HOLD_MS = 3_000;
const PLACE_PRESSES = 2;
const PLAYABLE_WAIT_MS = 30_000;
const DEPLOY = wordAt("deployWord");
const PLACE_WORDS = { Map: [wordAt("world"), layerName(0)], Realm: [wordAt("realm")] };
const CONTROL_ROLES = { button: 'button, [role="button"]', tab: '[role="tab"]' };
const POLL_MS = 500;
const TAP_PASSES = 2;
const ORDER_SEND_WAIT_MS = 10_000;
// An order's outcome, from its send to the army offered orders again.
const ORDER_OUTCOME_WAIT_MS = 30_000;
const HOVER_WAIT_MS = 400;
const HOVER_POLL_MS = 100;
// Escape steps back one thing at a time: a pinned order, an open view, then the selection.
const ESCAPES_TO_DESELECT = 3;
// A refusal comes back with the node's answer; the client has logged it well within this.
const REFUSAL_LOG_MS = 3_000;
const REFUSAL_LINES_GAP_MS = 500;
// A pan moves the whole map under the camera; the same view, animated, changes far less (map-idle records that floor).
const PAN_VIEW_CHANGE_MIN = 6;
// The closest view, where structures cast their shadows too: more notches in than the map has.
const ZOOM_IN_NOTCHES = 15;
// The map's closest camera distance: WORLDMAP_CAMERA_ZOOM.minDistance (worldmap-camera-view-profile.ts), held equal by
// a test. A distance within the tolerance has arrived there.
export const CLOSEST_CAMERA_DISTANCE = 10;
const CLOSEST_DISTANCE_TOLERANCE = 0.05;
// The map's farthest camera distance with labels drawn: WORLDMAP_CAMERA_ZOOM.maxDistance, held equal by a test.
export const FARTHEST_CAMERA_DISTANCE = 45;
// A still map's frames: long enough to span several of the sun's shadow steps, few enough to keep as evidence.
const BURST_ARMIES_MAX = 6;
const BURST_SELECT_WAIT_MS = 5_000;
const BURST_POLL_MS = 10;
const STILL_FRAMES_MS = 6_000;
const STILL_FRAMES_MIN = 30;
// The army's six neighbours on screen, in pixels from the centre, at the map's default zoom (a player run never zooms),
// in ring order from the north-east: each is beside the next, and the last beside the first.
const NEIGHBOUR_RING = [
  [65, -95],
  [137, 0],
  [70, 100],
  [-75, 100],
  [-135, 0],
  [-67, -95],
];

/**
 * The games the step lists are written for: the directory's mode, and the card on the home page a player enters it by,
 * with its call to action. Frontier's card has its title; a Blitz card is found by the game it names, and only a player
 * seated in it can Enter.
 */
const HUD_WORDS = {
  menu: wordAt("menu"),
  season: wordAt("seasonWord"),
  feed: wordAt("events.feed"),
  research: wordAt("research"),
  close: wordAt("close"),
  chat: wordAt("chatWord"),
  settings: wordAt("settingsWord"),
  today: wordAt("todayWord"),
  skipTutorial: wordAt("opening.skipTutorial"),
};

const PHONE_PLACE_PRESSES = {
  [HUD_WORDS.research]: (browser) => browser.tapPlace(HUD_WORDS.research),
  [HUD_WORDS.feed]: (browser) => browser.tapPlace(HUD_WORDS.feed),
  [HUD_WORDS.chat]: (browser) => browser.tapPlace(HUD_WORDS.chat),
  [HUD_WORDS.season]: (browser) => browser.tapPlace(HUD_WORDS.season),
  [HUD_WORDS.settings]: async (browser) => {
    const tile = `section[aria-label="${HUD_WORDS.menu}"] .menu-tiles [aria-label="${HUD_WORDS.settings}"]`;
    if (!browser.read(`Boolean(document.querySelector('${tile}'))`)) browser.tapPlace(HUD_WORDS.menu);
    await readUntil(() => browser.read(`Boolean(document.querySelector('${tile}'))`), Boolean, SHEET_WAIT_MS);
    browser.run(["click", tile]);
  },
};

const DESKTOP_CHAT_STRIP = '[aria-label="Chat strip"]';

async function openPlace(browser, word) {
  if (onADesktop() && word === HUD_WORDS.chat) browser.run(["click", DESKTOP_CHAT_STRIP]);
  else if (onADesktop()) browser.clickTab(word);
  else await PHONE_PLACE_PRESSES[word](browser);
}

// A game's card on Play takes its step by the verb's name (`data-play-verb`, src/shell/play/play-item.tsx).
const FRONTIER = { mode: "frontier", card: { verbs: ["resume", "play"] } };
const BLITZ = { mode: "blitz", card: { verbs: ["enter"] } };

/**
 * What a spectator does: enter on the map (every Frontier session opens there), move the camera, read the season,
 * switch scenes, watch.
 */
export const SPECTATOR_STEPS = [
  { name: "enter-on-map", watchMs: 8_000, verify: inScene("map") },
  { name: "hud-layout", play: readTheHudLayout, watchMs: 0, verify: hudLaidOut(inScene("map")) },
  { name: "map-idle", play: keepTheViewBefore, watchMs: 10_000, verify: idledOn(inScene("map")) },
  { name: "pan", play: panTheMap, watchMs: 17_000, verify: panned(inScene("map")) },
  { name: "zoom", play: zoomOutAndIn, watchMs: 1_000, verify: zoomedOutAndIn(inScene("map")) },
  { name: "season", play: readTheSeason, watchMs: 1_000, verify: seasonReadAndClosed },
  { name: "open-feed-event", play: openAFeedEvent, watchMs: 3_000, verify: openedInThePage },
  { name: "visit-realm", play: visitOtherRealms, watchMs: 0, verify: visitedInThePage },
  { name: "steady", watchMs: 60_000, verify: inScene("map") },
];

/**
 * The world map's frames only: entered, held still, panned and zoomed, as the full walk does them. Short enough to play
 * the same map with the deployed models and with heavier ones (`--model-override`) back to back.
 */
const MAP_FRAME_STEPS = SPECTATOR_STEPS.filter((step) =>
  ["enter-on-map", "map-idle", "pan", "zoom"].includes(step.name),
);

/**
 * The map with nothing pressed, recorded frame by frame at the default view (Medium) and at the closest (Close, where
 * structures cast their shadows too): where a still view keeps changing (shadow edges, water, smoke, flags), each
 * pixel's count of changed frames, to compare two builds on the same view. `opening` reaches the map in the steps'
 * mode and `onMap` is that mode's check that it is drawn.
 */
const stillMapSteps = ({ opening, onMap }) => [
  ...opening,
  { name: "still-medium", play: recordTheStillMap, watchMs: 0, verify: recordedStill(onMap) },
  { name: "zoom-in", play: zoomAllTheWayIn, watchMs: 5_000, verify: zoomedAllTheWayIn(onMap) },
  { name: "still-close", play: recordTheStillMap, watchMs: 0, verify: recordedStill(onMap) },
];

/**
 * The same still map with the sun held where it stands (the dev tools' Time Scrubber, Override Time): whatever still
 * changes on the map does so without the sun moving.
 */
const frozenSunStillMapSteps = ({ opening, onMap }) => [
  ...opening,
  { name: "freeze-sun", play: holdTheSun, watchMs: 3_000, verify: heldTheSun(onMap) },
  ...stillMapSteps({ opening: [], onMap }),
];

const ENTER_ON_MAP = {
  name: "enter-on-map",
  play: enterAsTheRuleOpens,
  watchMs: 8_000,
  verify: enteredAsTheRuleOpens,
};

const FRONTIER_MAP = {
  opening: [ENTER_ON_MAP],
  onMap: inScene("map"),
};
const BLITZ_MAP = {
  opening: [{ name: "open-world", play: toTheWorldMap, watchMs: 3_000, verify: drawn("map") }],
  onMap: drawn("map"),
};

/**
 * What a signed-in player does: realm, map, select the readiest army, read its Wheat store, then a tile tapped for the army
 * while its order is in flight (its next order) in each way that order can leave, and two explores.
 */
const PLAYER_STEPS = [
  ENTER_ON_MAP,
  { name: "hud-layout", play: readTheHudLayout, watchMs: 0, verify: hudLaidOut(inScene("map")) },
  { name: "select-army", play: selectTheReadiestArmy, watchMs: 3_000, verify: armySelected },
  { name: "wheat-store", play: openAndCloseWheatStore, watchMs: 1_000, verify: storeOpenedAndClosed },
  ...nextOrderSteps(),
  { name: "explore-1", play: exploreBesideArmy, watchMs: 6_000, verify: explored },
  { name: "explore-2", play: exploreBesideArmy, watchMs: 6_000, verify: explored },
  // Last: it leaves the map for the realm.
  nextOrderStep("next-order-deselect", queueThenOpenTheRealm, {
    next: ["queued", "dropped:not-selected"],
    confirmed: 1,
  }),
];

/**
 * An action timed from the player's press to its result on screen (owner, 2026-10-28: "I want to reduce as max we can
 * the time between an action submitted and it appearing on the suers screen"). `sends` is the game command it measures
 * (commands.cairo's variant; the lab's relay grant for a labor claim), `press` plays it as a player does and
 * reports the screen region its result shows in; `resultOf` names exactly that result (click-latency.mjs) from what was
 * pressed and what the client and, in the lab, the chain recorded. The step waits long enough for the chain to answer,
 * then cuts the press to the result at each mark the client recorded. With --capture-results it also records the
 * page's frames and fails unless they show the result in its region at its mark (result-capture.mjs).
 */
const clickToResultStep = (name, sends, press, resultOf, { watchMs = RESULT_WATCH_MS } = {}) => ({
  name,
  sends,
  play: async (context) => {
    const stopCapture = context.captureResults
      ? await startResultCapture(context.devTools, context.browser.observe().timeOrigin)
      : null;
    const chainFrom = context.browser.read(LAB_CHAIN_LENGTH);
    const { locate, ...pressed } = { ...(await press(context)), chainFrom };
    await watchFor(watchMs, { pause: context.owner.sleep });
    // A result whose place is known only once it shows (a deployed army) is found after the settle: reading the page
    // while the frames are recorded would hold their acknowledgements, and the screencast with them.
    const played = locate ? { ...pressed, region: locate() } : pressed;
    if (!stopCapture) return played;
    capturedFrames.set(context.base, await stopCapture());
    return { ...played, capturedAs: context.base };
  },
  watchMs: 0,
  verify: async ({ played, probe, actionLatency, window }) => {
    const result = resultOf({ played, actionLatency, since: window.from });
    if (!result) return judgeClickToResult(played, { missing: ["result"] });
    if (result.status === "failed" || result.status === "blocked") return result;
    const measured = measureClickToResult({
      probe,
      actionLatency,
      since: window.from,
      result: { ...result, region: undefined },
    });
    const verdict = sentAsDeclared(judgeClickToResult(played, measured), played, actionLatency, sends);
    if (!played.capturedAs) return verdict;
    const frames = capturedFrames.get(played.capturedAs) ?? [];
    capturedFrames.delete(played.capturedAs);
    if (verdict.status !== "completed") return verdict;
    const place = result.target ?? result.region ?? played.region;
    if (!place) return failed("its result's place on the screen was not found", { clickToResult: measured });
    if (!isOnScreen(place))
      return failed(`its result's place ${JSON.stringify(place)} is not on the screen`, { clickToResult: measured });
    const onScreen = await proveResultOnScreen({
      frames,
      region: result.region ?? played.region,
      target: result.target,
      onset: result.onset,
      before: measured.marks.diff,
      visible: measured.marks.visible,
      pageFrames: probe.frames,
      dir: `${played.capturedAs}-frames`,
    });
    return onScreen.shown
      ? completed({ ...verdict, onScreen })
      : failed(`the screen did not show ${JSON.stringify(result)} at its mark: ${onScreen.reason}`, {
          clickToResult: measured,
          onScreen,
        });
  },
});
/** A box wholly inside the page's viewport: one past its edge is not what the player sees. */
const isOnScreen = ({ left, top, width, height }) =>
  left >= 0 && top >= 0 && left + width <= VIEWPORT.width && top + height <= VIEWPORT.height;

// How many commands the lab's chain has been sent; null outside the lab.
const LAB_CHAIN_LENGTH = `JSON.stringify(window.__labChain ? window.__labChain.sent.length : null)`;

/**
 * In the lab, a step's press must have sent the command it measures (action-coverage.test.ts counts each player command
 * by the step that declares it): one that sent something else measured another action.
 */
const sentAsDeclared = (verdict, played, actionLatency, sends) => {
  if (verdict.status !== "completed" || played.chainFrom == null) return verdict;
  const sent = (actionLatency.chainAnswers ?? []).slice(played.chainFrom).map(({ kind }) => kind);
  return sent.includes(sends)
    ? verdict
    : failed(`the press sent ${sent.join(", ") || "nothing"}, not ${sends}`, played);
};

/** Long enough for a live shard's answer and the frames after it; the lab's chain answers in 300 ms. */
const RESULT_WATCH_MS = 6_000;
/** A season's entry: the settle answered, then the game booted and the realm drawn, on a throttled phone too. */
const SETTLE_RESULT_MS = 25_000;
/** Frames a step recorded with --capture-results, held until its verdict reads them: never in its transcript. */
const capturedFrames = new Map();

/**
 * The tile an explore targeted, as its own record names it: the one tile its result may show, and on screen, its
 * ground, which must read as explored, not its fog (an outline or a plate changing round it proves nothing).
 */
const exploredTile = ({ played, actionLatency, since }) => {
  const record = (actionLatency.clientActions ?? []).find(
    (action) => action.operation === "explore_reveal" && action.phases.click >= since && action.targetHex,
  );
  return (
    record && {
      presented: `explore:${record.targetHex.col},${record.targetHex.row}`,
      target: played.target && tileInterior(played.target),
    }
  );
};

/** The building the lab's chain wrote for the step's CreateBuilding: its plot and its category. */
const builtBuilding = ({ actionLatency }) => {
  const building = (actionLatency.chainAnswers ?? [])
    .filter(({ kind }) => kind === "CreateBuilding")
    .at(-1)
    ?.answered.find(({ model }) => model === "Building")?.value;
  return building && { presented: `building:${building.inner_col},${building.inner_row}:${building.category}` };
};

/**
 * Every action a player's press sends, each timed from the press to the frame that shows its result: on the map, an
 * explore (its tile's terrain presented) and a move (the army's walk started); in the realm, the castle raised a level
 * (its sheet naming exactly the next level) and a building placed (that building, on that plot, drawn).
 */
const UNANSWERED_ORDER_STEPS = [
  { name: "open-map", play: goTo("Map", "map"), watchMs: 3_000, verify: inScene("map") },
  {
    name: "order-unanswered",
    play: (input) => (onADesktop() ? { desktop: true } : orderWithNoAnswer(input)),
    watchMs: 2_000,
    verify: judgeUnansweredOrder,
  },
];

const ACTION_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  clickToResultStep("explore", "Explore", exploreBesideArmy, exploredTile),
  clickToResultStep(
    "move",
    "Move",
    (context) => orderBesideArmy(context, "Move"),
    ({ played }) => played.armyId && { presented: `walk:${played.armyId}` },
  ),
  { name: "open-realm", play: goTo("Realm", "hex"), watchMs: 3_000, verify: inScene("hex") },
  clickToResultStep("level-up", "LevelUp", raiseTheCastle, ({ played }) => played.raisedTo && { watch: "level-up" }),
  clickToResultStep("build", "CreateBuilding", buildOnAnOpenPlot, builtBuilding),
  { name: "back-to-map", play: backToTheMap, watchMs: 3_000, verify: backOnTheMap },
];

const SPIRE_ACTION_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "select-army", play: selectTheReadiestArmy, watchMs: 1_500, verify: armySelected },
  { name: "spire-card", play: pressSpire, watchMs: 0, verify: spireCardOffersDepths },
  clickToResultStep(
    "enter-depth",
    "EnterDepth",
    enterTheVeilFromItsCard,
    ({ played }) => played.armyId && { presented: `army-shown:${played.armyId}` },
  ),
];

async function enterTheVeilFromItsCard({ browser }) {
  const armyId = browser.observe().selection?.army?.id ?? null;
  browser.click(`Enter ${VEIL}`);
  // The view switches to the arrival, so the army's place on screen is read once it stands there.
  const locate = () => {
    const armyAt = armyOnScreen(browser, armyId);
    return armyAt && armyRegion(armyAt);
  };
  return { armyId, locate };
}

const mapSignsSteps = (place) => [
  {
    name: "enter-on-map",
    play: place === "Map" ? undefined : diveToOwnArmy(place),
    watchMs: 3_000,
    verify: inScene("map", place),
  },
  { name: "zoom-in", play: zoomAllTheWayIn, watchMs: 2_000, verify: zoomedAllTheWayIn(inScene("map", place)) },
  { name: "map-zoom", play: zoomAllTheWayOut, watchMs: 2_000, verify: zoomedAllTheWayOut(inScene("map", place)) },
];

function diveToOwnArmy(place) {
  return async (context) => {
    const dive = await chooseLayer(place)(context);
    const [army] = context.browser.armies();
    await pickArmy(context.browser, army.label);
    await closePickedArmy(context.browser);
    return dive;
  };
}

const BANE_LIFT_WAIT_MS = 90_000;
const BANE_LIFT_FRAMES = [
  ["burst", 0],
  ["clearing", 700],
  ["lifted", 1_500],
  ["clear", 3_000],
];
const SCENE_LIGHT = `(() => {
  const manager = window.__gameRenderer.sceneManager;
  const scene = manager.getSceneByName(manager.getCurrentScene()).getScene();
  let sun = 0;
  scene.traverse((node) => { if (node.isDirectionalLight) sun = Math.max(sun, node.intensity); });
  const sky = scene.background;
  return JSON.stringify({ sun, red: sky.r, blue: sky.b });
})()`;

const HIDE_DEV_OVERLAYS = `(() => {
  const style = document.createElement("style");
  style.textContent = ".lil-gui, [data-testid='dev-sync-overlay'] { display: none !important; }";
  document.head.appendChild(style);
  return true;
})()`;

const baneLiftSteps = (place) => [
  {
    name: "enter-on-map",
    play: place === "Map" ? undefined : diveToOwnArmy(place),
    watchMs: 3_000,
    verify: inScene("map", place),
  },
  { name: "bane-lifts", play: filmTheBaneLift, watchMs: 0, verify: baneLifted },
];

async function filmTheBaneLift({ browser, extraScreenshot }) {
  browser.read(HIDE_DEV_OVERLAYS);
  extraScreenshot("baned");
  const light = () => browser.read(SCENE_LIGHT);
  const baned = light();
  const burst = await readUntil(light, (now) => now.sun > baned.sun + 1, BANE_LIFT_WAIT_MS, { everyMs: 100 });
  let filmedAt = 0;
  for (const [name, at] of BANE_LIFT_FRAMES) {
    await watchFor(at - filmedAt);
    filmedAt = at;
    extraScreenshot(name);
  }
  return { baned, burst, clear: light() };
}

const baneLifted = ({ played }) =>
  played.burst.sun > played.baned.sun + 1 && played.clear.blue > played.baned.blue
    ? completed(played)
    : failed("the red day did not lift with a burst of light", played);

const RELIC_FORECAST_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  {
    name: "activate-relics-and-read-forecast",
    watchMs: 0,
    play: async (context) => {
      const { browser, extraScreenshot } = context;
      await pickTheSpireArmy({ browser });
      const before = await openTheRuinsCardUntil(showsBothSides)({
        ...context,
        extraScreenshot: (name) => extraScreenshot(`before-${name}`),
      });
      const beforeText = browser.read(`JSON.stringify(document.querySelector('[data-kit-sheet]')?.textContent ?? '')`);
      browser.press("Escape");
      await openTheArmyPanel(browser);
      for (const [index, name] of ["Uncommon Blade", "Common Ward"].entries()) {
        browser.run(["find", "role", "tab", "click", "--name", name]);
        browser.run(["find", "role", "button", "click", "--name", `Activate ${name}`]);
        await readUntil(
          () => browser.read(`window.__labChain?.sent.filter(row => row.command.kind === 'ApplyRelic').length ?? 0`),
          (count) => count === index + 1,
          MERGE_WAIT_MS,
        );
        await readUntil(
          () => browser.read(`Boolean(document.querySelector('[data-army-relics] button[disabled]'))`),
          (disabled) => !disabled,
          MERGE_WAIT_MS,
        );
      }
      browser.press("Escape");
      const after = await openTheRuinsCardUntil(showsBothSides)({
        ...context,
        extraScreenshot: (name) => extraScreenshot(`after-${name}`),
      });
      return {
        before: before.after,
        after: after.after,
        beforeText,
        afterText: browser.read(`JSON.stringify(document.querySelector('[data-kit-sheet]')?.textContent ?? '')`),
        sent: browser.read(`window.__labChain?.sent.filter(row => row.command.kind === 'ApplyRelic') ?? []`),
      };
    },
    verify: ({ played }) => {
      const effects = played.sent
        .flatMap((row) => row.answered ?? [])
        .filter((row) => row.model === "ArmyRelicEffect")
        .map((row) => row.value);
      return played.before.sides.length === 2 &&
        played.after.sides.length === 2 &&
        JSON.stringify(played.before.sides) !== JSON.stringify(played.after.sides) &&
        effects.some((effect) => effect.kind === "Blade" && effect.rank === 2) &&
        effects.some((effect) => effect.kind === "Ward" && effect.rank === 1)
        ? completed(played)
        : failed("switching on Blade and Ward must change the forecast and record both active effects", played);
    },
  },
];

/**
 * A fight (the lab's fight game): the army selected, the ruin beside it opened for its card from the tile that offers
 * Attack (a desktop's right-click, a phone's two taps), then the card's Attack; the result is the army's token showing
 * exactly the troops the chain left it.
 */
const BATTLE_TARGET_STEPS = battleTargetSteps(attackFromTheSiteCard, "Map");
const DEEP_BATTLE_TARGET_STEPS = battleTargetSteps(attackFromTheDeepCard, "Deep");
const TAKE = wordAt("deep.take");
const DEEP_TAKE_STATE = `JSON.stringify({
  sheet: document.querySelector("[data-kit-sheet]")?.getAttribute("aria-label") ?? null,
  take: [...(document.querySelector("[data-kit-sheet]")?.querySelectorAll("button") ?? [])].some((button) => (button.getAttribute("aria-label") || button.textContent.trim()) === ${JSON.stringify(TAKE)}),
  survivors: document.querySelector("[data-kit-sheet] [data-guard-survivors-count]")?.textContent ?? null,
  ticked: document.querySelector('[data-kit-sheet] [data-guard-survivors] [role="checkbox"]')?.getAttribute("aria-checked") ?? null,
  tick: (() => {
    const box = document.querySelector('[data-kit-sheet] [data-guard-survivors] [role="checkbox"]')?.getBoundingClientRect();
    return box ? [Math.round(box.left + box.width / 2 - innerWidth / 2), Math.round(box.top + box.height / 2 - innerHeight / 2)] : null;
  })(),
  entering: document.querySelector('[data-kit-sheet] [data-take-guard-loadout] [data-transfer-loadout="good"]')?.textContent ?? null,
  guards: [...document.querySelectorAll("[data-kit-sheet] [data-guard-slot] [data-slot-count]")].map((tile) => tile.textContent),
  sent: (window.__labChain?.sent ?? []).filter(({ answered }) => answered.length > 0).map(({ command }) => command.kind),
  seatedOaths: (window.__labChain?.sent ?? []).flatMap(({ answered }) => answered).filter(({ model, value }) => model === "Guard" && value).map(({ value }) => Number(value.oaths)).pop() ?? null,
  armyLeft: (window.__labChain?.sent ?? []).flatMap(({ answered }) => answered).some(({ model, value }) => model === "ExplorerTroops" && value === null),
})`;
const ENTERS = wordAt("deep.enters");
const OATHS_ENTER = wordTemplateAt("transferTroops.oaths", [""]);

async function openTheTakeCard({ browser, extraScreenshot }) {
  await parkThePointer(browser);
  const before = browser.read(DEEP_HELD_SITE_STATE);
  if (!before.site) return { before };
  if (onADesktop()) browser.rightClick(before.site);
  else browser.tap(before.site);
  const card = await readUntil(
    () => browser.read(DEEP_TAKE_STATE),
    (state) => state.take,
    SHEET_WAIT_MS,
  );
  extraScreenshot("take-card");
  return { card };
}

async function tickGuardWithSurvivors({ browser, extraScreenshot }) {
  const before = browser.read(DEEP_TAKE_STATE);
  if (!before.tick) return { before };
  browser.tap(before.tick);
  const card = await readUntil(
    () => browser.read(DEEP_TAKE_STATE),
    (state) => state.ticked === "true" && state.entering !== null,
    SHEET_WAIT_MS,
  );
  extraScreenshot("guard-ticked");
  return { before, card };
}

async function takeAndGuard({ browser, extraScreenshot }) {
  const before = browser.read(DEEP_TAKE_STATE);
  browser.click(TAKE);
  extraScreenshot("take-and-guard-pending");
  await readUntil(
    () => browser.read(DEEP_TAKE_STATE),
    (state) => state.sent.includes("ManageTroops"),
    MERGE_WAIT_MS,
  );
  const guarded = (state) => state.sheet === HELD_SITE.name && state.guards.length > 0;
  if (!guarded(browser.read(DEEP_TAKE_STATE))) browser.tap(browser.read(DEEP_HELD_SITE_STATE).site);
  const card = await readUntil(() => browser.read(DEEP_TAKE_STATE), guarded, SHEET_WAIT_MS);
  extraScreenshot("taken-and-guarded");
  return { before, card };
}

const DEEP_TAKE_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map", "Deep") },
  { name: "select-army", play: selectTheReadiestArmy, watchMs: 1_500, verify: armySelected },
  {
    name: "take-card",
    watchMs: 0,
    play: openTheTakeCard,
    verify: ({ played }) =>
      played.card?.sheet === HELD_SITE.name && played.card.survivors && played.card.ticked === "false"
        ? completed(played)
        : failed("An empty site beside the army must offer Take with Guard with survivors unticked", played),
  },
  {
    name: "tick-guard",
    watchMs: 0,
    play: tickGuardWithSurvivors,
    verify: ({ played }) =>
      played.card?.entering?.includes(ENTERS) && played.card.entering.includes(OATHS_ENTER)
        ? completed(played)
        : failed("Ticking Guard with survivors must show the army's Oaths entering the slot", played),
  },
  {
    name: "take-and-guard",
    watchMs: 0,
    play: takeAndGuard,
    verify: ({ played }) =>
      played.card.sent.slice(-2).join() === "BattleGuard,ManageTroops" &&
      played.card.guards.includes(played.before.survivors) &&
      played.card.seatedOaths > 0 &&
      played.card.armyLeft
        ? completed(played)
        : failed("One press must take the site, then guard it with the whole army and its Oaths", played),
  },
];
const DEEP_ARMY_BATTLE_STEPS = battleTargetSteps(
  (context) => attackFromTheSiteCard(context, "Battle"),
  "Deep",
  false,
  "Battle",
  0,
);

function battleTargetSteps(attack, place, withOaths = false, kind = "BattleGuard", offset = place === "Deep" ? 8 : 0) {
  const fields = readFileSync(
    resolve(
      dirname(fileURLToPath(import.meta.url)),
      `../../../../contracts/l3/world-native/tests/fixtures/${withOaths ? "oath-damage" : "frontier-marks"}.txt`,
    ),
    "utf8",
  )
    .trim()
    .split(/\s+/)
    .map(Number);
  const values = fields.filter((_, index) => !withOaths || index % 10 >= 6);
  return [
    { name: "enter-on-map", watchMs: 3_000, verify: inScene("map", place) },
    { name: "select-army", play: selectTheReadiestArmy, watchMs: 1_500, verify: armySelected },
    ...[
      ["first-attack", values[offset + 2], values[offset + 3]],
      ["same-fight", values[offset + 6], values[offset + 7]],
    ].map(([name, attacker, defender]) =>
      clickToResultStep(name, kind, attack, ({ played, actionLatency }) => {
        const answer = (actionLatency.chainAnswers ?? []).filter((entry) => entry.kind === kind).at(-1);
        const rows = answer?.answered ?? [];
        const army = rows.find(({ model }) => model === "ExplorerTroops")?.value;
        const guard =
          rows.find(({ model }) => model === "Guard")?.value ??
          rows.find(({ model, value }) => model === "ExplorerTroops" && value.explorer_id !== army?.explorer_id)?.value;
        const combat = rows.find(({ model }) => model === "ArmyCombat")?.value;
        const openingRecorded =
          name === "first-attack"
            ? combat && guard && BigInt(combat.last_target) === BigInt(guard.explorer_id ?? guard.structure_id)
            : combat === undefined;
        return played.watching &&
          army &&
          guard &&
          openingRecorded &&
          BigInt(army.troops.count) === BigInt(attacker) * 1_000_000_000n &&
          BigInt(guard.troops.count) === BigInt(defender) * 1_000_000_000n &&
          played.forecast?.length === 2 &&
          played.forecast[0].startsWith("Army ") &&
          new RegExp(`→ ${attacker},(?!\\d)`).test(played.forecast[0]) &&
          new RegExp(`→ ${defender},(?!\\d)`).test(played.forecast[1])
          ? { watch: "fought" }
          : undefined;
      }),
    ),
  ];
}

const FIGHT_ACTION_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "select-army", play: selectTheReadiestArmy, watchMs: 1_500, verify: armySelected },
  clickToResultStep(
    "attack",
    "BattleGuard",
    attackFromTheSiteCard,
    ({ played }) => played.watching && { watch: "fought" },
  ),
];

/**
 * An attack that costs the army its life (the lab's fight-lost game), from the site's card as lab-actions-fight attacks:
 * the loss stands in the panel's place, then the panel closes by itself, nothing left standing for the gone army.
 */
const FIGHT_LOST_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "select-army", play: selectTheReadiestArmy, watchMs: 1_500, verify: armySelected },
  { name: "attack-lost", play: attackAndReadTheLoss, watchMs: 500, verify: lossShown },
  { name: "loss-closes", play: readTheLossClose, watchMs: 500, verify: lossClosed },
];
const armyLost = () => wordAt("fight.armyLost");
/** Past the loss's moment in the panel (ArmyLostSheet's ARMY_LOST_MS, 3 s), with room for a slow frame. */
const LOSS_CLOSES_WAIT_MS = 6_000;

async function attackAndReadTheLoss(context) {
  const attacked = await attackFromTheSiteCard(context);
  const shown = await readUntil(
    () => context.browser.read(MERGE_STATE),
    (state) => state.sheet === armyLost(),
    SHEET_WAIT_MS,
  );
  return { ...attacked, sheet: shown.sheet, sent: shown.sent, destroyed: shown.destroyed };
}

function lossShown({ played }) {
  if (!played.sent?.includes("BattleGuard"))
    return failed(`no attack was sent (offered ${played.offered?.join(", ")})`);
  if (!played.destroyed?.includes(played.army)) return failed(`the chain did not answer ${played.army} lost`);
  return played.sheet === armyLost()
    ? completed({ army: played.army, sheet: played.sheet })
    : failed(`expected "${armyLost()}" in the panel, saw ${played.sheet ?? "no sheet"}`);
}

async function readTheLossClose({ browser }) {
  const shown = await readUntil(
    () => browser.read(MERGE_STATE),
    (state) => state.sheet === null,
    LOSS_CLOSES_WAIT_MS,
  );
  return { sheet: shown.sheet, selected: browser.observe().selection?.army ?? null };
}

function lossClosed({ played }) {
  if (played.sheet !== null) return failed(`expected the panel closed after the loss, saw ${played.sheet}`);
  return played.selected === null
    ? completed({ closed: true })
    : failed(`expected no army selected after its loss, saw ${JSON.stringify(played.selected)}`);
}

async function attackFromTheSiteCard({ browser }, kind = "BattleGuard") {
  const army = browser.observe().selection?.army?.id;
  const armyAt = armyOnScreen(browser, army);
  if (!army || !armyAt) return { army, offered: [] };
  const target = await findTheAttack(browser, armyAt);
  if (!target.offset) return { army, offered: target.offered };
  if (onADesktop()) browser.rightClick(target.offset);
  else if (!target.opened) browser.tap(target.offset);
  const sheet = await readUntil(
    () => browser.read(MERGE_STATE),
    (shown) => shown.buttons.includes("Attack"),
    SHEET_WAIT_MS,
  );
  if (!sheet.buttons.includes("Attack")) return { army, offered: target.offered, target: target.offset, sheet };
  const token = browser.read(armyToken(army));
  const forecast = browser.read(
    `Array.from(document.querySelectorAll('[data-kit-sheet] [data-fight-side]'), node => node.getAttribute('aria-label'))`,
  );
  reportTheFirstFrame(browser, "fought", tokensShowTheChainsCounts(browser, kind));
  browser.click("Attack");
  return { army, offered: target.offered, target: target.offset, forecast, watching: true, region: token?.region };
}

/**
 * The tile beside the army that offers Attack: a desktop reads each one's hover; a phone taps each one, and a site's
 * tap opens its card (or an order bar naming Attack, which a second tap opens).
 */
async function findTheAttack(browser, armyAt) {
  if (onADesktop()) {
    const { target, scanned } = await findOrderTile(browser, ["Attack"], armyAt);
    return { offset: target?.offset, offered: scanned.map((seen) => seen.verb) };
  }
  const offered = [];
  for (const [dx, dy] of NEIGHBOUR_RING) {
    const offset = [armyAt[0] + dx, armyAt[1] + dy];
    browser.tap(offset);
    const { card, offer } = await readUntil(
      () => ({ card: browser.read(MERGE_STATE), offer: orderVerb(browser.orderBar()) }),
      (shown) => shown.card.buttons.includes("Attack") || shown.offer !== null,
      HOVER_WAIT_MS,
      { everyMs: HOVER_POLL_MS },
    );
    if (card.buttons.includes("Attack")) return { offset, offered, opened: true };
    offered.push(offer);
    if (offer === "Attack") return { offset, offered };
    if (!browser.observe().selection?.army) await focusTheArmyFromItsDock(browser);
  }
  return { offset: null, offered };
}

/** An army's mark on the map (its token, or its plate while open): its box on the page, read before its result changes it. */
const armyToken = (army) => `JSON.stringify((() => {
  const rect = document.querySelector('.mp-at[data-key="army:${army}"]')?.firstElementChild?.getBoundingClientRect();
  return rect ? { region: { left: Math.round(rect.left), top: Math.round(rect.top), width: Math.round(rect.width), height: Math.round(rect.height) } } : null;
})())`;

/**
 * Every army in the next command's answer shows its resulting count on its token: the fight's attacker, both armies
 * of a transfer. A previous answer cannot satisfy the watch before the new command runs.
 */
const tokensShowTheChainsCounts = (browser, kind) => {
  const after = browser.read("window.__labChain?.sent.length ?? 0");
  return `(() => {
  const answer = (window.__labChain?.sent ?? []).slice(${after}).filter(({ command }) => command.kind === "${kind}").at(-1);
  const rows = (answer?.answered ?? []).filter(({ model, value }) => model === "ExplorerTroops" && value !== null);
  return rows.length > 0 && rows.every(({ value }) =>
    document.querySelector('.mp-at[data-key="army:' + value.explorer_id + '"] .mp-count')?.textContent ===
      (BigInt(value.troops.count) / 1000000000n).toLocaleString("en-US"));
})()`;
};

/**
 * Two of the realm's armies merged (the lab's merge game): the spire's army picked, the other right-clicked for the
 * transfer card, then its Merge; the result is the army the chain removed leaving the map.
 */
function mergeActionSteps() {
  const tiles = { byArmy: null };
  return [
    { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
    { name: "pick-army", play: pickTheSpireArmy, watchMs: 0, verify: spireArmyPicked },
    { name: "open-merge", play: (context) => openTheMerge(context, tiles), watchMs: 0, verify: mergeCardOpen },
    clickToResultStep("merge", "ManageTroops", (context) => mergeTheArmies(context, tiles), mergedAway),
  ];
}

/** Presses Merge on the sheet, then presses the confirmation when the transfer ends a loadout. */
async function mergeTheArmies({ browser }, tiles) {
  const merge = browser.read(MERGE_BUTTON);
  if (!merge) return { merge, tiles: tiles.byArmy };
  browser.tap(merge.offset);
  const confirm = await readUntil(() => browser.read(MERGE_CONFIRM_BUTTON), Boolean, SHEET_WAIT_MS);
  if (confirm) browser.tap(confirm.offset);
  return { merge, confirm, tiles: tiles.byArmy };
}

/**
 * The open sheet's button whose text or label matches `pattern` (a regular expression, any case): its name and where it
 * is, scrolled into the sheet's view as a player scrolls to it (a phone's sheet runs past its screen). A button that
 * shows only a figure is named by its label ("Refill 73").
 */
const sheetButton = (pattern, within = "[data-kit-sheet]") => `JSON.stringify((() => {
  const matches = (text) => new RegExp(${JSON.stringify(pattern)}, "i").test(text ?? "");
  const button = [...document.querySelectorAll(${JSON.stringify(`${within} button`)})]
    .find((candidate) => matches(candidate.textContent.trim()) || matches(candidate.getAttribute("aria-label")));
  if (!button) return null;
  button.scrollIntoView({ block: "nearest" });
  const rect = button.getBoundingClientRect();
  return {
    name: button.textContent.trim(),
    offset: [Math.round(rect.left + rect.width / 2 - innerWidth / 2), Math.round(rect.top + rect.height / 2 - innerHeight / 2)],
    region: { left: Math.round(rect.left), top: Math.round(rect.top), width: Math.round(rect.width), height: Math.round(rect.height) },
    row: (({ left, top, width, height }) => ({ left: Math.round(left), top: Math.round(top), width: Math.round(width), height: Math.round(height) }))(button.parentElement.getBoundingClientRect()),
  };
})())`;

const MERGE_BUTTON = sheetButton("merge into");
const MERGE_CONFIRM_BUTTON = sheetButton("merge into", '[data-kit-sheet] [role="alertdialog"]');

/**
 * Troops moved from one of the realm's armies to the other beside it (the lab's merge game): the spire's army picked,
 * the other right-clicked for the transfer card, then 500 typed as the troops it sends and Move pressed; the result is
 * both armies' tokens showing exactly the counts the chain answered.
 */
function transferActionSteps() {
  const tiles = { byArmy: null };
  return [
    { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
    { name: "pick-army", play: pickTheSpireArmy, watchMs: 0, verify: spireArmyPicked },
    { name: "open-transfer", play: (context) => openTheMerge(context, tiles), watchMs: 0, verify: mergeCardOpen },
    clickToResultStep(
      "transfer",
      "ManageTroops",
      (context) => sendSomeTroops(context, tiles),
      ({ played }) => played.watching && { watch: "transferred" },
    ),
  ];
}

const TROOPS_SENT = 500;
const TRANSFER_AMOUNT = '[data-kit-sheet] input[aria-label^="Troops "]';

/** Types the troops sent, then presses the card's Move where it is drawn, watching both armies' counts. */
async function sendSomeTroops({ browser }, tiles) {
  browser.run(["fill", TRANSFER_AMOUNT, String(TROOPS_SENT)]);
  const move = await readUntil(() => browser.read(sheetButton("^Move ")), Boolean, SHEET_WAIT_MS);
  if (!move) return { move };
  const tokens = Object.keys(tiles.byArmy ?? {}).map((army) => browser.read(armyToken(army))?.region);
  if (tokens.length !== 2 || !tokens.every(Boolean)) return { move: move.name, tokens };
  reportTheFirstFrame(browser, "transferred", tokensShowTheChainsCounts(browser, "ManageTroops"));
  browser.tap(move.offset);
  return { move: move.name, watching: true, region: boxAround(tokens) };
}

/** The smallest box holding every region given. */
const boxAround = (regions) => {
  const left = Math.min(...regions.map((region) => region.left));
  const top = Math.min(...regions.map((region) => region.top));
  const right = Math.max(...regions.map((region) => region.left + region.width));
  const bottom = Math.max(...regions.map((region) => region.top + region.height));
  return { left, top, width: right - left, height: bottom - top };
};

/**
 * A new army deployed (the lab's actions game): the dock's Deploy slot, the sheet's Max, then its Deploy; the result is
 * the army the chain created drawn on the map, beside the realm.
 */
const SCOUT_DEPLOY_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  clickToResultStep(
    "deploy-scouts",
    "CreateExplorer",
    (context) => deployFromTheDock(context, 400, sharedWords.frontierTroopNames[TroopType.Paladin].other),
    scoutsDeployed,
  ),
];

const TOWN_DEPLOY_STEPS = [
  { name: "enter-on-map", watchMs: 3000, verify: inScene("map") },
  clickToResultStep(
    "deploy-archers",
    "CreateExplorer",
    (context) => deployFromTheDock(context, 400, sharedWords.frontierTroopNames[TroopType.Archer].other),
    archersDeployed,
  ),
];

const DEPLOY_COUNT = "[data-kit-sheet] .size-row .ui-field input";
const setDeployCount = (browser, count) =>
  browser.read(`(() => {
    const field = document.querySelector(${JSON.stringify(DEPLOY_COUNT)});
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(field, ${JSON.stringify(String(count))});
    field.dispatchEvent(new Event("input", { bubbles: true }));
    return field.value;
  })()`);
const DEPLOY_TROOPS = `JSON.stringify(document.querySelector(${JSON.stringify(DEPLOY_COUNT)})?.value ?? null)`;

const DEPLOY_ACTION_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  clickToResultStep("deploy", "CreateExplorer", deployFromTheDock, armyDeployed),
];

async function deployFromTheDock({ browser }, amount, troopName, atMost = Infinity) {
  const before = Object.keys(browser.read(ARMY_TILES));
  await pressOnceDrawn(browser, "button", DEPLOY);
  const sheet = await readUntil(
    () => browser.read(SHEET_NAME),
    (name) => name === DEPLOY,
    SHEET_WAIT_MS,
  );
  if (sheet !== DEPLOY) return { sheet };
  if (troopName) browser.click(troopName);
  if (amount !== undefined) setDeployCount(browser, amount);
  if (Number(String(browser.read(DEPLOY_TROOPS)).replace(/,/g, "")) > atMost) setDeployCount(browser, atMost);
  const deploy = await readUntil(() => browser.read(sheetButton("^Deploy$")), Boolean, SHEET_WAIT_MS);
  if (!deploy) return { sheet, deploy };
  browser.tap(deploy.offset);
  const locate = () => {
    const arrived = Object.entries(browser.read(ARMY_TILES)).find(([army]) => !before.includes(army));
    return arrived ? armyRegion(arrived[1]) : null;
  };
  return { sheet, before, locate };
}

const DEPLOYED = 400n * BigInt(RESOURCE_PRECISION);

function scoutsDeployed(context) {
  return troopDeployment(context, "Paladin", ResourcesIds.Paladin, 800n * BigInt(RESOURCE_PRECISION));
}

function archersDeployed(context) {
  return troopDeployment(context, "Archer", ResourcesIds.Archer, 720n * BigInt(RESOURCE_PRECISION));
}

function troopDeployment(context, category, resource, wheat) {
  const answer = (context.actionLatency.chainAnswers ?? []).filter(({ kind }) => kind === "CreateExplorer").at(-1);
  if (!answer) return undefined;
  const army = answer.answered.find(({ model }) => model === "ExplorerTroops")?.value;
  if (
    army?.troops.category !== category ||
    BigInt(army.troops.count) !== DEPLOYED ||
    balanceChange(answer, resource) !== -DEPLOYED ||
    balanceChange(answer, ResourcesIds.Wheat) !== -wheat ||
    balanceChange(answer, ResourcesIds.Knight) !== undefined
  )
    throw new Error("Deployment changed the wrong troops or price");
  return armyDeployed(context);
}

/** The army the lab's chain created for the step's CreateExplorer, drawn on the map. */
function armyDeployed({ actionLatency }) {
  const army = (actionLatency.chainAnswers ?? [])
    .filter(({ kind }) => kind === "CreateExplorer")
    .at(-1)
    ?.answered.find(({ model, value }) => model === "ExplorerTroops" && value !== null)?.value.explorer_id;
  return army && { presented: `army-shown:${army}` };
}

/** The Aspect step's cards in the order drawn: each one's label, invite tag and whether it can be tapped. */
const ASPECT_CARDS = `JSON.stringify([...document.querySelectorAll(".app-aspect-card")].map((card) => ({
  label: card.getAttribute("aria-label"),
  invite: card.querySelector("[data-aspect-invited]")?.textContent ?? null,
  open: !card.disabled,
})))`;
const ORDER_CHOICES = `JSON.stringify([...document.querySelectorAll(".aspect-picker__order")].map((order) => ({
  label: order.getAttribute("aria-label"),
  order: order.dataset.order,
})))`;
const chooseFirstOrder = async (browser) => {
  const orders = await readUntil(
    () => browser.read(ORDER_CHOICES),
    (shown) => shown.length === 4,
    PLAYABLE_WAIT_MS,
  );
  browser.click(orders[0].label);
  const foundLabel = wordAt("homeStep.found");
  await readUntil(() => browser.read(buttonLabelled(`^${foundLabel}$`)), Boolean, PLAYABLE_WAIT_MS);
  browser.click(foundLabel);
  return orders;
};
const ASPECT_SETTLES = `JSON.stringify((window.__labChain?.sent ?? [])
  .filter(({ command }) => command.kind === "SettleSeason")
  .map(({ command }) => command.span.slice(1).map((felt) => BigInt(felt).toString())))`;
const FOUNDED_ASPECTS = `JSON.stringify((window.__labChain?.sent ?? [])
  .filter(({ command }) => command.kind === "SettleSeason")
  .map(({ answered }) => Number((answered ?? []).find(({ model }) => model === "HomeAspect")?.value?.aspect)))`;

const ASPECT_SETTLE_INVITED_STEPS = [
  {
    name: "found-from-the-invite",
    watchMs: 0,
    play: async ({ browser, owner, extraScreenshot }) => {
      await playFromTheHomeCard({ browser, owner });
      const cards = await readUntil(
        () => browser.read(ASPECT_CARDS),
        (shown) => shown.length === 4 && shown.every(({ open }) => open),
        PLAYABLE_WAIT_MS,
      );
      const line = browser.read(
        `JSON.stringify(document.querySelector(".aspect-picker__invited")?.textContent ?? null)`,
      );
      extraScreenshot("invited-aspect-step");
      browser.click("Join Luminary");
      const orders = await chooseFirstOrder(browser);
      const settles = await readUntil(
        () => browser.read(ASPECT_SETTLES),
        (signed) => signed.length > 0,
        PLAYABLE_WAIT_MS,
      );
      const aspects = await readUntil(
        () => browser.read(FOUNDED_ASPECTS),
        (founded) => founded.length > 0 && founded.every(Number.isFinite),
        PLAYABLE_WAIT_MS,
      );
      return { cards, line, orders, settles, aspects };
    },
    verify: ({ played }) =>
      JSON.stringify(played.cards.map(({ label, invite }) => [label, invite])) ===
        JSON.stringify([
          ["Join Luminary", "Invited"],
          ["Join Prowess", null],
          ["Join Havoc", null],
          ["Join Insight", null],
        ]) &&
      played.line === wordTemplateAt("aspectStep.invitedTo", ["Linden", "Luminary"]) &&
      played.settles.length === 1 &&
      JSON.stringify(played.settles[0]) === JSON.stringify(["1", "0", played.orders?.[0]?.order]) &&
      JSON.stringify(played.aspects) === JSON.stringify([2])
        ? completed(played)
        : failed(
            "The invited player must meet Luminary first, tagged and named, and found in the Order tapped inside it",
            played,
          ),
  },
];

const ASPECT_SETTLE_STEPS = [
  {
    name: "found-in-chosen-aspect",
    play: async ({ browser, owner, extraScreenshot, devTools }) => {
      await playFromTheHomeCard({ browser, owner });
      await readUntil(
        () => browser.read('document.querySelectorAll(".app-aspect-card:not(:disabled)").length') === 4,
        Boolean,
        PLAYABLE_WAIT_MS,
      );
      const choice = browser.read(`JSON.stringify({
        cards: [...document.querySelectorAll(".app-aspect-card")].map(card => card.getAttribute("aria-label")),
        sent: (window.__labChain?.sent ?? []).filter(({command}) => command.kind === "SettleSeason").length,
      })`);
      const choosing = extraScreenshot("aspect-choice");
      if (choice.sent !== 0 || choice.cards.length !== 4) return { choice, choosing };
      browser.click("Join Havoc");
      const orders = await chooseFirstOrder(browser);
      await waitFor(browser, (seen) => seen.playable && seen.scene === "map", PLAYABLE_WAIT_MS);
      const founded = browser.read(`JSON.stringify(
        (window.__labChain?.sent ?? []).filter(({command}) => command.kind === "SettleSeason")
      )`);
      await devTools.send("Runtime.evaluate", {
        expression: "new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))",
        awaitPromise: true,
        returnByValue: true,
      });
      extraScreenshot("starting-home");
      const deploy = await offeredDeploy(browser);
      extraScreenshot("deploy-offered");
      return { choice, choosing, orders, founded, deploy };
    },
    watchMs: 0,
    verify: ({ played, seen }) => {
      const [founded] = played.founded ?? [];
      const home = founded?.answered.find(({ model }) => model === "HomeAspect")?.value;
      const members = founded?.answered.find(({ model }) => model === "AspectMembers")?.value;
      return played.choice?.sent === 0 &&
        played.choice.cards?.length === 4 &&
        played.choice.cards.includes("Join Havoc") &&
        played.founded?.length === 1 &&
        founded.command.span.slice(1).map(Number).join(",") === `1,0,${played.orders?.[0]?.order}` &&
        Number(home?.home) === 7 &&
        Number(home?.aspect) === 3 &&
        Number(members?.aspect) === 3 &&
        Number(members?.members) === 1 &&
        holdsItsKnightsAtHome(played) &&
        offersItsKnightsOut(played.deploy) &&
        seen.playable &&
        isIn(seen, "Map", "map")
        ? completed(played)
        : failed("The Order chosen inside Havoc must be submitted and its Aspect become the home's membership", played);
    },
  },
];

async function offeredDeploy(browser) {
  await pressOnceDrawn(browser, "button", DEPLOY);
  const sheet = await readUntil(
    () => browser.read(SHEET_NAME),
    (name) => name === DEPLOY,
    SHEET_WAIT_MS,
  );
  const button =
    sheet === DEPLOY && (await readUntil(() => browser.read(sheetButton(`^${DEPLOY}$`)), Boolean, SHEET_WAIT_MS));
  const notice = browser.read(
    `JSON.stringify(document.querySelector("[data-kit-sheet] .ui-notice")?.textContent ?? null)`,
  );
  return { sheet, offered: Boolean(button), notice };
}

function offersItsKnightsOut(deploy) {
  return (
    deploy?.sheet === DEPLOY && deploy.offered && !String(deploy.notice ?? "").startsWith(wordAt("noTroopsAtHome"))
  );
}

function holdsItsKnightsAtHome(played) {
  const [founded] = played.founded ?? [];
  const rows = founded?.answered ?? [];
  return (
    !rows.some(({ model }) => ["ExplorerTroops", "ArmySlot", "ArmyDay"].includes(model)) &&
    release.definition.settlement.realms.resources.every(
      ({ resource_type, amount }) => balanceChange(founded, Number(resource_type)) === BigInt(amount),
    ) &&
    balanceChange(founded, ResourcesIds.Essence) === 0n
  );
}

const SETTLE_ACTION_STEPS = [
  clickToResultStep("settle", "SettleSeason", playFromTheHomeCard, enteredOnTheRealm, { watchMs: SETTLE_RESULT_MS }),
];

/**
 * The map on the realm, as the player sees it once the doorway goes (the map is drawn under the doorway first, where
 * the player cannot see it). The target is the screen's lower third, below the doorway's plate and steps, where the
 * doorway shows only its painting and the map replaces it: its grey past half the way from the painting's at the mark.
 * A box on the realm would not do, as the doorway's steps light up over it before the mark.
 */
function enteredOnTheRealm({ played }) {
  const third = Math.floor(VIEWPORT.height / 3);
  return (
    played.entry && {
      presented: "entered",
      target: { left: 0, top: VIEWPORT.height - third, width: VIEWPORT.width, height: third },
    }
  );
}

async function playFromTheHomeCard({ browser, owner }) {
  const entry = await findHomeCardEntry(browser, owner, SHEET_WAIT_MS * 6, { card: LAB_SETTLE.card, game: LAB_SETTLE });
  browser.run(["click", ENTRY_BUTTON]);
  return { entry: entry.entry };
}

const RESEARCH_ACTION_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  clickToResultStep(
    "research",
    "Research",
    researchWellLore,
    ({ played }) => played.watching && { watch: "researched" },
  ),
];

const SHOP_ACTION_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  clickToResultStep("refill", "UseItem", refillTheArmy, ({ played }) => played.watching && { watch: "refilled" }),
  clickToResultStep("get-pass", "BuySeal", getThePass, ({ played }) => played.watching && { watch: "pass-held" }),
];

const REFILL_HELD = `^${wordTemplateAt("shop.itemShort", [wordAt("shop.items.StaminaRefill.short"), wordTemplateAt("shop.heldCount", ["[0-9,]+"])])}`;

async function refillTheArmy({ browser, extraScreenshot }) {
  const panel = await openTheArmyPanel(browser);
  if (!panel.region) return { panel };
  const refill = await readUntil(() => browser.read(buttonLabelled(REFILL_HELD)), Boolean, SHEET_WAIT_MS);
  if (!refill) return { panel, refill };
  extraScreenshot("refill-offered");
  reportTheFirstFrame(browser, "refilled", staminaRefilled);
  browser.tap(refill.offset);
  return { bought: refill.name, watching: true, region: panel.region };
}

const staminaRefilled = `(() => {
  const answer = (window.__labChain?.sent ?? []).filter(({ command }) => command.kind === "UseItem").at(-1);
  const bought = answer?.answered.find(({ model }) => model === "ArmySlot")?.value.stamina.amount;
  const meter = document.querySelector('[data-kit-sheet] [data-stamina-line] [role="meter"]');
  if (bought === undefined || !meter?.hasAttribute("aria-valuenow")) return false;
  return Number(meter.getAttribute("aria-valuenow")) >= Math.min(Number(bought), Number(meter.getAttribute("aria-valuemax")));
})()`;

async function getThePass({ browser }) {
  while (browser.read(SHEET_NAME) !== null) {
    browser.press("Escape");
    await readUntil(
      () => browser.read(SHEET_NAME),
      (name) => name === null,
      SHEET_WAIT_MS,
    );
  }
  let shop = null;
  if (onADesktop()) {
    shop = await readUntil(() => browser.read(buttonLabelled("^Fragments [0-9,]+$")), Boolean, SHEET_WAIT_MS);
    if (!shop) return { shop };
    browser.tap(shop.offset);
  } else {
    browser.tapPlace("Shop");
    shop = { name: "Shop" };
  }
  const card = await readUntil(() => browser.read(SEAL_CARD), Boolean, SHEET_WAIT_MS);
  if (!card) return { shop: shop.name, card };
  browser.tap(card.offset);
  const pay = `^${wordTemplateAt("shop.payFragments", ["[0-9,]+ \\S+"])}$`;
  const pass = await readUntil(() => browser.read(sheetButton(pay, "[data-shop-confirm]")), Boolean, SHEET_WAIT_MS);
  if (!pass) return { shop: shop.name, card: card.name, pass };
  reportTheFirstFrame(browser, "pass-held", passHeld);
  browser.tap(pass.offset);
  return {
    shop: shop.name,
    watching: true,
    region: browser.read(sheetRegion('[data-shop-vault] [data-shop-offer="seal"]')),
  };
}

const SEAL_CARD = `JSON.stringify((() => {
  const card = document.querySelector('[data-shop-vault] [data-offer-buy="seal"]');
  if (!card) return null;
  card.scrollIntoView({ block: "nearest" });
  const rect = card.getBoundingClientRect();
  return {
    name: card.getAttribute("data-offer-buy"),
    offset: [Math.round(rect.left + rect.width / 2 - innerWidth / 2), Math.round(rect.top + rect.height / 2 - innerHeight / 2)],
  };
})())`;

const passHeld = `(() => {
  const answer = (window.__labChain?.sent ?? []).filter(({ command }) => command.kind === "BuySeal").at(-1);
  return answer?.answered.some(({ model }) => model === "Seal") === true &&
    document.querySelector('[data-shop-vault] [data-shop-offer="seal"]')?.hasAttribute("data-owned") === true;
})()`;

function deleteOathArmyStep() {
  const press = async (browser, verb, confirming = false) => {
    const within = confirming ? '[data-kit-sheet] [role="alertdialog"]' : "[data-kit-sheet]";
    const button = await readUntil(() => browser.read(sheetButton(`^${verb}$`, within)), Boolean, SHEET_WAIT_MS);
    if (!button) throw new Error(`Oath army has no ${verb} button`);
    browser.tap(button.offset);
  };
  return {
    name: "delete-oath-army",
    play: async ({ browser, extraScreenshot }) => {
      await openTheArmyPanel(browser);
      const before = browser.read(`JSON.stringify((() => {
        const answer = (window.__labChain?.sent ?? []).filter(({command}) => command.kind === "ChooseOath").at(-1);
        const progress = answer?.answered.find(({model}) => model === "ArmyProgress");
        return { progress, held: [...document.querySelectorAll('[data-oath-slots] [data-filled]')].map((oath) => oath.getAttribute('aria-label')).join(),
          commands: window.__labChain?.sent.length };
      })())`);
      const armyId = Number(before.progress?.value?.explorer_id);
      const progressKey = before.progress?.key
        .split(":")
        .map((felt) => BigInt(felt).toString())
        .join(":");
      const stamina = browser.read(`(() => {
        const meter = document.querySelector('[data-kit-sheet] [data-stamina-line] [role="meter"]');
        return meter?.hasAttribute('aria-valuenow') ? Number(meter.getAttribute('aria-valuenow')) : null;
      })()`);
      if (!armyId || !Number(before.progress?.value?.oaths) || !before.held || !Number.isFinite(stamina))
        return { before, stamina };
      await press(browser, "Delete");
      const confirmation = browser.read(`JSON.stringify((() => {
        const dialog = document.querySelector('[role="alertdialog"]');
        const nodes = dialog ? [dialog, ...dialog.querySelectorAll('button')] : [];
        return { text: dialog?.textContent, fits: nodes.length === 3 && nodes.every(node => {
          const box = node.getBoundingClientRect();
          return box.width > 0 && box.height > 0 && box.left >= 0 && box.right <= innerWidth &&
            box.top >= 0 && box.bottom <= innerHeight &&
            node.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
        }) };
      })())`);
      extraScreenshot("delete-oath-confirmation");
      if (!confirmation.fits || !confirmation.text?.includes(wordAt("armyManagement.loss")))
        return { before, confirmation };
      await press(browser, "Cancel", true);
      const retained = browser.read(`(() =>
        !document.querySelector('[role="alertdialog"]') &&
        [...document.querySelectorAll('[data-oath-slots] [data-filled]')].map((oath) => oath.getAttribute('aria-label')).join() === ${JSON.stringify(before.held)} &&
        !!document.querySelector('.mp-at[data-key="army:${armyId}"]') &&
        window.__labChain?.sent.length === ${before.commands})()`);
      if (!retained) return { before, confirmation, retained };
      await press(browser, "Delete");
      await press(browser, "Delete", true);
      const removed = await readUntil(
        () =>
          browser.read(`(() => {
        const answer = (window.__labChain?.sent ?? []).at(-1);
        const facts = answer?.answered ?? [];
        const progress = facts.find(({model, key}) => model === "ArmyProgress" &&
          key.split(":").map(felt => BigInt(felt).toString()).join(":") === ${JSON.stringify(progressKey)});
        const army = facts.find(({model}) => model === "ExplorerTroops");
        const slot = facts.find(({model}) => model === "ArmySlot")?.value;
        return answer?.command.kind === "ManageTroops" &&
          window.__labChain.sent.length === ${before.commands + 1} && progress?.value === null && army?.value === null &&
          Number(slot?.explorer_id) === 0 && Number(slot?.stamina.amount) === ${stamina} &&
          !document.querySelector('.mp-at[data-key="army:${armyId}"]') &&
          !document.querySelector('[data-oath-slots]') && !window.__eternumMapSelection?.army;
      })()`),
        Boolean,
        ORDER_OUTCOME_WAIT_MS,
      );
      const answer = browser.read("JSON.stringify(window.__labChain?.sent.at(-1))");
      return { before, confirmation, stamina, retained, removed, answer };
    },
    verify: ({ played }) =>
      played.confirmation?.fits && played.retained && played.removed
        ? completed(played)
        : failed("Oath army deletion or cancellation did not settle", played),
  };
}

function oathDiscardSteps() {
  return [
    ...oathPickSteps(true).slice(0, 2),
    {
      name: "decline-oath",
      play: async ({ browser }) => {
        const before = browser.read("window.__labChain.sent.length");
        const held = browser.read("Number(document.querySelector('[data-oath-pick]')?.dataset.oathHeld)");
        const discard = browser.read(elementAt("[data-oath-discard]"));
        browser.tap(discard.offset);
        const declined = await readUntil(
          () =>
            browser.read(`(() => {
          const answer = window.__labChain.sent.at(-1);
          const progress = answer?.answered.find(({model}) => model === "ArmyProgress")?.value;
          return window.__labChain.sent.length === ${before + 1} && answer.command.kind === "ChooseOath" &&
            Number(progress?.oaths) === ${held} && Number(progress?.oath_pick) === 0 && !document.querySelector('[data-oath-pick]');
        })()`),
          Boolean,
          ORDER_OUTCOME_WAIT_MS,
        );
        const answer = browser.read("JSON.stringify(window.__labChain.sent.at(-1))");
        const slot = answer.answered.find(({ model }) => model === "ArmySlot")?.value;
        return { declined, answer, slot };
      },
      verify: ({ played }) =>
        played.declined && played.slot === undefined
          ? completed(played)
          : failed("Discard must retain the held Oath, clear the offer and grant no stamina", played),
    },
  ];
}

function rerollOathStep() {
  return clickToResultStep(
    "reroll-oath",
    "RerollOath",
    async ({ browser }) => {
      const before = browser.read("Number(document.querySelector('[data-oath-pick]')?.dataset.oathPick)");
      const redraw = browser.read(elementAt('[data-reroll-oath="0"]'));
      if (!redraw) return { before, missing: true };
      browser.tap(redraw.offset);
      const confirm = await readUntil(() => browser.read(elementAt(OATH_CONFIRM_VERB)), Boolean, SHEET_WAIT_MS);
      if (!confirm) return { before, unasked: true };
      reportTheFirstFrame(
        browser,
        "oath-rerolled",
        `(() => {
        const result = (window.__labChain?.sent ?? []).filter(({command}) => command.kind === "RerollOath").at(-1);
        const row = result?.answered.find(({model}) => model === "ArmyProgress")?.value;
        const shown = Number(document.querySelector('[data-oath-pick]')?.dataset.oathPick);
        return row && Number(row.oath_pick) === shown && shown !== ${before} && !document.querySelector('[data-reroll-oath="0"]');
      })()`,
      );
      browser.tap(confirm.offset);
      return { before, watching: true };
    },
    ({ played, actionLatency }) => {
      const answer = (actionLatency.chainAnswers ?? []).filter(({ kind }) => kind === "RerollOath").at(-1);
      if (!answer) return undefined;
      const pick = Number(answer.answered.find(({ model }) => model === "ArmyProgress")?.value?.oath_pick);
      const others = oathRules.REROLLED - 16;
      const redrawn =
        (pick & (oathRules.REROLLED << 1)) !== 0 &&
        (pick & 15) !== (played.before & 15) &&
        (pick & others) === (played.before & others);
      if (!redrawn) return failed("The redraw did not replace exactly the first card", { pick, before: played.before });
      return played.watching && { watch: "oath-rerolled" };
    },
  );
}

function oathPickSteps(full, layer = "Map") {
  return [
    { name: "enter-on-map", watchMs: 3000, verify: inScene("map", layer) },
    {
      name: "open-oath-pick",
      play: async ({ browser }) => {
        const pick = await openTheWaitingOath(browser);
        const before = browser.read("window.__labChain.sent.length");
        browser.press("Escape");
        const outside = browser.read('document.elementFromPoint(5, 5)?.classList.contains("ui-modal")');
        if (!outside) throw new Error("The outside press must land on the Oath backdrop");
        browser.tap([5 - VIEWPORT.width / 2, 5 - VIEWPORT.height / 2]);
        browser.run(["back"]);
        const locked = browser.read(`Boolean(document.querySelector('[data-oath-pick]')) &&
          !document.querySelector('.ui-modal button[aria-label="Close"]') && window.__labChain.sent.length === ${before}`);
        return {
          pick,
          locked,
          cards: browser.read("document.querySelectorAll('[data-oath-id]').length"),
          visible: browser.read(`(() => {
            const nodes = [...document.querySelectorAll('[data-oath-id], [data-oath-pick] [data-oath-discard]')];
            return nodes.length === 4 && nodes.every(node => {
              const box = node.getBoundingClientRect();
              return box.width > 0 && box.height > 0 && box.top >= 0 && box.bottom <= innerHeight &&
                [box.top + 2, box.top + box.height / 2, box.bottom - 2].every(y =>
                  node.contains(document.elementFromPoint(box.left + box.width / 2, y)));
            });
          })()`),
        };
      },
      verify: ({ played }) =>
        played.pick && played.locked && played.cards === 3 && played.visible
          ? completed(played)
          : failed("Three Oath cards did not appear", played),
    },
    ...(layer === "Deep" ? [] : [rerollOathStep()]),
    clickToResultStep(
      "choose-oath",
      "ChooseOath",
      async ({ browser }) => {
        const chosen = browser.read("Number(document.querySelector('[data-oath-id]')?.dataset.oathId)");
        const held = browser.read("Number(document.querySelector('[data-oath-pick]')?.dataset.oathHeld)");
        const card = browser.read(elementAt("[data-oath-id]"));
        if (!card) return { chosen, missing: true };
        const watchChoice = (expected) =>
          reportTheFirstFrame(
            browser,
            "oath-chosen",
            `(() => {
        const result = (window.__labChain?.sent ?? []).filter(({command}) => command.kind === "ChooseOath").at(-1);
        const row = result?.answered.find(({model}) => model === "ArmyProgress")?.value;
        return row && Number(row.oaths) === ${expected} && Number(row.oath_pick) === 0 && !document.querySelector('[data-oath-pick]');
      })()`,
          );
        browser.tap(card.offset);
        const swear = browser.read(elementAt(`[data-oath-swear="${chosen}"]`));
        if (!swear) return { chosen, missing: true };
        if (!full) {
          const expected = held | (1 << (chosen - 1));
          watchChoice(expected);
          browser.tap(swear.offset);
          return { chosen, expected, watching: true };
        }
        browser.tap(swear.offset);
        const replace = await readUntil(() => browser.read(elementAt("[data-replace-oath]")), Boolean, SHEET_WAIT_MS);
        if (!replace) return { chosen, missing: true };
        const replaced = browser.read("Number(document.querySelector('[data-replace-oath]')?.dataset.replaceOath)");
        const expected = (held & ~(1 << (replaced - 1))) | (1 << (chosen - 1));
        browser.tap(replace.offset);
        const confirm = await readUntil(() => browser.read(elementAt(OATH_CONFIRM_VERB)), Boolean, SHEET_WAIT_MS);
        if (!confirm) return { chosen, unasked: true };
        watchChoice(expected);
        browser.tap(confirm.offset);
        return { chosen, expected, watching: true };
      },
      ({ played, actionLatency }) => {
        const answer = (actionLatency.chainAnswers ?? []).filter(({ kind }) => kind === "ChooseOath").at(-1);
        if (!answer) return undefined;
        const row = answer.answered.find(({ model }) => model === "ArmyProgress")?.value;
        if (Number(row?.oaths) !== played.expected || Number(row?.oath_pick) !== 0)
          return failed("The choice did not write exactly the selected Oath", { row });
        return played.watching && { watch: "oath-chosen" };
      },
    ),
    deleteOathArmyStep(),
  ];
}

const OATH_SLOTS_STEPS = [
  { name: "enter-on-map", watchMs: 3000, verify: inScene("map") },
  clickToResultStep(
    "research-oath-slot",
    "Research",
    async ({ browser }) => {
      await openPlace(browser, HUD_WORDS.research);
      await readUntil(() => browser.read(elementAt('[data-node="row-6"]')), Boolean, SHEET_WAIT_MS);
      browser.read(
        `(() => { document.querySelector('[data-node="row-6"]')?.scrollIntoView({ block: "nearest" }); return true; })()`,
      );
      const node = browser.read(elementAt('[data-node="row-6"]'));
      if (!node || node.state !== "ready") return { node };
      browser.tap(node.offset);
      const action = await readUntil(
        () => browser.read(buttonNamed("Upgrade Barracks Oath slots")),
        Boolean,
        SHEET_WAIT_MS,
      );
      if (!action) return { action };
      reportTheFirstFrame(
        browser,
        "oath-researched",
        `(() => {
      const sent = (window.__labChain?.sent ?? []).filter(({ command }) => command.kind === "Research").at(-1);
      return sent?.answered.some(({ model, value }) => model === "RealmKnowledge" && ((BigInt(value.learned) >> 30n) & 3n) === 1n) &&
        document.querySelector('[data-node="row-6"] :is([data-research-effect], [data-research-effect-short])')?.textContent.startsWith("3 ");
    })()`,
      );
      browser.tap(action.offset);
      return { watching: true, region: node.region };
    },
    ({ played, actionLatency }) => {
      const answer = (actionLatency.chainAnswers ?? []).filter(({ kind }) => kind === "Research").at(-1);
      if (!answer) return undefined;
      const paid = {
        essence: balanceChange(answer, ResourcesIds.Essence),
        labor: balanceChange(answer, ResourcesIds.Labor),
      };
      if (
        paid.essence !== -BigInt(KNIGHT_OATH_TIER_ONE_PRICE.essence) ||
        paid.labor !== -BigInt(KNIGHT_OATH_TIER_ONE_PRICE.labor)
      )
        return failed("Oath research charged the wrong price", {
          paid: { essence: String(paid.essence), labor: String(paid.labor) },
        });
      return played.watching && { watch: "oath-researched" };
    },
  ),
  {
    name: "read-oath-refusal",
    play: async ({ browser }) => {
      await readUntil(() => browser.read(elementAt("[data-research-footer]")), Boolean, SHEET_WAIT_MS);
      return browser.read(`(() => {
        const footer = document.querySelector("[data-research-footer]");
        if (!footer) return { footer: false };
        const box = (element) => {
          const { left, top, right, bottom, width, height } = element.getBoundingClientRect();
          return { left, top, right, bottom, width, height };
        };
        const parts = [...footer.querySelectorAll("button, .ui-price > span")].map((element) => ({
          text: element.textContent.trim(),
          button: element.tagName === "BUTTON",
          disabled: element.disabled === true,
          clipped: element.scrollWidth > element.clientWidth + 1,
          ...box(element),
        }));
        const overlaps = [];
        parts.forEach((a, i) => parts.slice(i + 1).forEach((b) => {
          if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) overlaps.push([a.text, b.text]);
        }));
        return {
          footer: true,
          viewport: { width: innerWidth, height: innerHeight },
          prices: parts.filter((part) => !part.button).map((part) => part.text),
          actions: parts.filter((part) => part.button).map((part) => part.text),
          blocked: parts.filter((part) => part.button && part.disabled).map((part) => part.text),
          overlaps,
          clipped: parts.filter((part) => part.clipped).map((part) => part.text),
          outside: parts.filter((part) => part.left < 0 || part.right > innerWidth || part.top < 0 || part.bottom > innerHeight).map((part) => part.text),
          smallTargets: parts.filter((part) => part.button && (part.height < 32 || part.width < 32)).map((part) => part.text),
        };
      })()`);
    },
    verify: ({ played }) =>
      played.footer &&
      played.prices.length === 2 &&
      played.actions.length === 1 &&
      played.blocked.length === 1 &&
      played.blocked[0] === played.actions[0] &&
      played.overlaps.length === 0 &&
      played.clipped.length === 0 &&
      played.outside.length === 0 &&
      played.smallTargets.length === 0
        ? completed(played)
        : failed(
            "The refused next Oath purchase's footer collides, is clipped, leaves the screen or has a small target",
            played,
          ),
  },
  {
    name: "back-to-map",
    play: async ({ browser }) => {
      browser.run(["press", "Escape"]);
      browser.run(["press", "Escape"]);
      return {};
    },
    verify: inScene("map"),
  },
  clickToResultStep(
    "deploy-with-oath-slots",
    "CreateExplorer",
    (context) => deployFromTheDock(context, 100),
    (context) => {
      const answer = (context.actionLatency.chainAnswers ?? []).filter(({ kind }) => kind === "CreateExplorer").at(-1);
      if (!answer) return undefined;
      const progress = answer.answered.find(({ model }) => model === "ArmyProgress")?.value;
      if (Number(progress?.oath_slots) !== 3)
        return failed("The new army did not inherit three Oath slots", { progress });
      return armyDeployed(context);
    },
  ),
  {
    name: "read-army-oath-slots",
    play: async ({ browser }) => {
      const name = browser.read(dockArmyName(2));
      const army = name && browser.read(buttonLabelled(`^${exactly(name)}$`));
      if (!army) return { army };
      browser.tap(army.offset);
      const details = await readUntil(
        () => browser.read(buttonLabelled(`^${exactly(name)}: details$`)),
        Boolean,
        SHEET_WAIT_MS,
      );
      if (details) browser.tap(details.offset);
      await readUntil(() => browser.read(elementAt('[data-oath-slots="3"]')), Boolean, SHEET_WAIT_MS);
      return browser.read(`(() => {
        const slots = document.querySelector('[data-oath-slots="3"]');
        const rect = slots?.getBoundingClientRect();
        return { name: slots?.getAttribute('aria-label'), open: slots?.querySelectorAll('[data-open]').length,
          locked: slots?.querySelectorAll('[data-locked]').length,
          visible: Boolean(rect && rect.width && rect.height && rect.top >= 0 && rect.bottom <= innerHeight) };
      })()`);
    },
    verify: ({ played }) =>
      played.visible && played.open === 3 && played.locked === 2 && played.name === "3 Oath slots"
        ? completed(played)
        : failed("The army's three open and two locked Oath sockets were not visible", played),
  },
];

const WELL_LORE_NODE = '[data-node="well"]';

async function researchWellLore({ browser }) {
  await openPlace(browser, HUD_WORDS.research);
  const node = await readUntil(() => browser.read(elementAt(WELL_LORE_NODE)), Boolean, SHEET_WAIT_MS);
  if (!node || node.state !== "ready") return { node };
  browser.tap(node.offset);
  const research = await readUntil(() => browser.read(buttonNamed("Upgrade Well lore")), Boolean, SHEET_WAIT_MS);
  if (!research) return { node, research };
  reportTheFirstFrame(browser, "researched", wellLoreResearched);
  browser.tap(research.offset);
  return { node: node.state, watching: true, region: node.region };
}

const wellLoreResearched = `(() => {
  const answer = (window.__labChain?.sent ?? []).filter(({ command }) => command.kind === "Research").at(-1);
  const learned = answer?.answered.find(({ model }) => model === "RealmKnowledge")?.value.learned;
  return learned !== undefined &&
    document.querySelector(${JSON.stringify(WELL_LORE_NODE)})?.dataset.state === "done";
})()`;

/** An element's box, where it is from the screen's centre, and its state; null while it is not drawn. */
const elementAt = (selector) => `JSON.stringify((() => {
  const element = document.querySelector(${JSON.stringify(selector)});
  if (!element) return null;
  const rect = element.getBoundingClientRect();
  return {
    state: element.dataset.state ?? null,
    region: { left: Math.round(rect.left), top: Math.round(rect.top), width: Math.round(rect.width), height: Math.round(rect.height) },
    offset: [Math.round(rect.left + rect.width / 2 - innerWidth / 2), Math.round(rect.top + rect.height / 2 - innerHeight / 2)],
  };
})())`;

/** A button by its whole text, where it is from the screen's centre; null while none is drawn. */
const buttonNamed = (name) => `JSON.stringify((() => {
  const button = [...document.querySelectorAll("button")].find(
    (candidate) => candidate.textContent.trim() === ${JSON.stringify(name)} || candidate.getAttribute("aria-label")?.trim() === ${JSON.stringify(name)},
  );
  if (!button) return null;
  const rect = button.getBoundingClientRect();
  return { offset: [Math.round(rect.left + rect.width / 2 - innerWidth / 2), Math.round(rect.top + rect.height / 2 - innerHeight / 2)] };
})())`;

async function openDailyQuestIfChip(browser) {
  const ready = await readUntil(
    () =>
      browser.read(
        `JSON.stringify({ panel: Boolean(document.querySelector('[data-daily-quest]')), chip: Boolean(document.querySelector('[data-daily-quest-chip]')) })`,
      ),
    (value) => value.panel || value.chip,
    PLAYABLE_WAIT_MS,
  );
  if (ready && !ready.panel && ready.chip) browser.run(["click", "[data-daily-quest-chip]"]);
}

const DAILY_QUEST_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  {
    name: "collect-daily-quest",
    play: async ({ browser, extraScreenshot }) => {
      await openDailyQuestIfChip(browser);
      const ready = await readUntil(
        () =>
          browser.read(`JSON.stringify((() => {
        const panel = document.querySelector('[data-daily-quest]');
        return { text: panel?.textContent, collect: [...(panel?.querySelectorAll('button') ?? [])].some(b => b.textContent === ${JSON.stringify(wordAt("dayBanner.claim"))} && !b.disabled) };
      })())`),
        (value) => value.collect,
        PLAYABLE_WAIT_MS,
      );
      const before = extraScreenshot("quest-ready");
      if (!ready?.collect) return { ready, before };
      browser.click(wordAt("dayBanner.claim"));
      const collected = await readUntil(
        () => browser.read(`Boolean(document.querySelector('[data-daily-quest] [data-quest-check]'))`),
        Boolean,
        PLAYABLE_WAIT_MS,
      );
      const grants = browser.read(
        `JSON.stringify((window.__labChain?.sent ?? []).filter(({command}) => command.kind === 'ClaimDailyQuest'))`,
      );
      return { ready, before, collected, grants };
    },
    watchMs: 0,
    verify: ({ played }) => {
      const [sent] = played.grants ?? [];
      const receipt = sent?.answered.find(({ model }) => model === "LaborGrant")?.value;
      const balances = sent?.answered.filter(({ model }) => model === "ResourceBalance") ?? [];
      return played.ready?.collect &&
        played.collected &&
        played.grants?.length === 1 &&
        Number(sent.command.fields.home) === 7 &&
        Number(sent.command.fields.day) === 0 &&
        Number(receipt?.home) === 7 &&
        Number(receipt?.day) === 0 &&
        receipt?.amount === QUEST_LABOR_GRANT &&
        receipt?.essence === QUEST_ESSENCE_GRANT &&
        balances.length === 2 &&
        balanceChange(sent, ResourcesIds.Labor) === BigInt(receipt.amount) &&
        balanceChange(sent, ResourcesIds.Essence) === BigInt(receipt.essence)
        ? completed(played)
        : failed("Claim must send the exact home/day and display its confirmed reward receipt", played);
    },
  },
];

const ASH_FALL = sharedWords.baneNames[baneRules.ASH_FALL];

const BANE_COLLECTIONS = {
  world: {
    button: wordAt("dayBanner.claim"),
    receipts: ["LaborGrant"],
    count: "2,500 of 2,500",
    head: ASH_FALL,
  },
  again: {
    button: wordAt("dayBanner.claimTwice"),
    receipts: ["BaneGrant"],
    count: "2,500 of 2,500",
    head: ASH_FALL,
  },
  late: {
    button: wordAt("dayBanner.claim"),
    receipts: ["LaborGrant", "BaneGrant"],
    count: "2,500 of 2,500",
    head: ASH_FALL,
  },
  team: {
    button: wordAt("dayBanner.claim"),
    receipts: ["LaborGrant"],
    count: "3 of 3",
    head: "Prowess",
  },
};

const baneCollectionSteps = (expected) => [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  {
    name: "collect-bane-quest",
    play: async ({ browser, extraScreenshot }) => {
      await openDailyQuestIfChip(browser);
      const ready = await readUntil(
        () =>
          browser.read(`JSON.stringify((() => {
          const panel = document.querySelector('[data-daily-quest]');
          const button = [...(panel?.querySelectorAll('button') ?? [])].find(b => b.textContent === ${JSON.stringify(expected.button)});
          const meter = panel?.querySelector('[role="meter"]')?.getAttribute("aria-label");
          return { text: [panel?.textContent, meter].join(" · "), collect: Boolean(button && !button.disabled) };
        })())`),
        (value) => value.collect,
        PLAYABLE_WAIT_MS,
      );
      const before = extraScreenshot("bane-ready");
      if (!ready?.collect) return { ready, before };
      browser.click(expected.button);
      const collected = await readUntil(
        () => browser.read(`Boolean(document.querySelector('[data-daily-quest] [data-quest-check]'))`),
        Boolean,
        PLAYABLE_WAIT_MS,
      );
      const grants = browser.read(
        `JSON.stringify((window.__labChain?.sent ?? []).filter(({command}) => command.kind === 'ClaimDailyQuest'))`,
      );
      return { ready, before, collected, grants };
    },
    watchMs: 0,
    verify: ({ played }) => {
      const [sent] = played.grants ?? [];
      const receipts = sent?.answered.filter(({ model }) => model === "LaborGrant" || model === "BaneGrant") ?? [];
      const balances = sent?.answered.filter(({ model }) => model === "ResourceBalance") ?? [];
      const exact =
        played.ready?.collect &&
        played.collected &&
        played.grants?.length === 1 &&
        [expected.count, expected.head].every((text) => played.ready.text?.includes(text)) &&
        Number(sent.command.fields.home) === 7 &&
        Number(sent.command.fields.day) === 1 &&
        receipts.length === expected.receipts.length &&
        expected.receipts.every((model) => receipts.filter((receipt) => receipt.model === model).length === 1) &&
        receipts.every(
          ({ value }) =>
            Number(value.home) === 7 &&
            Number(value.day) === 1 &&
            value.amount === QUEST_LABOR_GRANT &&
            value.essence === QUEST_ESSENCE_GRANT,
        ) &&
        balances.length === 2 &&
        balanceChange(sent, ResourcesIds.Labor) ===
          receipts.reduce((sum, { value }) => sum + BigInt(value.amount), 0n) &&
        balanceChange(sent, ResourcesIds.Essence) ===
          receipts.reduce((sum, { value }) => sum + BigInt(value.essence), 0n);
      return exact
        ? completed(played)
        : failed("Bane collection must name the bane and its count and credit each exact receipt once", played);
    },
  },
];

function staminaEffectSteps(wind) {
  return [
    { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
    {
      name: "effect-refill",
      play: async ({ browser }) => {
        const panel = await openTheArmyPanel(browser);
        const reading = await readUntil(
          () => readArmyStamina(browser),
          (state) => state.visible,
          SHEET_WAIT_MS,
        );
        return { panel, reading };
      },
      watchMs: 0,
      verify: ({ played }) => {
        const { reading } = played;
        const minimum = wind ? 60 : 50;
        return reading.visible &&
          reading.current >= minimum &&
          reading.current < minimum + 10 &&
          reading.maximum === T2_KNIGHT_STAMINA_MAX &&
          reading.refills
          ? completed(played)
          : failed("Army bar and refill time must reflect the recorded stamina effects", played);
      },
    },
  ];
}

function readArmyStamina(browser) {
  return browser.read(`(() => {
    const sheet = document.querySelector(${JSON.stringify(ARMY_SHEET)});
    const line = sheet?.querySelector('[data-stamina-line]');
    const meter = line?.querySelector('[role="meter"][aria-label="stamina"]');
    const rect = line?.getBoundingClientRect();
    return { current: Number(meter?.getAttribute('aria-valuenow')), maximum: Number(meter?.getAttribute('aria-valuemax')),
      refills: Boolean(sheet?.querySelector('.army-detail__full')),
      visible: Boolean(rect && rect.width && rect.height && rect.top >= 0 && rect.bottom <= innerHeight) };
  })()`);
}

async function openTheArmyPanel(browser) {
  const open = browser.read(ARMY_SHEET_NAME);
  if (open) {
    return { army: open, sheet: open, region: browser.read(sheetRegion(ARMY_SHEET)) };
  }
  const army = await focusTheArmyFromItsDock(browser);
  if (!army) return { army };
  if (browser.read(SHEET_NAME) !== army) {
    const details = browser.read(buttonLabelled(`^${exactly(army)}(: details)?$`));
    if (details) browser.tap(details.offset);
  }
  const sheet = await readUntil(
    () => browser.read(SHEET_NAME),
    (name) => name === army,
    SHEET_WAIT_MS,
  );
  return {
    army,
    sheet,
    region: sheet === army ? browser.read(sheetRegion(`[data-kit-sheet][aria-label="${army}"]`)) : null,
  };
}

/**
 * A building demolished (the lab's upkeep game): the realm, a first-ring building tapped for its card, Delete, then
 * Confirm delete; the result is the building the chain removed leaving its plot.
 */
const DEMOLISH_ACTION_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "open-realm", play: goTo("Realm", "hex"), watchMs: 3_000, verify: inScene("hex") },
  clickToResultStep("demolish", "DestroyBuilding", demolishABuilding, buildingDemolished),
];

async function demolishABuilding({ browser }) {
  browser.press("Escape");
  const tapped = [];
  for (const offset of FIRST_RING_CANDIDATES) {
    browser.tap(offset);
    const remove = await readUntil(() => browser.read(sheetButton("^Delete$")), Boolean, SHEET_WAIT_MS);
    tapped.push({ offset, sheet: browser.read(SHEET_NAME) });
    if (remove) {
      browser.tap(remove.offset);
      const confirm = await readUntil(() => browser.read(sheetButton("^Confirm delete$")), Boolean, SHEET_WAIT_MS);
      if (!confirm) return { tapped, confirm };
      browser.tap(confirm.offset);
      return { tapped, plot: offset, region: tileRegion(offset) };
    }
    if (browser.read(SHEET_NAME) !== null) browser.press("Escape");
  }
  return { tapped };
}

// The first ring round the castle, from its top-left clockwise, where a Settlement's buildings stand: as a desktop
// draws it, then as a phone's narrower view does.
const FIRST_RING = [
  [-80, -120],
  [75, -120],
  [160, -5],
  [90, 110],
  [-90, 110],
  [-170, -20],
];
const FIRST_RING_CANDIDATES = [
  ...FIRST_RING,
  ...FIRST_RING.map(([dx, dy]) => [Math.round(dx * 0.6), Math.round(dy * 0.6)]),
];

/**
 * The building the lab's chain removed for the step's DestroyBuilding, leaving its plot. Its screen proof is open: the
 * plot changes again after it (the Build sheet's highlight, then its chosen building's ghost), and the proof reads the
 * plot's last look, so a capture run fails it.
 */
function buildingDemolished({ actionLatency }) {
  const removed = (actionLatency.chainAnswers ?? [])
    .filter(({ kind }) => kind === "DestroyBuilding")
    .at(-1)
    ?.answered.find(({ model, value }) => model === "Building" && value === null);
  const [, , col, row] = removed?.key.split(":") ?? [];
  return col && { presented: `building-gone:${col},${row}` };
}

const screenPoint = ([dx, dy]) => ({ x: VIEWPORT.width / 2 + dx, y: VIEWPORT.height / 2 + dy });

/** A button on the page whose label (or text) matches `pattern`: its name and where it is from the screen's centre. */
const buttonLabelled = (pattern) => `JSON.stringify((() => {
  const button = [...document.querySelectorAll("button")]
    .find((candidate) => new RegExp(${JSON.stringify(pattern)}).test(candidate.getAttribute("aria-label") ?? candidate.textContent.trim()));
  if (!button) return null;
  const rect = button.getBoundingClientRect();
  return {
    name: button.getAttribute("aria-label") ?? button.textContent.trim(),
    offset: [Math.round(rect.left + rect.width / 2 - innerWidth / 2), Math.round(rect.top + rect.height / 2 - innerHeight / 2)],
    region: { left: Math.round(rect.left), top: Math.round(rect.top), width: Math.round(rect.width), height: Math.round(rect.height) },
  };
})())`;

/** A button in the sheet `selector` names, whose text matches `pattern`: its name and where it is. */
const buttonIn = (selector, pattern) => `JSON.stringify((() => {
  const nameOf = (candidate) => candidate.getAttribute("aria-label") || candidate.textContent.trim();
  const button = [...(document.querySelector(${JSON.stringify(selector)})?.querySelectorAll("button") ?? [])]
    .find((candidate) => new RegExp(${JSON.stringify(pattern)}).test(nameOf(candidate)));
  if (!button) return null;
  const rect = button.getBoundingClientRect();
  return { name: nameOf(button), offset: [Math.round(rect.left + rect.width / 2 - innerWidth / 2), Math.round(rect.top + rect.height / 2 - innerHeight / 2)] };
})())`;

/** The army the lab's chain removed in the merge, leaving the map from its tile. */
const mergedAway = ({ played, actionLatency }) => {
  const removed = (actionLatency.chainAnswers ?? [])
    .filter(({ kind }) => kind === "ManageTroops")
    .at(-1)
    ?.answered.find(({ model, value }) => model === "ExplorerTroops" && value === null);
  const army = removed?.key.split(":").at(-1);
  const tile = army && played.tiles?.[army];
  return tile && { presented: `army-gone:${army}`, region: tileRegion(tile) };
};

const sheetRegion = (selector) => `JSON.stringify((() => {
  const rect = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
  return { left: Math.round(rect.left), top: Math.round(rect.top), width: Math.round(rect.width), height: Math.round(rect.height) };
})())`;

const CASTLE_SHEET_TEXT = `document.querySelector('[data-kit-sheet][aria-label="Castle"]')?.textContent ?? ""`;
const SHEET_NAME = `JSON.stringify(document.querySelector("[data-kit-sheet]")?.getAttribute("aria-label") ?? null)`;
const ARMY_SHEET = "[data-kit-sheet]:has([data-army-step])";
const ARMY_SHEET_NAME = `JSON.stringify(document.querySelector(${JSON.stringify(ARMY_SHEET)})?.getAttribute("aria-label") ?? null)`;
const PICKED_ARMY_NAME = `JSON.stringify(document.querySelector("[data-picked-army]")?.dataset.pickedArmy ?? document.querySelector('nav[aria-label="Armies"] button[aria-pressed="true"]')?.getAttribute("aria-label") ?? null)`;
const exactly = (name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const dockArmyName = (number) =>
  `JSON.stringify([...document.querySelectorAll('nav[aria-label="Armies"] button[aria-pressed]')].filter((button) => button.getAttribute("aria-label") !== ${JSON.stringify(DEPLOY)})[${number - 1}]?.getAttribute("aria-label") ?? null)`;
const SHEET_WAIT_MS = 3_000;
const SHEET_BUTTONS = `JSON.stringify([...document.querySelectorAll("[data-kit-sheet] button")].map((button) => button.textContent.trim()))`;

/**
 * Taps the keep at the realm's centre for its Castle sheet, which names the level now and the next, then presses
 * Upgrade, watching for the sheet to name exactly the next level as its own and the one after as its next.
 */
async function raiseTheCastle({ browser }) {
  browser.tap([0, 0]);
  const sheet = await readUntil(
    () => browser.read(SHEET_NAME),
    (name) => name === "Castle",
    SHEET_WAIT_MS,
  );
  if (sheet !== "Castle") return { sheet };
  const shown = browser.read(`JSON.stringify(${CASTLE_SHEET_TEXT})`);
  const level = REALM_LEVELS.findIndex((word) => shown.includes(word));
  const raisedTo = REALM_LEVELS[level + 1];
  if (level === -1 || !raisedTo) return { sheet, level: REALM_LEVELS[level] ?? null };
  const after = REALM_LEVELS[level + 2];
  const nowRaised = [
    `!text.includes(${JSON.stringify(REALM_LEVELS[level])})`,
    `text.includes(${JSON.stringify(raisedTo)})`,
    ...(after ? [`text.includes(${JSON.stringify(after)})`] : []),
  ].join(" && ");
  reportTheFirstFrame(browser, "level-up", `((text) => text !== "" && ${nowRaised})(${CASTLE_SHEET_TEXT})`);
  const region = browser.read(SHEET_REGION);
  browser.click("Upgrade");
  return { sheet, level: REALM_LEVELS[level], raisedTo, region };
}

const SHEET_REGION = sheetRegion('[data-kit-sheet][aria-label="Castle"]');

/**
 * Taps down towards the castle from above, a plot at a time, until one opens the Build sheet (straight above the castle
 * the outermost open plot is the second ring's, nearer on a phone than on a desktop), then presses Build for the sheet's
 * requested building, or its first offer.
 */
async function buildOnAnOpenPlot({ browser }, building) {
  const { tapped, plot } = await openTheBuildSheet(browser);
  if (!plot) return { tapped };
  const offers = browser.read(SHEET_BUTTONS);
  const choice = browser.read(sheetButton(building ? `^${building}` : ".", "[data-build-grid]"));
  if (!choice) throw new Error(`No ${building ?? "building"} in the Build sheet`);
  browser.tap(choice.offset);
  browser.click("Build");
  return { tapped, offers, plot, region: tileRegion(plot) };
}

async function openTheBuildSheet(browser) {
  browser.press("Escape");
  const tapped = [];
  for (const offset of PLOT_CANDIDATES) {
    browser.tap(offset);
    const sheet = await readUntil(
      () => browser.read(SHEET_NAME),
      (name) => name !== null,
      SHEET_WAIT_MS,
    );
    tapped.push({ offset, sheet });
    if (sheet === "Build") return { tapped, plot: offset };
    if (sheet !== null) browser.press("Escape");
  }
  return { tapped };
}

const BUILT_CARD = `JSON.stringify((() => {
  const card = document.querySelector("[data-build-grid] [data-done]");
  if (!card) return null;
  card.scrollIntoView({ block: "nearest" });
  const rect = card.getBoundingClientRect();
  return [Math.round(rect.left + rect.width / 2 - innerWidth / 2), Math.round(rect.top + rect.height / 2 - innerHeight / 2)];
})())`;
const CHOICE_WAIT_MS = 1_000;
const BUILD_CHOSEN = `JSON.stringify(document.querySelector("[data-kit-sheet] [data-build-chosen]")?.textContent.trim() ?? null)`;

async function tapTheBuiltUnique({ browser, extraScreenshot }) {
  const { tapped, plot } = await openTheBuildSheet(browser);
  if (!plot) return { tapped };
  const card = browser.read(BUILT_CARD);
  extraScreenshot("build-sheet");
  if (!card) return { tapped, card };
  browser.tap(card);
  const chosen = await readUntil(
    () => browser.read(BUILD_CHOSEN),
    (name) => name !== null,
    CHOICE_WAIT_MS,
  );
  extraScreenshot("built-unique-tapped");
  return { tapped, card, chosen };
}

const UNIQUE_BUILT_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "open-realm", play: goTo("Realm", "hex"), watchMs: 3_000, verify: inScene("hex") },
  {
    name: "built-unique",
    watchMs: 0,
    play: tapTheBuiltUnique,
    verify: ({ played }) =>
      played.card && played.chosen === null
        ? completed(played)
        : failed("A built unique building's card must offer no pick", played),
  },
];

const PLOT_CANDIDATES = [...[-230, -210, -190, -170, -150, -130].map((dy) => [0, dy]), [-60, -90], [60, -90]];

/** Has the probe report the first frame `expression` holds in, under `name`. */
function reportTheFirstFrame(browser, name, expression) {
  browser.run(["eval", `window.__playtest.watch(${JSON.stringify(name)}, ${JSON.stringify(expression)})`]);
}

/**
 * Presses a place's control until its scene holds on a playable page. A first trip to the map may reload the page
 * (perf-1, conviction 2), and the reloaded page shows the map before its boot moves on to the realm; so arrival counts
 * only once the scene is still there SCENE_HOLD_MS later, and the control is pressed again otherwise, as a player would.
 */
function goTo(place, scene) {
  return async ({ browser }) => {
    const startedOn = browser.observe().timeOrigin;
    for (let presses = 1; presses <= PLACE_PRESSES; presses += 1) {
      await pressPlace(browser, place);
      if (await arrives(browser, place, scene)) {
        return { presses, reloaded: browser.observe().timeOrigin !== startedOn };
      }
      await waitFor(browser, (seen) => seen.playable, PLAYABLE_WAIT_MS);
    }
    return { presses: PLACE_PRESSES, reloaded: browser.observe().timeOrigin !== startedOn };
  };
}

async function arrives(browser, place, scene) {
  const shown = (seen) => seen.playable && isIn(seen, place, scene);
  if (!(await waitFor(browser, shown, SCENE_WAIT_MS))) return false;
  await watchFor(SCENE_HOLD_MS);
  return shown(browser.observe());
}

async function enterAsTheRuleOpens({ browser }) {
  const opensRealm = browser.read("window.__eternumEntryOpensRealm?.() ?? null");
  if (opensRealm !== true) return { opensRealm };
  const onTheRealm = await waitFor(browser, (seen) => seen.playable && isIn(seen, "Realm", "hex"), SCENE_WAIT_MS);
  return { opensRealm, enteredOn: onTheRealm ? "hex" : null, ...(await goTo("Map", "map")({ browser })) };
}

function enteredAsTheRuleOpens({ seen, played }) {
  if (played?.opensRealm === true && played.enteredOn !== "hex")
    return failed("the realm has no Barracks yet, so the entry must open on the realm, and it did not");
  return inScene("map")({ seen });
}

async function backToTheMap({ browser }) {
  const { timeOrigin: startedOn, scene: from } = browser.observe();
  if (from !== "hex") return { from };
  browser.run(["back"]);
  const arrived = await arrives(browser, "Map", "map");
  return {
    from,
    arrived,
    path: browser.read("JSON.stringify(location.pathname)"),
    reloaded: browser.observe().timeOrigin !== startedOn,
  };
}

function backOnTheMap({ seen, played }) {
  if (played.from !== "hex") return blocked("no realm was open to go back from", played);
  return played.reloaded ? failed("the system Back loaded the page afresh", played) : inScene("map")({ seen });
}

function inScene(scene, place = scene === "map" ? "Map" : "Realm") {
  return ({ seen }) =>
    isIn(seen, place, scene)
      ? completed({ scene })
      : failed(
          `expected the ${scene} scene drawn with ${place} lit, saw the route on ${seen.scene ?? "no scene"}, ` +
            `${seen.rendered ?? "no scene"} drawn ${describeLastDraw(seen.drawnMsAgo)}, ${seen.place ?? "nothing"} lit`,
        );
}

const SCENE_DRAWN_WITHIN_MS = 1_000;

const isDrawing = (seen) => seen.drawnMsAgo !== null && seen.drawnMsAgo <= SCENE_DRAWN_WITHIN_MS;

const describeLastDraw = (drawnMsAgo) => (drawnMsAgo === null ? "never" : `${drawnMsAgo} ms ago`);

/** The route, the scene drawn and the lit place agree: a route on the map over a realm still drawn is not the map. */
const isIn = (seen, place, scene) =>
  seen.scene === scene &&
  seen.rendered === scene &&
  isDrawing(seen) &&
  [place, ...(PLACE_WORDS[place] ?? []), ...(place === "Map" ? sharedWords.layerNames : [])].some((name) =>
    Boolean(name && seen.place?.startsWith(name)),
  );

async function pressPlace(browser, place) {
  const controls = PLACE_WORDS[place].flatMap((name) => ["tab", "button"].map((role) => ({ role, name })));
  const drawn = await readUntil(
    () => {
      if (place === "Map") openThePlaceMenu(browser);
      return controls.find(({ role, name }) => browser.read(controlDrawn(role, name)));
    },
    Boolean,
    PLAYABLE_WAIT_MS,
  );
  if (!drawn) throw new Error(`No ${PLACE_WORDS[place].join(" or ")} drawn to press`);
  await declineStandingPopup(browser);
  pressControl(browser, drawn);
}

async function pressOnceDrawn(browser, role, name, waitMs = PLAYABLE_WAIT_MS) {
  const drawn = await readUntil(() => browser.read(controlDrawn(role, name)), Boolean, waitMs);
  if (!drawn) throw new Error(`No ${name} drawn to press`);
  pressControl(browser, { role, name });
}

const pressControl = (browser, { role, name }) => (role === "tab" ? browser.clickTab(name) : browser.click(name));

const controlDrawn = (role, name) =>
  `JSON.stringify([...document.querySelectorAll(${JSON.stringify(CONTROL_ROLES[role])})].some((control) => !control.disabled && (control.getAttribute("aria-label") ?? control.textContent.trim()) === ${JSON.stringify(name)}))`;

const openThePlaceMenu = (browser) =>
  browser.read(
    `(() => { const pill = document.querySelector('[data-place-pill][aria-expanded="false"]'); pill?.click(); return Boolean(pill); })()`,
  );

/** Where the HUD's standing parts sit on the map at rest. */
async function readTheHudLayout({ browser }) {
  return { layout: browser.hudLayout() };
}

/** The HUD laid out on the map (judgeHudLayout): its parts drawn, whole on the page, apart, each control reachable. */
function hudLaidOut(onMap) {
  return ({ seen, played }) => {
    const scene = onMap({ seen });
    return scene.status === "completed" ? judgeHudLayout(played.layout) : scene;
  };
}

/** WASD round trip of 16 s; the view before and after are kept to prove the camera moved over the map. */
async function panTheMap({ browser, extraScreenshot }) {
  const before = extraScreenshot("before");
  browser.run(["eval", `void window.__playtest.pan(["KeyD","KeyS","KeyA","KeyD","KeyS","KeyD","KeyS","KeyD"], 2000)`]);
  return { before };
}

function panned(onMap) {
  return async ({ seen, played, screenshot }) => {
    const viewChange = await meanViewChange(played.before, screenshot);
    const scene = onMap({ seen });
    if (scene.status !== "completed") return { ...scene, viewChange };
    return viewChange >= PAN_VIEW_CHANGE_MIN
      ? completed({ viewChange })
      : failed(`the view barely changed (${viewChange} < ${PAN_VIEW_CHANGE_MIN}): the camera did not move`, {
          viewChange,
        });
  };
}

/** The same view with nothing pressed: how much the map's own animation changes it, the floor a pan must clear. */
async function keepTheViewBefore({ extraScreenshot }) {
  return { before: extraScreenshot("before") };
}

function idledOn(onMap) {
  return async ({ seen, played, screenshot }) => {
    const viewChange = await meanViewChange(played.before, screenshot);
    return { ...onMap({ seen }), viewChange };
  };
}

/** Mean absolute difference of two screenshots (or of one region of them), greyscale at 96×54, in 0–255 levels. */
async function meanViewChange(beforePath, afterPath, region = null) {
  const pixels = (path) =>
    (region ? sharp(path).extract(region) : sharp(path)).resize(96, 54, { fit: "fill" }).greyscale().raw().toBuffer();
  const [before, after] = await Promise.all([pixels(beforePath), pixels(afterPath)]);
  let total = 0;
  for (let index = 0; index < before.length; index += 1) total += Math.abs(before[index] - after[index]);
  return Math.round((total / before.length) * 10) / 10;
}

const ZOOM_WAIT_MS = 10_000;

async function zoomTheMap(browser, deltaY, notches) {
  browser.eval(`window.__playtest.wheel(${deltaY}, ${notches}).then(() => true)`);
  const zooming = await readUntil(
    () => browser.read("window.__eternumMapSelection?.zooming ?? false"),
    (stillZooming) => !stillZooming,
    ZOOM_WAIT_MS,
  );
  if (zooming) throw new Error(`The map still zooms ${ZOOM_WAIT_MS} ms after the wheel stopped`);
}

async function zoomOutAndIn({ browser }) {
  const distance = () => browser.observe().worldmapDistance;
  // The map keeps a camera distance only once the player zooms; a notch in gives a fresh profile one to start from.
  if (distance() === null) {
    await zoomTheMap(browser, -100, 1);
  }
  const before = distance();
  await zoomTheMap(browser, 100, 8);
  const zoomedOut = distance();
  await zoomTheMap(browser, -100, 8);
  return { before, zoomedOut, zoomedIn: distance() };
}

function zoomedOutAndIn(onMap) {
  return ({ seen, played }) => {
    const scene = onMap({ seen });
    if (scene.status !== "completed") return scene;
    const { before, zoomedOut, zoomedIn } = played;
    const isDistance = (value) => typeof value === "number";
    return isDistance(before) &&
      isDistance(zoomedOut) &&
      isDistance(zoomedIn) &&
      zoomedOut > before &&
      zoomedIn < zoomedOut
      ? completed(played)
      : failed(`the camera distance did not grow from where it was, then shrink (${JSON.stringify(played)})`, played);
  };
}

async function zoomAllTheWayIn({ browser }) {
  await zoomTheMap(browser, -100, ZOOM_IN_NOTCHES);
  return { distance: browser.observe().worldmapDistance };
}

async function zoomAllTheWayOut({ browser }) {
  await zoomTheMap(browser, 100, ZOOM_IN_NOTCHES);
  return { distance: browser.observe().worldmapDistance };
}

/** On the map at the closest camera distance, read after the wheel: a missing or other distance is not the closest view. */
function zoomedAllTheWayIn(onMap) {
  return zoomedTo(onMap, CLOSEST_CAMERA_DISTANCE, "closest");
}

/** On the map at the farthest camera distance the wheel reaches, where labels are still drawn. */
function zoomedAllTheWayOut(onMap) {
  return zoomedTo(onMap, FARTHEST_CAMERA_DISTANCE, "farthest");
}

function zoomedTo(onMap, target, name) {
  return ({ seen, played }) => {
    const scene = onMap({ seen });
    if (scene.status !== "completed") return scene;
    const distance = played?.distance;
    if (typeof distance !== "number" || !Number.isFinite(distance)) {
      return failed(`no camera distance was read after zooming (${distance})`, played);
    }
    return Math.abs(distance - target) <= CLOSEST_DISTANCE_TOLERANCE
      ? completed(played)
      : failed(`the camera stopped at distance ${distance}, not the ${name} (${target})`, played);
  };
}

async function recordTheStillMap({ base, devTools, owner }) {
  const recorded = await recordFrames(devTools, owner, `${base}-frames`, STILL_FRAMES_MS);
  return { ...recorded, changes: await measureFrameChanges(`${base}-frames`, `${base}-changes.png`) };
}

/** Ticks the dev tools' Override Time, which holds the day at its current progress. */
async function holdTheSun({ browser }) {
  return { held: browser.read(HOLD_THE_SUN_EXPRESSION) };
}

const HOLD_THE_SUN_EXPRESSION = `JSON.stringify((() => {
  const control = [...document.querySelectorAll(".lil-gui .controller")].find(
    (controller) => controller.querySelector(".name")?.textContent.trim() === "Override Time",
  );
  const box = control?.querySelector("input[type=checkbox]");
  if (!box) return false;
  if (!box.checked) box.click();
  return box.checked;
})())`;

function heldTheSun(onMap) {
  return ({ seen, played }) => {
    const scene = onMap({ seen });
    if (scene.status !== "completed") return scene;
    return played.held ? completed(played) : failed("the dev tools offer no Override Time to hold the sun", played);
  };
}

function recordedStill(onMap) {
  return ({ seen, played }) => {
    const scene = onMap({ seen });
    if (scene.status !== "completed") return scene;
    return played.frames >= STILL_FRAMES_MIN
      ? completed(played)
      : failed(`only ${played.frames} frames in ${STILL_FRAMES_MS} ms (< ${STILL_FRAMES_MIN})`, played);
  };
}

async function readTheSeason({ browser }) {
  const board = seasonBoardTitle(onADesktop());
  await openPlace(browser, HUD_WORDS.season);
  const opened = await readUntil(
    () => browser.observe(),
    (seen) => seen.panels.includes(board),
    SHEET_WAIT_MS,
  );
  if (onADesktop()) await openPlace(browser, HUD_WORDS.season);
  else browser.click(HUD_WORDS.close);
  const closed = await readUntil(
    () => browser.observe(),
    (seen) => !seen.panels.includes(board),
    SHEET_WAIT_MS,
  );
  return { desktop: onADesktop(), opened, closed };
}

/** The route's hex as the address names it: normalized, the same place on every client. */
const ROUTE_HEX_EXPRESSION = `JSON.stringify((() => {
  const query = new URLSearchParams(location.search);
  return query.has("col") && query.has("row") ? { col: Number(query.get("col")), row: Number(query.get("row")) } : null;
})())`;

/** How far apart two route hexes are, along the larger axis; the map redraws around a place past 8,192 hexes. */
const hexesApart = (from, to) =>
  from && to ? Math.max(Math.abs(from.col - to.col), Math.abs(from.row - to.row)) : null;

/**
 * The Feed's first story that still opens a place (one from a closed Frontier day is no link), pressed as a player
 * presses it: the map goes where it happened. A desktop's Feed stands in the rail. A phone's stories are in its Feed: the
 * player taps Feed in the place bar, then the story. A story whose army can be selected puts the Feed away for its card;
 * one that only goes to a place leaves the Feed open over the map, and the player taps Feed again to look at the place
 * (the place bar's Map would take the camera home). Frontier's realms stand millions of hexes apart, so a story of
 * another realm is a far jump.
 */
async function openAFeedEvent({ browser }) {
  const before = browser.observe();
  const from = browser.read(ROUTE_HEX_EXPRESSION);
  const feed = onADesktop() ? undefined : await openTheFeed(browser);
  if (feed === false) return { feed, row: null };
  // A row's button is named by its words, time and line run together; the browser presses the first one where it is.
  const row = browser.read(`JSON.stringify(document.querySelector(".ui-event__open")?.textContent.trim() ?? null)`);
  if (!row) return { feed, row: null };
  browser.run(["click", ".ui-event__open"]);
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

/** How long an army's card takes to stand in the Feed's place once its story is tapped. */
const FEED_CLOSES_MS = 3_000;

/**
 * A story opens in the page, never by loading it again, on the map at the story's place, with what is there selected:
 * the selected tile (a contract hex) is the route's (a normalized hex), one map centre apart on both axes.
 */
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

/**
 * Why the map does not stand on a link's place, or null: that tile is selected (a contract hex, one map centre from the
 * address's normalized hex on both axes) and the camera looks at it.
 */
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

/**
 * Other realms visited from the Season's board, one after the other, as a player does: its second row, then its third
 * (the board's leader is the realm a spectator watches first), each by Visit, the realm it opens, then the world map
 * on it. The second visit is the one that follows another realm.
 */
async function visitOtherRealms({ browser }) {
  const visits = [];
  for (const index of [1, 2]) {
    const visit = await visitRow(browser, index);
    visits.push(visit);
    if (!visit.row) break;
  }
  return { visits };
}

async function visitRow(browser, index) {
  const before = browser.observe();
  const from = browser.read(ROUTE_HEX_EXPRESSION);
  const row = await visitFromTheBoard(browser, index);
  if (!row) return { row: null };
  const realm = await arrives(browser, "Realm", "hex");
  const realmHex = browser.read(ROUTE_HEX_EXPRESSION);
  await pressPlace(browser, "Map");
  const map = await arrives(browser, "Map", "map");
  const mapHex = browser.read(ROUTE_HEX_EXPRESSION);
  const seen = browser.observe();
  return {
    row,
    realm,
    map,
    realmHex,
    mapHex,
    apart: hexesApart(from, mapHex),
    reloaded: seen.timeOrigin !== before.timeOrigin,
    seen,
  };
}

/** The Season's board row at `index` opened and Visit pressed, as a player does; null when the board has no such row. */
async function visitFromTheBoard(browser, index) {
  await openPlace(browser, HUD_WORDS.season);
  const rows = `[...document.querySelectorAll('button[aria-label^="#"]')].map((row) => row.getAttribute("aria-label"))`;
  const listed = await readUntil(
    () => browser.read(`JSON.stringify(${rows})`),
    (shown) => shown.length > index,
    SHEET_WAIT_MS,
  );
  const row = listed[index] ?? null;
  if (!row) return null;
  browser.click(row);
  await readUntil(() => browser.read(buttonNamed("Visit")), Boolean, SHEET_WAIT_MS);
  browser.click("Visit");
  return row;
}

/**
 * Each visit opened the realm and then the map on it, in the page: never loaded again, never elsewhere, the visited
 * realm selected and the camera on it, whatever realm came before.
 */
function visitedInThePage({ played }) {
  const [first] = played.visits;
  if (!first?.row) return blocked("the Season's board listed no other realm to visit", played);
  for (const [index, visit] of played.visits.entries()) {
    const missed = visitMissed(visit);
    if (missed) return failed(`visit ${index + 1} (${visit.row ?? "no row"}): ${missed}`, played);
  }
  return completed(played);
}

/** Why a visit did not land on its realm in the page, or null. */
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

/**
 * The Season's board drew and then closed, wherever the HUD puts it: on a desktop with its place lit, on a phone from an
 * opened Menu.
 */
function seasonReadAndClosed({ played }) {
  if (played.desktop && !played.opened.pressed.includes(HUD_WORDS.season))
    return failed("the Season place was not lit", played);
  const board = seasonBoardTitle(played.desktop);
  if (!played.opened.panels.includes(board)) return failed("the Season's board was not drawn", played);
  if (played.closed.panels.includes(board)) return failed("the Season's board did not close", played);
  return completed(played);
}

const seasonBoardTitle = (desktop) => wordAt(desktop ? "seasonBoard.title" : "seasonBoard.phoneTitle");

const WHEAT_STORE = '.frontier-realm-card [data-store="wheat"]';

async function openAndCloseWheatStore({ browser }) {
  const card = () => browser.read(`Boolean(document.querySelector('[data-store-card="wheat"]'))`);
  const store = () => browser.read(`Boolean(document.querySelector(${JSON.stringify(WHEAT_STORE)}))`);
  browser.read(
    `(() => { if (!document.querySelector('.frontier-realm-card')) document.querySelector('.frontier-bar button.frontier-stock-chips')?.click(); return true; })()`,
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

/** The army with the most stamina, as a player picks the one that can act; selecting it centres the camera on it. */
async function selectTheReadiestArmy({ browser }) {
  const armies = browser.armies();
  return { armies, army: await focusTheReadiestArmy(browser, armies) };
}

/** Selects the army with the most stamina from the dock (a desktop's pick centres it; a phone's may not). */
async function focusTheReadiestArmy(browser, armies = browser.armies()) {
  const readiest = armies.toSorted((left, right) => (right.stamina || 0) - (left.stamina || 0))[0];
  if (!readiest) return null;
  await pickArmy(browser, readiest.label);
  return readiest.label;
}

const PICKED_IN_TRAY = `JSON.stringify(document.querySelector("[data-picked-army]")?.dataset.pickedArmy ?? null)`;

async function pickArmy(browser, army) {
  const inTray = browser.read(PICKED_IN_TRAY);
  if (inTray === army) return;
  if (inTray !== null) await closePickedArmy(browser);
  browser.click(army);
  await readUntil(
    () => browser.read(SELECTED_ARMY),
    (selected) => selected !== null,
    SHEET_WAIT_MS,
  );
  await cameraAtRest(browser);
}

async function closePickedArmy(browser) {
  browser.read(
    `(() => { document.querySelector('[data-picked-army] button[aria-label="${HUD_WORDS.close}"]')?.click(); return true; })()`,
  );
  await waitFor(browser, () => browser.read(PICKED_IN_TRAY) === null, SHEET_WAIT_MS);
}

const SELECTED_ARMY = `JSON.stringify(window.__eternumMapSelection?.army ?? null)`;

const ordersPlanned = (seen) => seen.selection?.army?.orders > 0;

/** The army pressed is the one the map reports selected: a phone's dock names its button otherwise ("Army 1: details"). */
function armySelected({ seen, played }) {
  if (!played.army) return blocked("the player has no army on the HUD");
  const selected = seen.selection?.army ?? null;
  return selected
    ? completed({ army: played.army, selected, armies: played.armies })
    : failed(`${played.army} was pressed and the map reports no army selected`);
}

/**
 * Centres the army and explores a tile beside it as a player does: on a desktop, hovers its neighbours until one's
 * tooltip offers Explore and right-clicks it (the map's own order, as in Blitz); on a phone, taps them until one's order
 * bar names Explore and taps that tile again, which sends it, other offers cancelled.
 */
function exploreBesideArmy(context) {
  return orderBesideArmy(context, "Explore");
}

/**
 * Selects the readiest army from the dock. A phone keeps an army selected after its order, its panel where the dock
 * was: the panel is put away first, as a player does to pick an army again.
 */
async function focusTheArmyFromItsDock(browser) {
  if (browser.armies().length === 0 && browser.observe().selection?.army) {
    browser.press("Escape");
    await waitFor(browser, () => browser.armies().length > 0, BURST_SELECT_WAIT_MS);
  }
  return focusTheReadiestArmy(browser);
}

/**
 * Gives the readiest army the order `verb` (Explore, Move) on a tile beside it, aimed from where the army stands on
 * screen (its token; the camera is left where it is: picking an army does not always centre it), and names the region
 * its result shows in: the explored tile, or the army's figure, which a move sets off.
 */
async function orderBesideArmy({ browser, extraScreenshot }, verb) {
  const armyName = await focusTheArmyFromItsDock(browser);
  if (!armyName) return { offered: [], army: armyName };
  const selection = browser.observe().selection;
  const armyId = selection?.army?.id ?? null;
  const armyAt = armyOnScreen(browser, armyId);
  if (!armyAt)
    return { army: armyName, armyId, offered: [], aimed: "the army is not within reach of the view's centre" };
  const regionOf = (target) => (verb === "Explore" ? tileRegion(target) : armyRegion(armyAt));
  if (onADesktop()) {
    const { target, scanned } = await findOrderTile(browser, [verb], armyAt);
    const offered = scanned.map((seen) => seen.verb);
    if (!target) return { army: armyName, armyId, armyAt, offered };
    const before = extraScreenshot("before");
    const pressedAt = browser.observe().now;
    browser.rightClick(target.offset);
    return {
      army: armyName,
      armyId,
      armyAt,
      offered,
      pressedAt,
      before,
      target: target.offset,
      region: regionOf(target.offset),
    };
  }
  const offered = [];
  const offMap = [];
  const taps = [];
  // The army's paths are planned once it is selected; a pass where no tile pins anything is tried once more.
  for (let pass = 1; pass <= TAP_PASSES; pass += 1) {
    for (const step of NEIGHBOUR_RING) {
      // A pinned order may frame its tile above its card: the army is found again before each tap.
      const army = armyOnScreen(browser, armyId) ?? armyAt;
      const at = [army[0] + step[0], army[1] + step[1]];
      if (!onTheOpenMap(at)) {
        offMap.push(at);
        continue;
      }
      const pinnedAt = browser.observe().now;
      browser.tap(at);
      const offer = orderVerb(browser.orderBar());
      offered.push(offer);
      const selection = browser.observe().selection;
      taps.push({ at, offer, camera: selection?.camera ?? null, armySelected: Boolean(selection?.army) });
      // A tile holding something else (a structure, the spire) takes the selection: pick the army again.
      if (offer !== verb && !selection?.army) await focusTheArmyFromItsDock(browser);
      if (offer === verb) {
        const before = extraScreenshot("before");
        const pressedAt = browser.observe().now;
        // The phone's own confirmation (owner, 27 October 2026: "double tapping to explore on mobile"): the same tile again.
        browser.tap(at);
        return {
          army: armyName,
          armyId,
          armyAt: army,
          offered,
          pinnedAt,
          pressedAt,
          before,
          target: at,
          region: verb === "Explore" ? tileRegion(at) : armyRegion(army),
          taps,
        };
      }
    }
    if (offered.some(Boolean)) break;
    await waitFor(browser, ordersPlanned, BURST_SELECT_WAIT_MS);
  }
  browser.press("Escape");
  return { army: armyName, armyId, armyAt, offered, offMap, taps };
}

/** A phone's open map, between its top bars and its dock: a tap outside it lands on the HUD or off the page. */
const OPEN_MAP_MARGINS = { side: 30, top: 140, bottom: 260 };
const onTheOpenMap = ([dx, dy]) =>
  Math.abs(dx) <= VIEWPORT.width / 2 - OPEN_MAP_MARGINS.side &&
  dy >= OPEN_MAP_MARGINS.top - VIEWPORT.height / 2 &&
  dy <= VIEWPORT.height / 2 - OPEN_MAP_MARGINS.bottom;

/**
 * Where an army stands on screen, from the view's centre: its token, as the map places it over the army, lowered to its
 * tile (TOKEN_ABOVE_TILE_PX at the map's default zoom); null when its token is not drawn.
 */
function armyOnScreen(browser, army) {
  if (army === undefined || army === null) return null;
  return browser.read(ARMY_TILES)[String(army)] ?? selectedArmyTileOnScreen(browser.observe().selection, army);
}

function selectedArmyTileOnScreen(selection, army) {
  const at =
    selection?.army?.id === Number(army) && sameHex(selection.army.hex, selection.hex) && selection.hexOnScreen;
  return at ? [Math.round(at.x - VIEWPORT.width / 2), Math.round(at.y - VIEWPORT.height / 2)] : null;
}

/**
 * The client's record of the explore, the screen around the explored tile before Enter against after settling, and the
 * army's plate read while it settled.
 */
async function explored({ played, actionLatency, screenshot, probe }) {
  const tileChange = played.before ? await meanViewChange(played.before, screenshot, tileRegion(played.target)) : null;
  return judgeExplore({ ...played, tileChange, plateStamina: probe.plateStamina }, actionLatency.clientActions);
}

/**
 * The army's figure standing on its tile at `offset` from the screen centre, at the map's default zoom: where its walk
 * shows first. Its tile's own highlights (the orders lit round it, the selected outline) fall outside it, and they
 * change when the selection does, not when the army moves.
 */
function armyRegion([dx, dy]) {
  return { left: VIEWPORT.width / 2 + dx - 25, top: VIEWPORT.height / 2 + dy - 60, width: 50, height: 60 };
}

/** A 120×100 patch centred on a tile tapped at `offset` from the screen centre. */
function tileRegion([dx, dy]) {
  return { left: VIEWPORT.width / 2 + dx - 60, top: VIEWPORT.height / 2 + dy - 50, width: 120, height: 100 };
}

/** A tile's box (page px) round the point the map draws it at. */
const tileRegionAt = ({ x, y }) => ({ left: Math.round(x - 60), top: Math.round(y - 50), width: 120, height: 100 });

/** A tile's ground inside its outline: what its terrain alone fills. */
function tileInterior([dx, dy]) {
  return { left: VIEWPORT.width / 2 + dx - 32, top: VIEWPORT.height / 2 + dy - 25, width: 64, height: 50 };
}

/**
 * What the ownership rings cost a player: the map with nothing selected, then their realm selected (every hex its owner
 * holds ringed), held, and panned so terrain pages land under the rings, then the selection cleared. The realm is at the
 * centre once the map opens on it.
 */
const OWNERSHIP_RING_STEPS = [
  { name: "enter-on-map", watchMs: 8_000, verify: inScene("map") },
  { name: "unselected-idle", play: clearTheSelection, watchMs: 10_000, verify: nothingSelected },
  { name: "select-realm", play: tapTheCentre, watchMs: 5_000, verify: ownRealmSelected },
  { name: "selected-idle", watchMs: 10_000, verify: ownRealmSelected },
  { name: "selected-pan", play: panTheMap, watchMs: 17_000, verify: pannedWithOwnRealmSelected },
  { name: "cleared-idle", play: clearTheSelection, watchMs: 10_000, verify: nothingSelected },
];

/**
 * A seated Blitz player's orders and the army's selection through them. On the map Tab selects the readiest army, and a
 * right-click on a tile it can reach sends its move or explore at once. Each order is held at the network while the
 * step reads the selection, then let go. The army stays selected through the order's confirmation and is offered its
 * next orders from where it then stands, so a second order goes without selecting it again. A refused order leaves it
 * selected where it stood; one deselected while its order is in flight is not selected again at the outcome.
 */
const BLITZ_ORDER_STEPS = [
  { name: "open-world", play: toTheWorldMap, watchMs: 3_000, verify: drawn("map") },
  { name: "select-army", play: selectTheArmyByTab, watchMs: 2_000, verify: armyOfferedOrders },
  { name: "order-kept", play: orderThroughItsOutcome, watchMs: 2_000, verify: keptThroughItsOutcome },
  { name: "second-order", play: orderThroughItsOutcome, watchMs: 2_000, verify: keptThroughItsOutcome },
  { name: "order-refused", play: refuseAnOrder, watchMs: 2_000, verify: keptWhereItStood },
  // Long enough for the order let go after the Escape to be confirmed.
  { name: "deselect-in-flight", play: deselectWhileInFlight, watchMs: 20_000, verify: notSelectedAgain },
];

/**
 * Orders as fast as a player's keys: every army's order tile is found first, then each army is taken with Tab and
 * ordered with a right-click, back to back through DevTools input, nothing held. Each order is timed to its army moving.
 */
const BLITZ_BURST_STEPS = [
  { name: "open-world", play: toTheWorldMap, watchMs: 3_000, verify: drawn("map") },
  {
    name: "burst",
    play: orderEveryArmyAtOnce,
    watchMs: 15_000,
    verify: ({ played, actionLatency }) => judgeBurst(played, actionLatency),
  },
];

/** What a Blitz spectator does: the world map, idle, panned, zoomed out and in, then a minute of watching. */
const BLITZ_SPECTATOR_STEPS = [
  { name: "open-world", play: toTheWorldMap, watchMs: 3_000, verify: drawn("map") },
  { name: "map-idle", play: keepTheViewBefore, watchMs: 10_000, verify: idledOn(drawn("map")) },
  { name: "pan", play: panTheMap, watchMs: 17_000, verify: panned(drawn("map")) },
  { name: "zoom", play: zoomOutAndIn, watchMs: 1_000, verify: zoomedOutAndIn(drawn("map")) },
  { name: "steady", watchMs: 60_000, verify: drawn("map") },
];

/**
 * The map's labels in a live Blitz or Frontier game, opened with the dev overlays (the page then reports its world, so
 * each label is measured against its thing as the renderer places it) (map labels, owner 2026-10-19: "the label placement on the map need
 * work"): read at the map's own zoom, then with each tile round the centre hovered (its plate opens in its token's
 * place), then the same at the farthest zoom and at the closest. No reading may hold a label on its thing or away from
 * it (owner, 2026-10-20), a token, plate or order line over or crowding another, or an opened plate away from its token. A seated player's list first takes the readiest army with Tab, so each hovered
 * tile also shows the army's order line beside it.
 */
const plateSteps = ({ opening, onMap }, { selectArmy }) => {
  const selectTheArmy = selectArmy
    ? [{ name: "select-army", play: selectTheArmyByTab, watchMs: 2_000, verify: armyOfferedOrders }]
    : [];
  // A click at each label, then the readiest army taken again for a seated player's next hovers.
  const clickThrough = (name) => [
    { name, play: clickThroughTheLabels, watchMs: 0, verify: clicksLandedBeneath },
    ...selectTheArmy.map((step) => ({ ...step, name: `${name}-select-army` })),
  ];
  return [
    ...opening,
    ...selectTheArmy,
    { name: "plates", play: readThePlates({ hover: false }), watchMs: 0, verify: platesClear },
    { name: "plates-hovered", play: readThePlates({ hover: true }), watchMs: 0, verify: platesClear },
    ...clickThrough("labels-click-through"),
    { name: "zoom-out", play: zoomAllTheWayOut, watchMs: 1_000, verify: zoomedAllTheWayOut(onMap) },
    { name: "plates-far", play: readThePlates({ hover: false }), watchMs: 0, verify: platesClear },
    { name: "plates-far-hovered", play: readThePlates({ hover: true }), watchMs: 0, verify: platesClear },
    ...clickThrough("labels-click-through-far"),
    { name: "zoom-in", play: zoomAllTheWayIn, watchMs: 1_000, verify: zoomedAllTheWayIn(onMap) },
    { name: "plates-close", play: readThePlates({ hover: false }), watchMs: 0, verify: platesClear },
    { name: "plates-close-hovered", play: readThePlates({ hover: true }), watchMs: 0, verify: platesClear },
    ...clickThrough("labels-click-through-close"),
  ];
};

/** Long enough for a frame to place the plates after the view or the hovered tile changed. */
const PLATES_WAIT_MS = 1_500;

/**
 * The labels as drawn, once on the still view, or once per tile of the ring round the centre with it hovered, after a
 * reading before any hover: each opened plate is measured against its token there.
 */
const readThePlates =
  ({ hover }) =>
  async ({ browser, extraScreenshot }) => {
    const before = hover ? browser.read(PLATES_EXPRESSION) : null;
    const readings = [];
    for (const offset of hover ? NEIGHBOUR_RING : [null]) {
      if (offset) browser.hover(offset);
      readings.push({ offset, seen: await readUntilStill(() => browser.read(PLATES_EXPRESSION), PLATES_WAIT_MS) });
      if (offset) extraScreenshot(`hover-${offset.join("_")}`);
    }
    return { before, readings };
  };

/** How many labels in view a click-through step clicks at, and how long a click's selection takes to land. */
const LABEL_CLICKS = 6;
const CLICK_WAIT_MS = 1_200;

const hexSelectedByAClick = (browser, before) =>
  readUntil(
    () => browser.observe().selection?.hex ?? null,
    (hex) => hex !== null && !sameHex(hex, before),
    CLICK_WAIT_MS,
    { everyMs: HOVER_POLL_MS },
  );

/**
 * A real click at the middle of each label in view, then the same click with the label layer hidden: labels never take
 * a click, so each pair must select the same tile, the one under the pointer (owner, 2026-10-20: "I wanna remove the
 * clicking the label select the structure/army [...] we click the tile and that's it").
 */
async function clickThroughTheLabels({ browser, extraScreenshot }) {
  const seen = browser.read(PLATES_EXPRESSION);
  const page = browser.read("JSON.stringify({ width: innerWidth, height: innerHeight })");
  const layer = (visibility) =>
    browser.run(["eval", `void document.querySelector(".mp")?.style.setProperty("visibility", "${visibility}")`]);
  const offsetOf = ({ x, y }) => [Math.round(x - page.width / 2), Math.round(y - page.height / 2)];
  const clicks = [];
  for (const [index, label] of (seen?.things ?? [])
    .filter((thing) => thing.kind !== "order line")
    .slice(0, LABEL_CLICKS)
    .entries()) {
    const middle = offsetOf({ x: label.x + label.w / 2, y: label.y + label.h / 2 });
    // From no selection: with one standing, a hovered tile shows the order line, and a token under it steps aside.
    for (let press = 0; press < ESCAPES_TO_DESELECT; press += 1) browser.press("Escape");
    const unclicked = browser.observe().selection?.hex ?? null;
    browser.tap(middle);
    const shown = await hexSelectedByAClick(browser, unclicked);
    extraScreenshot(`click-${index}`);
    layer("hidden");
    try {
      for (let press = 0; press < ESCAPES_TO_DESELECT; press += 1) browser.press("Escape");
      await readUntil(
        () => browser.observe().selection?.hex ?? null,
        (hex) => hex === null,
        CLICK_WAIT_MS,
        {
          everyMs: HOVER_POLL_MS,
        },
      );
      browser.tap(middle);
      await hexSelectedByAClick(browser, null);
    } finally {
      layer("");
    }
    clicks.push({
      label: label.text || label.kind,
      kind: label.kind,
      at: middle,
      shown,
      expected: browser.observe().selection?.hex ?? null,
    });
  }
  browser.press("Escape");
  return { clicks };
}

/** Every click at a label selected the tile beneath it, as the same click with the labels hidden did. */
function clicksLandedBeneath({ played }) {
  if (played.clicks.length === 0) return blocked("no map label is drawn in view to click at");
  const same = (a, b) => a !== null && b !== null && a.col === b.col && a.row === b.row;
  const off = played.clicks.filter((click) => !same(click.shown, click.expected));
  return off.length === 0
    ? completed({ clicks: played.clicks })
    : failed(`${off.length} clicks at a label did not select the tile beneath it`, {
        clicks: played.clicks,
        off,
      });
}

/** Every reading of the step clear: the first that is not names the step's failure, with what it saw. */
function platesClear({ played }) {
  const verdicts = played.readings.map(({ offset, seen }) => ({ offset, ...judgePlates(seen, played.before) }));
  return verdicts.find((verdict) => verdict.status !== "completed") ?? completed({ readings: verdicts });
}

/** Blitz switches between the world map and the realm's tiles with V (the header's Local / World). */
async function toTheWorldMap({ browser }) {
  const onMap = (seen) => seen.playable && seen.scene === "map" && seen.rendered === "map";
  for (let presses = 0; presses <= PLACE_PRESSES; presses += 1) {
    if (await waitFor(browser, onMap, SCENE_WAIT_MS)) return { presses };
    browser.press("v");
  }
  return { presses: PLACE_PRESSES };
}

/** The route's scene and the scene the renderer last drew agree: Blitz has no place bar to light. */
function drawn(scene) {
  return ({ seen }) =>
    seen.scene === scene && seen.rendered === scene
      ? completed({ scene })
      : failed(
          `expected the ${scene} scene, saw the route on ${seen.scene ?? "no scene"}, ${seen.rendered ?? "no scene"} drawn`,
        );
}

/** Tab selects (and centres) the next army that can act; its orders are planned once it is selected. */
async function selectTheArmyByTab({ browser }) {
  browser.press("Tab");
  await waitFor(browser, (seen) => seen.selection?.army?.orders > 0, ORDER_OUTCOME_WAIT_MS);
  return { army: browser.observe().selection?.army ?? null };
}

function armyOfferedOrders({ seen, played }) {
  if (!seen.selection) return failed(NO_SELECTION_REPORT);
  if (!played.army) return blocked("Tab selected no army: none can act");
  if (!(played.army.orders > 0)) return blocked("the selected army is offered no order", { army: played.army });
  return completed({ army: played.army });
}

/**
 * Right-clicks a tile the selected army can reach, with no selection of its own: the army must still be selected from
 * the step before. The order is held at the network while the selection is read, let go, and its outcome awaited: the
 * army offered orders again, or no longer selected.
 */
async function orderThroughItsOutcome({ browser, devTools }) {
  return orderTheSelectedArmy({ browser, devTools }, async (gate) => {
    await gate.release();
    return {};
  });
}

/** As an order, but answered as the node refusing it; the client's log of that refusal is the step's own. */
async function refuseAnOrder({ browser, devTools }) {
  return orderTheSelectedArmy({ browser, devTools }, async (gate) => ({
    provokedErrors: refusalErrors(await linesLoggedDuring(browser, () => gate.refuse())),
  }));
}

/** Escape while the order is held clears the selection (a step back at a time); the order is then let go. */
async function deselectWhileInFlight({ browser, devTools }) {
  return orderTheSelectedArmy({ browser, devTools, awaitsOutcome: false }, async (gate) => {
    let escapes = 0;
    while (browser.observe().selection?.army && escapes < ESCAPES_TO_DESELECT) {
      browser.press("Escape");
      escapes += 1;
    }
    const deselected = browser.observe().selection?.army === null;
    await gate.release();
    return { escapes, deselected };
  });
}

async function orderTheSelectedArmy({ browser, devTools, awaitsOutcome = true }, whileHeld) {
  const before = browser.observe().selection?.army ?? null;
  if (!before) return { before };
  const { target, scanned } = await findOrderTile(browser);
  if (!target) return { before, scanned };
  const gate = await openOrderSendGate(devTools);
  try {
    browser.rightClick(target.offset);
    const sent = await readUntil(() => gate.held() > 0, Boolean, ORDER_SEND_WAIT_MS);
    if (!sent) return { before, scanned, target, sent };
    const inFlight = browser.observe().selection?.army ?? null;
    const held = await whileHeld(gate);
    if (!awaitsOutcome) return { before, scanned, target, sent, inFlight, ...held };
    const settled = (seen) => !seen.selection?.army || seen.selection.army.orders > 0;
    await waitFor(browser, settled, ORDER_OUTCOME_WAIT_MS);
    return { before, scanned, target, sent, inFlight, after: browser.observe().selection?.army ?? null, ...held };
  } finally {
    await gate.close();
  }
}

async function orderEveryArmyAtOnce({ browser, devTools }) {
  const targets = await findEveryArmysOrderTile(browser);
  const startedAt = browser.observe().now;
  const burst = [];
  for (const { army, offset } of targets) {
    if (!(await tabToArmy(devTools, army, targets.length))) break;
    await rightClickThroughDevTools(devTools, offset);
    burst.push({ army, offset });
  }
  return { targets, startedAt, burst };
}

/** Each army Tab lands on, once round the cycle, with a tile it can be ordered to. */
async function findEveryArmysOrderTile(browser) {
  const targets = [];
  const visited = new Set();
  for (let tabs = 0; tabs < BURST_ARMIES_MAX; tabs += 1) {
    const before = browser.observe().selection?.army?.id ?? null;
    browser.press("Tab");
    const landed = (seen) => seen.selection?.army?.id !== before && seen.selection?.army?.orders > 0;
    if (!(await waitFor(browser, landed, BURST_SELECT_WAIT_MS))) break;
    const army = browser.observe().selection.army.id;
    if (visited.has(army)) break;
    visited.add(army);
    const { target } = await findOrderTile(browser);
    if (target) targets.push({ army, offset: target.offset });
  }
  return targets;
}

/** Presses Tab until it lands on `army` with its orders planned, as fast as the page selects. */
async function tabToArmy(devTools, army, tabsMax) {
  for (let tabs = 0; tabs < tabsMax; tabs += 1) {
    const before = (await selectedArmy(devTools))?.id ?? null;
    await pressThroughDevTools(devTools, "Tab", 9);
    const landed = await readUntil(
      async () => {
        const selected = await selectedArmy(devTools);
        return selected?.id !== before && selected?.orders > 0 ? selected : null;
      },
      Boolean,
      BURST_SELECT_WAIT_MS,
      { everyMs: BURST_POLL_MS },
    );
    if (landed?.id === army) return true;
  }
  return false;
}

const selectedArmy = async (devTools) => {
  const { result } = await devTools.send("Runtime.evaluate", {
    expression: "window.__eternumMapSelection?.army ?? null",
    returnByValue: true,
  });
  return result.value;
};

async function pressThroughDevTools(devTools, key, keyCode) {
  for (const type of ["keyDown", "keyUp"]) {
    await devTools.send("Input.dispatchKeyEvent", { type, key, code: key, windowsVirtualKeyCode: keyCode });
  }
}

async function rightClickThroughDevTools(devTools, [dx, dy]) {
  const point = { x: VIEWPORT.width / 2 + dx, y: VIEWPORT.height / 2 + dy };
  await devTools.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...point });
  for (const type of ["mousePressed", "mouseReleased"]) {
    await devTools.send("Input.dispatchMouseEvent", { type, ...point, button: "right", buttons: 2, clickCount: 1 });
  }
}

/**
 * Hovers tiles around the army (standing `around` the view's centre) until one's tooltip offers it one of `verbs` (a
 * move or an explore), as a player reads it.
 */
async function findOrderTile(browser, verbs = ["Move", "Explore"], around = [0, 0]) {
  const scanned = [];
  for (const [dx, dy] of ORDER_TILE_CANDIDATES) {
    const offset = [around[0] + dx, around[1] + dy];
    browser.hover(offset);
    const verb = await readUntil(
      () => browser.read(ORDER_TOOLTIP_TITLE),
      (title) => verbs.includes(title),
      HOVER_WAIT_MS,
      { everyMs: HOVER_POLL_MS },
    );
    scanned.push({ offset, verb });
    if (verbs.includes(verb)) return { target: { offset, verb }, scanned };
  }
  return { target: null, scanned };
}

// The army's ring, then the ring past it: a moved army may stand a tile off the centre.
const ORDER_TILE_CANDIDATES = [...NEIGHBOUR_RING, ...NEIGHBOUR_RING.map(([dx, dy]) => [dx * 2, dy * 2])];

// The hover tooltip's title (Move, Explore, Attack…), its first line over a tile the selected army has an order on.
const ORDER_TOOLTIP_TITLE = `JSON.stringify(document.querySelector('[role="tooltip"][aria-hidden="false"] .ui-tip__line')?.textContent.trim() ?? null)`;

/**
 * The army kept selected through an order's confirmation: selected when the step began (no click or Tab in between),
 * while the order was in flight, and after it, offered orders from the tile the order took it to; the order sent and
 * confirmed.
 */
function keptThroughItsOutcome({ seen, played, actionLatency, window, probe }) {
  const sent = judgeSentOrder(played);
  if (sent) return sent;
  const orders = describeOrders({ armyTrace: actionLatency.armyMovement, ...window });
  const confirmed = orders.commands.filter((command) => command.hash && command.confirmed).length;
  if (confirmed !== 1) return failed(`${confirmed} orders were sent and confirmed, not 1`, { orders });
  const { before, after } = played;
  if (after?.id !== before.id) return failed("the army was not selected after its order's outcome", { before, after });
  // A move always takes the army; an explore that reveals an occupant (a rift, a camp) leaves it where it stood.
  if (played.target?.verb !== "Explore" && sameHex(after.hex, before.hex)) {
    return failed("the army is not offered orders from the tile its order took it to", { before, after });
  }
  if (!(after.orders > 0)) return failed("the army was offered no orders after its outcome", { before, after });
  const reported = selectionOffTheArmy(seen, after);
  if (reported) return reported;
  // The army walked to its order's tile with its plate open: the plate reads its bar through the walk.
  const stale = judgePlateStamina(probe.plateStamina ?? [], window.from, { before, after });
  if (stale) return stale;
  return completed({ before, inFlight: played.inFlight, after, target: played.target, orders });
}

/**
 * The page's last selection report after the step, which the tile panel reads: the army the step ordered still
 * selected, and the selected hex on that army's tile. This checks the reported selection the panel reads, not the
 * panel's rendered title.
 */
function selectionOffTheArmy(seen, expected) {
  const selection = seen.selection;
  if (!selection) return failed("the page reported no map selection after the step");
  const { hex, army } = selection;
  if (!army) return failed(`the page's last report has no army selected, not army ${expected.id}`, { selection });
  if (army.id !== expected.id) {
    return failed(`the page's last report has army ${army.id} selected, not army ${expected.id}`, { selection });
  }
  if (sameHex(hex, army.hex)) return null;
  return failed(
    `the tile panel names ${hex ? `(${hex.col}, ${hex.row})` : "no tile"}, not the selected army's tile ` +
      `(${army.hex.col}, ${army.hex.row})`,
    { hex, army },
  );
}

/** A refused order leaves the army selected where it stood, offered its orders again, and nothing confirmed. */
function keptWhereItStood({ seen, played, actionLatency, window }) {
  const sent = judgeSentOrder(played);
  if (sent) return sent;
  const orders = describeOrders({ armyTrace: actionLatency.armyMovement, ...window });
  if (orders.commands.some((command) => command.confirmed))
    return failed("the refused order was confirmed", { orders });
  const { before, after } = played;
  if (after?.id !== before.id)
    return failed("the army was not selected after its order was refused", { before, after });
  if (!sameHex(after.hex, before.hex)) return failed("the army moved on a refused order", { before, after });
  if (!(after.orders > 0)) return failed("the army was offered no orders after the refusal", { before, after });
  const reported = selectionOffTheArmy(seen, after);
  if (reported) return reported;
  return completed({ before, after, orders });
}

/** An army deselected while its order was in flight stays unselected once that order is confirmed. */
function notSelectedAgain({ seen, played, actionLatency, window }) {
  const sent = judgeSentOrder(played);
  if (sent) return sent;
  if (!played.deselected)
    return failed(`${played.escapes} Escapes left the army selected while its order was in flight`);
  const orders = describeOrders({ armyTrace: actionLatency.armyMovement, ...window });
  const confirmed = orders.commands.filter((command) => command.hash && command.confirmed).length;
  if (confirmed !== 1) return failed(`${confirmed} orders were sent and confirmed, not 1`, { orders });
  if (seen.selection?.army)
    return failed("the army was selected again at its order's outcome", { army: seen.selection.army });
  return completed({ escapes: played.escapes, orders });
}

/** Why an order step has no order to judge: no army selected, no tile offering one, or nothing sent. */
function judgeSentOrder(played) {
  if (!played.before) return failed("no army was selected when the step began: the step before left none selected");
  if (!played.target) {
    return blocked(
      `no tile around the army offered a move or an explore (${played.scanned.map(({ verb }) => verb ?? "nothing").join(", ")})`,
    );
  }
  if (!played.sent) return failed("the right-click sent no order");
  if (played.inFlight?.id !== played.before.id) {
    return failed("the army was not selected while its order was in flight", { inFlight: played.inFlight });
  }
  return null;
}

const sameHex = (left, right) => left?.col === right?.col && left?.row === right?.row;

const LAB_SPIRE = { mode: "frontier", lab: "spire", chainId: "0x1ab9", gameId: 1, card: FRONTIER.card };

const LAB_SPIRE_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "pick-army", play: pickTheSpireArmy, watchMs: 1_500, verify: spireArmyPicked },
  { name: "army-panel", play: readTheArmyPanel, watchMs: 0, verify: armyPanelOffersSpire },
  { name: "spire-card", play: pressSpire, watchMs: 0, verify: spireCardOffersDepths },
  { name: "enter-depth", play: enterLayer(VEIL), watchMs: 0, verify: armyEnteredTheVeil },
];

const DISCOVERED_SPIRE_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map", VEIL) },
  LAB_SPIRE_STEPS[1],
  LAB_SPIRE_STEPS[2],
  {
    name: "spire-card",
    play: pressSpire,
    watchMs: 0,
    verify: ({ played }) => {
      const state = played.state;
      return state.sheet === "Spire" &&
        state.army &&
        state.depths.length === 1 &&
        state.depths[0].depth === HOLLOW &&
        state.depths[0].enabled
        ? completed(state)
        : failed(`Discovered Spire must offer only ${HOLLOW}`, state);
    },
  },
  {
    name: "enter-next-layer",
    play: enterLayer(HOLLOW),
    watchMs: 0,
    verify: ({ played }) => {
      const { before, after, camera } = played;
      const command = after.sent.at(-1);
      return after.sent.length === before.sent.length + 1 &&
        command?.kind === "EnterDepth" &&
        Number(command.fields.explorer_id) === before.army.id &&
        command.fields.depth === "2" &&
        after.army?.id === before.army.id &&
        after.army.hex.row - before.army.hex.row === 100 &&
        after.army.hex.col === before.army.hex.col - 1 &&
        camera &&
        hexesApart(camera, after.army.hex) <= FRAMED_WITHIN_HEXES
        ? completed(played)
        : failed("Discovered Spire did not enter the adjacent layer and follow the army", played);
    },
  },
];

const HUD_SHEETS = [
  ["research", (browser) => browser.tapPlace(HUD_WORDS.research)],
  ["season", (browser) => browser.tapPlace(HUD_WORDS.season)],
  ["menu", (browser) => browser.tapPlace(HUD_WORDS.menu)],
  ["today", (browser) => browser.click(HUD_WORDS.today)],
  [
    "quest",
    (browser) => browser.read(`(() => { document.querySelector("[data-daily-quest-chip]")?.click(); return true; })()`),
  ],
];

const SHARE_CARDS_PAGE = "/lab/app/home/share/cards";
const SHARE_CARD_FAULTS =
  "document.fonts.ready.then(() => window.__shareCardFaults()).then((cards) => JSON.stringify(cards))";

async function readShareCardFaults({ browser, extraScreenshot }) {
  const game = browser.read("JSON.stringify(location.href)");
  browser.run(["open", `${new URL(game).origin}${SHARE_CARDS_PAGE}`]);
  const offered = await readUntil(
    () => browser.read("JSON.stringify(Boolean(window.__shareCardFaults))"),
    Boolean,
    PLAYABLE_WAIT_MS,
  );
  const cards = offered ? browser.read(SHARE_CARD_FAULTS) : null;
  extraScreenshot("share-cards");
  browser.run(["open", game]);
  await waitFor(browser, (seen) => seen.playable, PLAYABLE_WAIT_MS);
  return { cards, faulty: (cards ?? []).filter(({ faults }) => faults.length > 0) };
}

const SHARE_CARD_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  {
    name: "share-cards",
    play: readShareCardFaults,
    watchMs: 0,
    verify: ({ played }) => {
      if (!played.cards?.length) return failed("the share cards page laid out no card", played);
      if (played.faulty.length > 0)
        return failed(
          `text spills or is drawn over other text on ${played.faulty.map(({ card }) => card).join(", ")}`,
          played,
        );
      return completed(played);
    },
  },
];

const LAB_SEASON_BOARD = "/lab/app/season-running/season?field=20";
const RIVAL_ROW = "button[data-board-row]:not([data-own])";
const PLAYER_KEY_PATH = /^\/p\/(?!0x)[0-9a-z]{1,49}$/;
const RIVAL_ROW_CENTRE = `JSON.stringify((() => {
  const row = document.querySelector(${JSON.stringify(RIVAL_ROW)});
  if (!row || row.querySelector("[aria-busy]")) return null;
  row.scrollIntoView({ block: "center" });
  const box = row.getBoundingClientRect();
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2), text: row.textContent };
})())`;
const PLAYER_PAGE_SHOWN = `JSON.stringify((() => {
  const name = document.querySelector("[data-player-name]")?.textContent.trim();
  const open = location.pathname.startsWith("/p/") && !document.querySelector('[data-state-card="not-found"]');
  return open && name ? { path: location.pathname, name } : null;
})())`;

async function openARivalsPage({ browser, extraScreenshot }) {
  const game = browser.read("JSON.stringify(location.href)");
  browser.run(["open", `${new URL(game).origin}${LAB_SEASON_BOARD}`]);
  const row = await readUntil(() => browser.read(RIVAL_ROW_CENTRE), Boolean, PLAYABLE_WAIT_MS);
  if (row) browser.run(["batch", `mouse move ${row.x} ${row.y}`, "mouse down", "mouse up"]);
  const page = row ? await readUntil(() => browser.read(PLAYER_PAGE_SHOWN), Boolean, PLAYABLE_WAIT_MS) : null;
  const path = browser.read("JSON.stringify(location.pathname)");
  const shot = extraScreenshot("player-page");
  browser.run(["open", game]);
  await waitFor(browser, (seen) => seen.playable, PLAYABLE_WAIT_MS);
  return { row: row?.text ?? null, page, path, shot };
}

const PLAYER_PAGE_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  {
    name: "player-page",
    play: openARivalsPage,
    watchMs: 0,
    verify: ({ played }) => {
      if (!played.row) return failed("the Season board drew no rival's row", played);
      if (!played.page) return failed("a rival's row opened no player's page", played);
      if (!played.row.includes(played.page.name))
        return failed(`the player's page names ${played.page.name}, not the player on the row`, played);
      if (!PLAYER_KEY_PATH.test(played.path))
        return failed(`the player's page address ${played.path} is not a base-36 key short of an address`, played);
      return completed(played);
    },
  },
];

const hudParts = (layout) => Object.keys(layout?.parts ?? {});
const opensAPartBeyond = (before) => (layout) => hudParts(layout).some((part) => !before.includes(part));
const hudPartsAtRest = (browser) => readUntilStill(() => hudParts(browser.hudLayout()), SHEET_WAIT_MS);
const hudWithANewPart = (browser, before) =>
  readUntil(() => browser.hudLayout(), opensAPartBeyond(before), SHEET_WAIT_MS);

const HUD_SHEET_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  ...HUD_SHEETS.map(([name, open]) => ({
    name: `sheet-${name}`,
    watchMs: 0,
    play: async ({ browser, extraScreenshot }) => {
      browser.press("Escape");
      const before = await hudPartsAtRest(browser);
      open(browser);
      return { before, layout: await hudWithANewPart(browser, before), shot: extraScreenshot(name) };
    },
    verify: ({ played }) =>
      opensAPartBeyond(played.before)(played.layout)
        ? judgeHudLayout(played.layout)
        : failed(`the ${name} sheet did not open`, played),
  })),
];

const HUD_DEVICE_STEPS = [
  { name: "map", play: readTheMapShare, watchMs: 3_000, verify: mapShareRead },
  {
    name: "army",
    play: async (context) => ({ ...(await pickTheSpireArmy(context)), ...readTheMapShare(context) }),
    watchMs: 1_500,
    verify: (context) => (context.played.army ? mapShareRead(context) : blocked("no army picked", context.played)),
  },
  {
    name: "army-panel",
    play: async ({ browser }) => ({ panel: await openThePickedArmysPanel(browser), ...readTheMapShare({ browser }) }),
    watchMs: 0,
    verify: (context) => (context.played.panel ? mapShareRead(context) : blocked("no army panel", context.played)),
  },
  {
    name: "site-card",
    play: async ({ browser }) => ({ ...(await openASiteCard(browser)), ...readTheMapShare({ browser }) }),
    watchMs: 0,
    verify: (context) => (context.played.card ? mapShareRead(context) : blocked("no site card", context.played)),
  },
  {
    name: "chat",
    play: async ({ browser }) => {
      browser.press("Escape");
      const before = await hudPartsAtRest(browser);
      await openPlace(browser, HUD_WORDS.chat);
      await hudWithANewPart(browser, before);
      return readTheMapShare({ browser });
    },
    watchMs: 0,
    verify: mapShareRead,
  },
  {
    name: "menu",
    play: async ({ browser }) => {
      const before = hudParts(browser.hudLayout());
      if (onADesktop()) await openPlace(browser, HUD_WORDS.settings);
      else browser.tapPlace(HUD_WORDS.menu);
      await hudWithANewPart(browser, before);
      return readTheMapShare({ browser });
    },
    watchMs: 0,
    verify: mapShareRead,
  },
];

function readTheMapShare({ browser }) {
  return { share: browser.mapShare() };
}

/** The share read, and the map keeping at least MAP_LEAST_SHARE of the page. */
function mapShareRead({ played }) {
  if (!played.share?.canvas) return blocked("the map's canvas is not on the page", played);
  if (played.share.map < MAP_LEAST_SHARE)
    return failed(`the map shows ${played.share.map}% of the page, under ${MAP_LEAST_SHARE}%`, played);
  return completed(played);
}

/** The picked army's panel: its sheet, opened by its own details button (a phone's picked army, a desktop's row). */
async function openThePickedArmysPanel(browser) {
  const open = browser.read(ARMY_SHEET_NAME);
  if (open) return open;
  const picked = browser.read(PICKED_ARMY_NAME);
  const details = picked && browser.read(buttonLabelled(`^${exactly(picked)}(: details)?$`));
  if (!details) return null;
  browser.tap(details.offset);
  return readUntil(() => browser.read(ARMY_SHEET_NAME), Boolean, SHEET_WAIT_MS);
}

/**
 * Taps the tiles round the picked army until one opens a map card (the sites game's Well or Shrine, else the card of
 * the tile tapped), re-picking the army between taps; the cards each tap opened are kept.
 */
async function openASiteCard(browser) {
  browser.press("Escape");
  const offered = [];
  for (const [dx, dy] of NEIGHBOUR_RING) {
    // A dock with no button for the army (folded under another surface) leaves the card unreached, never a failure.
    if (!browser.observe().selection?.army) await pickTheSpireArmy({ browser }).catch(() => null);
    const armyAt = armyOnScreen(browser, browser.observe().selection?.army?.id);
    if (!armyAt) return { card: null, offered };
    browser.tap([armyAt[0] + dx, armyAt[1] + dy]);
    const sheet = await readUntil(
      () => browser.read(SHEET_NAME),
      (name) => name !== null,
      SHEET_WAIT_MS,
    );
    offered.push(sheet);
    if (sheet !== null && sheet !== browser.read(ARMY_SHEET_NAME)) return { card: sheet, offered };
    if (sheet !== null) browser.press("Escape");
  }
  return { card: null, offered };
}

const LAB_VEIL_STEPS = [
  ...LAB_SPIRE_STEPS,
  {
    name: "veil-look",
    watchMs: 1500,
    play: async ({ browser }) => {
      const armyId = browser.observe().selection?.army?.id ?? null;
      const terrain = await readUntil(
        () => browser.read("JSON.stringify(window.__eternumMapSelection?.etherealTerrain ?? [])"),
        (pages) => pages.some((page) => page.depth === 1 && page.instances > 0),
        SPIRE_WAIT_MS,
      );
      for (let i = 0; i < ESCAPES_TO_DESELECT; i++) browser.press("Escape");
      if (!onADesktop()) {
        await zoomTheMap(browser, 100, 4);
      }
      const subjects = browser.read(`JSON.stringify((() => {
        const framed = element => {
          if (!element) return false;
          const rect = element.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0 && rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight;
        };
        return {
          army: framed(document.querySelector('.mp-at[data-key="army:${armyId}"] .mp-token')),
          spire: [...document.querySelectorAll('.mp-at[data-key^="spire:"] .mp-token')].some(framed),
          alternateLayer: window.__eternumMapSelection?.layer,
        };
      })())`);
      return { terrain, subjects, look: VEIL };
    },
    verify: ({ played }) => {
      const { terrain, subjects } = played;
      if (!subjects.army || !subjects.spire || subjects.alternateLayer !== false)
        return failed(`The ${VEIL} does not frame both the army and its Spire`, played);
      const rendered = terrain.filter((page) => page.depth === 1 && page.instances > 0);
      if (!rendered.length || rendered.some((page) => !page.layerGround))
        return failed(`The ${VEIL}'s terrain does not render the layers' ground`, played);
      return completed(played);
    },
  },
];

const SPIRE_STATE = `JSON.stringify({
  sheet: document.querySelector("[data-kit-sheet]")?.getAttribute("aria-label") ?? null,
  depths: [...document.querySelectorAll("[data-spire-depths] .ui-row")].map((row) => ({
    depth: row.querySelector(".ui-row__title")?.textContent ?? null,
    line: row.querySelector(".ui-row__detail")?.textContent ?? null,
    button: row.querySelector("button")?.textContent ?? null,
    enabled: row.querySelector("button")?.disabled === false,
  })),
  commitment: document.querySelector("[data-spire-commitment]")?.textContent ?? null,
  text: document.querySelector("[data-kit-sheet]")?.innerText.replace(/\\s+/g, " ").trim() ?? null,
  army: window.__eternumMapSelection?.army ?? null,
  sent: (window.__labChain?.sent ?? []).map(({ hash, command }) => ({ hash, ...command })),
})`;

// Whether a button named Spire is on the page: the army's panel's way to its spire's card.
const SPIRE_BUTTON = `JSON.stringify([...document.querySelectorAll("button")].some((button) => button.textContent.trim() === "Spire"))`;

/** What selecting the army shows: the open card, if any, and whether Spire is offered. */
async function readTheArmyPanel({ browser }) {
  return readUntil(
    () => ({ state: browser.read(SPIRE_STATE), spireButton: browser.read(SPIRE_BUTTON) }),
    (shown) => shown.spireButton || shown.state.sheet === "Spire",
    SHEET_WAIT_MS,
  );
}

/**
 * The army selected beside its spire shows its own panel, not the spire's card, and offers Spire (owner, 2026-10-28:
 * tapping a tile with his army on it selects the army, whatever site is under it).
 */
function armyPanelOffersSpire({ played }) {
  if (played.state.sheet === "Spire") return failed("selecting the army opened the spire's card", played);
  return played.spireButton ? completed(played) : failed("the army's panel offers no Spire", played);
}

/** Presses Spire on the army's panel, the deliberate way to its spire's card. */
async function pressSpire({ browser }) {
  browser.click("Spire");
  const state = await readUntil(
    () => browser.read(SPIRE_STATE),
    (shown) => shown.sheet === "Spire",
    SPIRE_WAIT_MS,
  );
  return { spire: "Spire", state };
}

async function tapAroundTheArmyForTheSpire(browser) {
  const armyAt = armyOnScreen(browser, browser.observe().selection?.army?.id) ?? [0, 0];
  const scanned = [];
  for (const [dx, dy] of NEIGHBOUR_RING) {
    const offset = [armyAt[0] + dx, armyAt[1] + dy];
    browser.tap(offset);
    const state = await readUntil(
      () => browser.read(SPIRE_STATE),
      (shown) => shown.sheet !== null,
      SHEET_WAIT_MS,
    );
    scanned.push({ offset, tip: state.sheet });
    if (state.sheet === "Spire") return { spire: offset, scanned, state };
    if (state.sheet !== null) browser.press("Escape");
    if (!browser.observe().selection?.army) await focusTheArmyFromItsDock(browser);
  }
  return { spire: null, scanned };
}

function spireCardOffersDepths({ played, seen }) {
  const shown = { ...played.state, pressed: seen.pressed };
  if (shown.sheet !== "Spire") return failed(`Spire opened ${shown.sheet ?? "no card"}, not the spire's`, shown);
  if (!shown.army) return failed("Spire dropped the army", shown);
  const offered = shown.depths.map(({ depth, line, button, enabled }) => `${depth}|${line}|${button}|${enabled}`);
  const expected = [`${VEIL}|null|Enter|true`];
  if (JSON.stringify(offered) !== JSON.stringify(expected))
    return failed(`the card offers ${offered.join(", ")}`, shown);
  if (!/^.+ stays until the day ends \(.+\)$/.test(shown.commitment ?? ""))
    return failed("the card does not say what entering commits the army to", shown);
  return completed(shown);
}

function enterLayer(label) {
  return async ({ browser }) => {
    const before = browser.read(SPIRE_STATE);
    browser.click(`Enter ${label}`);
    const moved = (shown) => shown.sent.length > before.sent.length && shown.army?.hex.row !== before.army?.hex.row;
    const after = await readUntil(() => browser.read(SPIRE_STATE), moved, ORDER_OUTCOME_WAIT_MS);
    const framed = (camera) => camera !== null && hexesApart(camera, after.army.hex) <= FRAMED_WITHIN_HEXES;
    const camera = await readUntil(() => browser.read(MAP_CAMERA), framed, SPIRE_WAIT_MS);
    return { before, after, camera };
  };
}

/** Where the map's camera looks, as the page reports it. */
function armyEnteredTheVeil({ played }) {
  const { before, after } = played;
  const command = after.sent.at(-1);
  if (after.sent.length !== before.sent.length + 1 || command?.kind !== "EnterDepth")
    return failed("Enter sent no EnterDepth command", { before, after });
  if (Number(command.fields.explorer_id) !== before.army?.id || command.fields.depth !== "1")
    return failed(`EnterDepth was sent for ${JSON.stringify(command.fields)}`, { before, after });
  if (after.army?.hex.col !== before.army.hex.col || after.army.hex.row - before.army.hex.row !== 100)
    return failed(`the army did not land in the ${VEIL}`, { before, after });
  if (played.camera === null || hexesApart(played.camera, after.army.hex) > FRAMED_WITHIN_HEXES)
    return failed(`the view did not switch to the army in the ${VEIL}`, { before, after, camera: played.camera });
  if (after.army?.id !== before.army.id)
    return failed(`the army is no longer selected in the ${VEIL}`, { before, after });
  return completed({ command, before: before.army, after: after.army, camera: played.camera });
}

/**
 * A double-click goes inside only what has an inside (the lab's camp game: the spire's army beside a Troll's camp). The
 * camp's tile leaves the map as it was, and the spire's switches the view into the Ethereal layer below it (owner,
 * 2026-11-04: "I shouldnt be able to double click a beast", "(no local mode for beasts)", "double clicking the spire
 * should make me enter the ethereal layer"). A desktop finds each tile by its order's hover.
 */
const LAB_DOUBLE_CLICK_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "pick-army", play: pickTheSpireArmy, watchMs: 1_500, verify: spireArmyPicked },
  { name: "double-click-camp", play: doubleClickTheTileOffering("Attack"), watchMs: 0, verify: leftTheMapAsItWas },
  {
    name: "double-click-spire",
    play: doubleClickTheTileOffering(wordAt("spire.order")),
    watchMs: 0,
    verify: viewWentIntoTheEtherealBelow,
  },
];

/** Finds the tile beside the army whose hover offers `verb`, then double-clicks it, reading the camera either side. */
function doubleClickTheTileOffering(verb) {
  return async ({ browser }) => {
    const army = browser.observe().selection?.army ?? null;
    const { target, scanned } = await findOrderTile(browser, [verb], armyOnScreen(browser, army?.id) ?? [0, 0]);
    if (!target) return { verb, tile: null, scanned };
    const before = browser.read(MAP_CAMERA);
    browser.doubleClick(target.offset);
    const moved = (camera) => hexesApart(camera, before) > 1;
    await readUntil(() => browser.read(MAP_CAMERA), moved, DOUBLE_CLICK_WAIT_MS);
    return { verb, tile: target.offset, army: army?.hex ?? null, before, after: await cameraAtRest(browser) };
  };
}

/** The double-clicked camp opened no view of its own: the map is still the scene, its camera where it was. */
function leftTheMapAsItWas({ played, seen }) {
  if (!played.tile) return failed(`no tile beside the army offers ${played.verb}`, played);
  const scene = inScene("map")({ seen });
  if (scene.status !== "completed") return failed(`a double-click on the camp left the map: ${scene.reason}`, played);
  if (played.after === null || hexesApart(played.after, played.before) > 1)
    return failed("a double-click on the camp moved the camera", played);
  return completed(played);
}

/** The double-clicked spire switched the view into Ethereal I straight below it, on the map, a region down. */
function viewWentIntoTheEtherealBelow({ played, seen }) {
  if (!played.tile) return failed(`no tile beside the army offers ${played.verb}`, played);
  const scene = inScene("map")({ seen });
  if (scene.status !== "completed") return failed(`a double-click on the spire left the map: ${scene.reason}`, played);
  // The spire stands beside the army; Ethereal I is one region of Frontier's hundred rows below it.
  const below = { col: played.army.col, row: played.army.row + 100 };
  if (played.after === null || hexesApart(played.after, below) > FRAMED_WITHIN_HEXES)
    return failed(`the camera looks at ${JSON.stringify(played.after)}, not Veil below the spire`, played);
  return completed(played);
}

const LAB_LAYERS_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "into-ethereal-ii", play: chooseLayer(HOLLOW), watchMs: 0, verify: cameraInLayer(2) },
  { name: "back-to-world", play: chooseLayer(sharedWords.layerNames[0]), watchMs: 0, verify: cameraInLayer(0) },
  { name: "ethereal-ii-again", play: chooseLayer(HOLLOW), watchMs: 0, verify: cameraInLayer(2) },
  { name: "open-realm", play: goTo("Realm", "hex"), watchMs: 3_000, verify: inScene("hex") },
  { name: "open-map", play: goTo("Map", "map"), watchMs: 3_000, verify: inScene("map") },
];

/** Opens the list of views, reads its choices and the switch's word, chooses `word`, and reads where the camera goes. */
function chooseLayer(word) {
  return async ({ browser }) => {
    const before = browser.read(MAP_CAMERA);
    openThePlaceMenu(browser);
    const choices = word === sharedWords.layerNames[0] ? null : browser.viewChoices();
    browser.clickTab(word);
    const moved = (camera) => camera !== null && hexesApart(camera, before) > FRAMED_WITHIN_HEXES;
    await readUntil(() => browser.read(MAP_CAMERA), moved, SPIRE_WAIT_MS);
    // The dive passes through the spire on its way: the camera counts once it has come to rest.
    const after = await cameraAtRest(browser);
    return { word, choices, before, after, switchWord: browser.read(VIEW_SWITCH_WORD) };
  };
}

/** The camera's tile once two reads a dive's frame apart agree, within SPIRE_WAIT_MS. */
function cameraAtRest(browser) {
  return readUntilStill(() => browser.read(MAP_CAMERA), SPIRE_WAIT_MS, {
    same: sameCameraHex,
    everyMs: LIST_SETTLE_MS,
  });
}

/** What the switch that opens the views says: the view shown. */
const VIEW_SWITCH_WORD = `JSON.stringify(document.querySelector('[data-place-switch]')?.dataset.place ?? document.querySelector('[data-surface-deep-switch] [role="tab"][aria-selected="true"]')?.textContent.trim() ?? null)`;

const LAB_LAYERS = sharedWords.layerNames.slice(1);
const REGION_ROWS = 100;

const VEIL_WATER_STEPS = [
  ...LAB_SPIRE_STEPS,
  { name: "water-close", play: zoomCloser(1), watchMs: 1_500, verify: inScene("map") },
];

const LAYER_LOOK_STEPS = [
  { name: "surface-play", watchMs: 3_000, verify: inScene("map") },
  { name: "surface-close", play: zoomCloser(1), watchMs: 1_500, verify: inScene("map") },
  ...LAB_LAYERS.flatMap((word, index) => [
    {
      name: `${word.toLowerCase()}-play`,
      play: backOutThen(chooseLayer(word)),
      watchMs: 3_000,
      verify: cameraInLayer(index + 1),
    },
    { name: `${word.toLowerCase()}-close`, play: zoomCloser(1), watchMs: 1_500, verify: inScene("map") },
  ]),
];

const REGION_EDGE_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "select-army", play: selectTheReadiestArmy, watchMs: 1_500, verify: armySelected },
  { name: "edge-wide", play: zoomCloser(-1), watchMs: 2_000, verify: inScene("map") },
];

const DEEP_LOOK_STEPS = [
  {
    name: "deep-play",
    play: chooseLayer(sharedWords.layerNames[3]),
    watchMs: 3_000,
    verify: switchSays(sharedWords.layerNames[3]),
  },
  { name: "deep-edge", play: zoomCloser(-2), watchMs: 2_000, verify: inScene("map") },
  { name: "deep-close", play: zoomCloser(3), watchMs: 1_500, verify: inScene("map") },
];

function switchSays(word) {
  return ({ played, seen }) => {
    const scene = inScene("map")({ seen });
    if (scene.status !== "completed") return scene;
    return played.switchWord === word
      ? completed(played)
      : failed(`the switch says ${played.switchWord}, not ${word}`, played);
  };
}

const CLOSER_NOTCHES = 4;

function zoomCloser(direction) {
  return async ({ browser }) => {
    await zoomTheMap(browser, -100 * direction, CLOSER_NOTCHES);
    return { distance: browser.observe().worldmapDistance };
  };
}

function backOutThen(play) {
  return async (context) => {
    await zoomCloser(-1)(context);
    return play(context);
  };
}

function cameraInLayer(layer) {
  return ({ played, seen }) => {
    const scene = inScene("map")({ seen });
    if (scene.status !== "completed") return failed(`choosing ${played.word} left the map: ${scene.reason}`, played);
    const { before, after } = played;
    if (before === null || after === null) return failed("the camera was not read", played);
    if (played.choices !== null) {
      const words = played.choices.map((choice) => choice.word);
      if (JSON.stringify(words) !== JSON.stringify(LAB_LAYERS))
        return failed(`the views listed are ${JSON.stringify(words)}, not ${JSON.stringify(LAB_LAYERS)}`, played);
      const expectedChecked = Math.floor(before.row / REGION_ROWS) % 4 === 0 ? 0 : 1;
      if (played.choices.filter((choice) => choice.shown).length !== expectedChecked)
        return failed("the list did not check the active depth", played);
    }
    const rows = after.row - before.row;
    if (after.col !== before.col || rows % REGION_ROWS !== 0 || Math.floor(after.row / REGION_ROWS) % 4 !== layer)
      return failed(
        `the camera went ${JSON.stringify(before)} to ${JSON.stringify(after)}, not ${played.word}'s same spot`,
        played,
      );
    if (played.switchWord !== played.word)
      return failed(`the switch says ${played.switchWord}, not ${played.word}`, played);
    return completed(played);
  };
}

/** A list opens, and a choice closes it, in this long. */
const LIST_SETTLE_MS = 400;

/** How long a double-click's view takes to settle: a camera move, or nothing at all. */
const DOUBLE_CLICK_WAIT_MS = 2_000;

const SPIRE_WAIT_MS = 5_000;

/** The board's buildings draw within this long, after the realm's scene holds. */
const BOARD_DRAW_MS = 10_000;
/** A tap's card opens in this long. */
const TAP_WAIT_MS = 700;
/** The fewest buildings a sweep must find for its taps to count: the lab's realms each have eight and a castle. */
const BUILDINGS_FOUND = 4;
/** The buildings each lab realm's board lays out: eight and the castle (visit-scenario.ts, painted-buildings-scenario.ts). */
const LAB_BOARD_BUILDINGS = 9;
/** The lab visit's two realms (visit-scenario.ts): the player's own, and the neighbour's the Season's board visits. */
const LAB_HOME_REALM = 7;
const LAB_NEIGHBOUR_REALM = 8;

/**
 * A neighbour's realm visited from the Season's board (/lab/game?scenario=visit), left, and visited and left again
 * (owner, 28 October 2026: "when i'm visiting the selected panel doesnt match the actual building (hover is right) -
 * also I shouldnt be able to click on the open tiles", then "and clicking leave does that": the player's own board
 * drawn with no building models, its realm panel half off the screen). Each arrival reads which realm the board draws,
 * every building it lays out with its model attached, shown and loaded, and every HUD panel inside the screen. Each
 * board is swept, each point hovered then tapped: on a visit a building's card names what its hover named and orders
 * nothing, an open plot opens nothing, and nothing is signed; at home each building's card names its hover's building
 * and an open plot opens Build.
 */
const LAB_VISIT_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "visit", play: visitTheNeighbour, watchMs: 0, verify: visitingTheirRealm },
  { name: "visit-plots", play: sweepTheBoard, watchMs: 0, verify: aVisitReadsEachBuilding },
  { name: "leave", play: leaveTheVisit, watchMs: 0, verify: homeAgain },
  { name: "home-plots", play: sweepTheBoard, watchMs: 0, verify: eachCardIsItsHover },
  { name: "visit-again", play: visitTheNeighbour, watchMs: 0, verify: visitingTheirRealm },
  { name: "visit-again-plots", play: sweepTheBoard, watchMs: 0, verify: aVisitReadsEachBuilding },
  { name: "leave-again", play: leaveTheVisit, watchMs: 0, verify: homeAgain },
];

/**
 * A game left for the app and entered again draws its map's labels as it did on entry (owner, 2026-11-03, on a phone:
 * "when I leave game and reenter it I dont have the labels"). Leaving keeps the game booted for a return while its page
 * unmounts, the label layer with it; the return mounts a new layer, which must show the labels and plates read on entry.
 * The lab's spire game opens on the home page; the player enters by the card's Resume, leaves by the browser's Back and
 * then by the HUD's own way out, and comes back by Resume each time.
 */
function labReenterSteps() {
  let onEntry = null;
  const enter = async (context) => {
    const played = await resumeFromTheHomeCard(context);
    onEntry = played.labels;
    return played;
  };
  const resume = async (context) => ({ ...(await resumeFromTheHomeCard(context)), onEntry });
  return [
    { name: "enter", play: enter, watchMs: 0, verify: labelsDrawn },
    { name: "back", play: leaveByBack, watchMs: 0, verify: onTheAppPage },
    { name: "resume", play: resume, watchMs: 0, verify: labelsAsOnEntry },
    { name: "leave", play: leaveByTheHud, watchMs: 0, verify: onTheAppPage },
    { name: "resume-again", play: resume, watchMs: 0, verify: labelsAsOnEntry },
  ];
}

function labCosmeticsSteps() {
  return [
    { name: "enter", ...resumeWithSkin("wonder", "wonder") },
    {
      name: "equip-base",
      play: equipOnTheCosmeticsPage("base", wordAt("cosmetics.equip"), '[data-skin="base"]'),
      watchMs: 0,
      verify: wornOnTheCosmeticsPage,
    },
    { name: "resume-wearing-base", ...resumeWithSkin("base", "realm") },
    {
      name: "use-auto",
      play: equipOnTheCosmeticsPage("base", wordAt("cosmetics.useAuto"), '[data-skin="wonder"]'),
      watchMs: 0,
      verify: wornOnTheCosmeticsPage,
    },
    { name: "resume-wearing-the-wonder", ...resumeWithSkin("wonder", "wonder") },
  ];
}

const SKIN_WAIT_MS = 30_000;
const REALM_APPEARANCE = `JSON.stringify({
  model: window.__eternumMapSelection?.drawnRealmSkin?.(${LAB_HOME_REALM}) ?? null,
  mark: document.querySelector(".frontier-place-switch__realm [data-icon]")?.getAttribute("data-icon") ?? null,
})`;
const wornSkin = (cards) =>
  `JSON.stringify(document.querySelector(${JSON.stringify(`${cards} [data-standing="equipped"]`)}) !== null)`;

const resumeWithSkin = (family, icon) => {
  const matches = (appearance) => appearance?.model === family && appearance.mark?.startsWith(`${icon}-`);
  return {
    play: async (context) => ({
      ...(await resumeFromTheHomeCard(context)),
      appearance: await readUntil(() => context.browser.read(REALM_APPEARANCE), matches, SKIN_WAIT_MS),
    }),
    watchMs: 0,
    verify: ({ played }) =>
      played.onMap && matches(played.appearance)
        ? completed(played.appearance)
        : failed(`the game did not draw the ${family} realm model and mark`, played),
  };
};

const openTheCosmeticsPage = async (browser) => {
  if (onADesktop()) {
    browser.run(["find", "role", "link", "click", "--name", wordAt("cosmetics.title"), "--exact"]);
    return;
  }
  browser.run(["find", "role", "link", "click", "--name", wordAt("app.you"), "--exact"]);
  const open = await readUntil(() => browser.read(buttonNamed(wordAt("cosmetics.open"))), Boolean, SHEET_WAIT_MS);
  if (open) browser.click(wordAt("cosmetics.open"));
};

const equipOnTheCosmeticsPage =
  (skin, word, wornCards) =>
  async ({ browser, owner }) => {
    const left = await leaveByBack({ browser, owner });
    await openTheCosmeticsPage(browser);
    const card = await readUntil(
      () => browser.read(`JSON.stringify(document.querySelector('[data-skin="${skin}"]') !== null)`),
      Boolean,
      SKIN_WAIT_MS,
    );
    if (!card) return { left, missing: `the Cosmetics page shows no ${skin} skin` };
    browser.run(["click", `[data-skin="${skin}"]`]);
    const offered = await readUntil(() => browser.read(buttonNamed(word)), Boolean, SHEET_WAIT_MS);
    if (!offered) return { left, missing: `the ${skin} skin offers no ${word}` };
    browser.click(word);
    const worn = await readUntil(() => browser.read(wornSkin(wornCards)), Boolean, SKIN_WAIT_MS);
    browser.run(["find", "role", "link", "click", "--name", wordAt("app.play"), "--exact"]);
    return { left, pressed: word, wornCards, worn };
  };

const EQUIP_WAIT_MS = 120_000;
const EQUIP_MARKS = `JSON.stringify(Object.fromEntries(performance.getEntriesByType("mark").filter((mark) => mark.name.startsWith("equip:")).map((mark) => [mark.name.slice(6), Math.round(mark.startTime)])))`;
const CLEAR_EQUIP_MARKS = `performance.getEntriesByType("mark").filter((mark) => mark.name.startsWith("equip:")).forEach((mark) => performance.clearMarks(mark.name))`;
const UNWORN_OWNED_SKINS = `JSON.stringify(document.querySelector('.cosmetics__card[data-equipped]') === null ? [] : [...document.querySelectorAll('.cosmetics__card[data-standing="owned"]:not([data-equipped])')].map((card) => card.dataset.skin).sort((a, b) => (b === "base") - (a === "base")))`;
const wornCard = (skin) => `document.querySelector('[data-skin="${skin}"][data-equipped="true"]') !== null`;

function cosmeticsEquipSteps() {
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

const SEAL_CODE_STATE = `JSON.stringify(document.querySelector("[data-seal-code]")?.dataset.sealCode ?? null)`;
const SEAL_CODE_FIELD = '[data-seal-code="open"] input';

async function applySealCode({ browser }) {
  browser.run(["eval", "location.assign('/shop')"]);
  const state = await readUntil(() => browser.read(SEAL_CODE_STATE), Boolean, SKIN_WAIT_MS);
  if (state === "held") return { held: true, already: true };
  if (state !== "open") return { missing: "the Shop shows no Ancient Seal code box" };
  const codeFile = process.env.PERF_SEAL_CODE_FILE;
  if (!codeFile) return { missing: "PERF_SEAL_CODE_FILE names no code to apply" };
  const [code] = JSON.parse(readFileSync(codeFile, "utf8")).codes;
  browser.run(["fill", SEAL_CODE_FIELD, code]);
  browser.run([
    "eval",
    `window.__playtest?.watch("seal-held", ${JSON.stringify(`document.querySelector('[data-seal-code="held"]') !== null`)})`,
  ]);
  const pressedAt = Math.round(browser.read("JSON.stringify(performance.now())"));
  browser.click(wordAt("sealCode.redeem"));
  const held =
    (await readUntil(
      () => browser.read(SEAL_CODE_STATE),
      (shown) => shown === "held",
      EQUIP_WAIT_MS,
    )) === "held";
  if (!held) browser.run(["fill", SEAL_CODE_FIELD, ""]);
  const heldAt = browser.read(`JSON.stringify(window.__playtest?.seenAt("seal-held") ?? null)`);
  return { held, pressToHeldMs: heldAt === null ? null : heldAt - pressedAt };
}

function sealHeld({ played }) {
  if (played.missing) return failed(played.missing, played);
  if (!played.held) return failed("the applied Ancient Seal code never showed held", played);
  return completed(played.already ? { already: true } : { pressToHeldMs: played.pressToHeldMs });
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

function wornOnTheCosmeticsPage({ played }) {
  if (played.missing) return failed(played.missing, played);
  if (!played.worn) return failed(`no ${played.wornCards} card shows equipped after ${played.pressed}`, played);
  return completed({ pressed: played.pressed, worn: played.wornCards });
}

const LABELS_WAIT_MS = 15_000;
const EXIT_WAIT_MS = 10_000;
/**
 * What the map's label layer shows, or null with no layer mounted: its size, the scenes' labels drawn in it (each one's
 * words), and the plates' nodes while their box has a size (the plates fill the layer, so an unsized layer clips them).
 */
const MAP_LABELS = `JSON.stringify((() => {
  const layer = document.getElementById("labelrenderer");
  if (!layer) return null;
  const plates = layer.querySelector('[data-role="map-plates"]');
  const labels = [...layer.children].filter((each) => each !== plates && each.style.display !== "none");
  const box = plates?.getBoundingClientRect();
  return {
    layer: [layer.offsetWidth, layer.offsetHeight],
    labels: labels.length,
    words: labels.map((each) => each.innerText.trim()).filter(Boolean),
    plates: box && box.width > 0 && box.height > 0 ? plates.querySelectorAll("*").length : 0,
  };
})())`;

function labelsDrawn({ seen, played }) {
  if (!played.onMap) return inScene("map")({ seen });
  if (!played.labels?.labels) return failed("the map drew no labels on entry", played);
  return completed(played.labels);
}

/**
 * The HUD's way out of the game on a phone: Menu, then Exit. A desktop's is Settings' Leave game, which loads the page
 * afresh: the lab's game lives in the tab and does not come back from that, so a desktop leaves by Back again.
 */
async function leaveByTheHud({ browser, owner }) {
  if (onADesktop()) return leaveByBack({ browser, owner });
  browser.click("Menu");
  const exit = await readUntil(() => browser.read(buttonNamed("Exit")), Boolean, SHEET_WAIT_MS);
  if (!exit) return { missing: "Menu showed no Exit" };
  browser.click("Exit");
  return { by: "Menu, Exit", ...(await theHomePage(browser, owner)) };
}

/** One press of the browser's Back, which leaves the map for the home page the game was entered from. */
async function leaveByBack({ browser, owner }) {
  browser.run(["back"]);
  return { by: "Back", ...(await theHomePage(browser, owner)) };
}

async function theHomePage(browser, owner) {
  const path = await readUntil(
    () => browser.read("JSON.stringify(location.pathname)"),
    (at) => at === "/",
    EXIT_WAIT_MS,
    { pause: owner.sleep },
  );
  return { path, labels: browser.read(MAP_LABELS) };
}

function onTheAppPage({ played }) {
  if (played.missing) return failed(played.missing, played);
  if (played.path !== "/") return failed(`${played.by} left for ${played.path}, not the home page`, played);
  if (played.labels !== null) return failed("the game's label layer stays mounted on the home page", played);
  return completed({ by: played.by, path: played.path });
}

/** The home card's Resume, as a player returns, then the map and its labels once they are drawn. */
async function resumeFromTheHomeCard({ browser, owner }) {
  const entry = await findHomeCardEntry(browser, owner, SHEET_WAIT_MS * 6, {
    card: LAB_FROM_HOME.card,
    game: LAB_FROM_HOME,
  });
  browser.run(["click", ENTRY_BUTTON]);
  const onMap = await arrives(browser, "Map", "map");
  const labels = await readUntil(
    () => browser.read(MAP_LABELS),
    (shown) => shown?.labels > 0,
    LABELS_WAIT_MS,
  );
  return { entry: entry.entry, onMap, labels };
}

/** Back on the map, every label read on entry is drawn again, and the plates too when there were some. */
function labelsAsOnEntry({ seen, played }) {
  const { onEntry, labels } = played;
  if (!played.onMap) return inScene("map")({ seen });
  if (!onEntry) return blocked("no labels were read on entry to compare with", played);
  if (!labels?.labels) return failed(`the map drew no labels after Resume (${onEntry.labels} on entry)`, played);
  const missing = onEntry.words.filter((word) => !labels.words.includes(word));
  if (missing.length) return failed(`labels drawn on entry are missing after Resume: ${missing.join(", ")}`, played);
  if (onEntry.plates > 0 && labels.plates === 0) return failed("the map's plates are gone after Resume", played);
  return completed({ entry: played.entry, onEntry, labels });
}

const VISIT_FOOT = `JSON.stringify(document.querySelector('[role="status"][aria-label^="Visit "]')?.getAttribute("aria-label") ?? null)`;
const BOARD_HOVER = `JSON.stringify((() => {
  const label = document.querySelector('[data-label-type="hex-hover"]');
  return label ? label.dataset.buildingName : null;
})())`;
/** The card open, by its title, with its controls by their names; null with none. */
const OPEN_CARD = `JSON.stringify((() => {
  const card = document.querySelector("[data-kit-sheet]");
  if (!card) return null;
  const controls = [...card.querySelectorAll("button")].map((each) => each.getAttribute("aria-label") ?? each.textContent.trim());
  return { title: card.getAttribute("aria-label"), controls };
})())`;
const LAB_SENT = `JSON.stringify(window.__labChain?.sent.length ?? 0)`;
/**
 * What the realm's board draws, as the scene holds it (window.__gameRenderer): the realm, how many buildings its
 * layout places, and each placed building whose model is not in the scene, hidden, not grown in, or holds no geometry.
 */
const BOARD_MODELS = `JSON.stringify((() => {
  const board = window.__gameRenderer?.hexceptionScene;
  if (!board) return null;
  const shown = (model) => {
    for (let part = model; part; part = part.parent) {
      if (!part.visible) return false;
      if (part === board.scene) return true;
    }
    return false;
  };
  const loaded = (model) => {
    let vertices = 0;
    model.traverse((part) => { if (part.isMesh) vertices += part.geometry?.attributes?.position?.count ?? 0; });
    return vertices > 0;
  };
  const keys = board.buildings.map((building) => building.col + "," + building.row);
  const missing = keys.filter((key) => {
    const model = board.buildingInstances.get(key);
    return !model || !shown(model) || model.scale.y < 0.9 || !loaded(model);
  });
  return { realm: board.shownRealmId, laidOut: keys.length, missing };
})())`;

/** Resting world-space geometry against the surface actually presented under each building. */
const BOARD_GROUND_CONTACT = `JSON.stringify((() => {
  const board = window.__gameRenderer?.hexceptionScene;
  if (!board) return [];
  return board.buildings.map((building) => {
    const model = board.buildingInstances.get(building.col + "," + building.row);
    if (!model) return { category: building.category, missing: true };
    model.updateWorldMatrix(true, true);
    let base = Infinity;
    model.traverse((part) => {
      if (!part.isMesh) return;
      const positions = part.geometry.attributes.position;
      const matrix = part.matrixWorld.elements;
      for (let i = 0; i < positions.count; i++) {
        base = Math.min(base, matrix[1] * positions.getX(i) + matrix[5] * positions.getY(i) +
          matrix[9] * positions.getZ(i) + matrix[13]);
      }
    });
    const floor = board.proceduralTerrain.sampleSurface(model.position.x, model.position.z).height;
    const onScreen = model.position.clone().project(board.controls.object);
    return { category: building.category, base, floor, gap: base - floor,
      visible: model.visible && model.parent === board.scene && Math.abs(onScreen.x) < 1 && Math.abs(onScreen.y) < 1,
      path: board.modelPath(board.selectBuildingModel(building, board.tileManager.structureType())) };
  });
})())`;

const realmHeightStep = {
  name: "realm-ground-contact",
  play: async (context) => {
    await goTo("Realm", "hex")(context);
    await readUntil(
      () => context.browser.read(BOARD_MODELS),
      (board) => board && !board.missing.length,
      BOARD_DRAW_MS,
    );
    context.browser.eval("window.__playtest.wheel(100, 8).then(() => true)");
    return readUntilStill(() => context.browser.read(BOARD_GROUND_CONTACT), ZOOM_WAIT_MS);
  },
  watchMs: 0,
  verify: ({ seen, played }) => {
    const scene = inScene("hex")({ seen });
    if (scene.status !== "completed") return scene;
    const wrong = played.filter(
      (building) => !building.visible || !Number.isFinite(building.gap) || Math.abs(building.gap) > 0.001,
    );
    return played.length < 2 || wrong.length
      ? failed("every building kind must stand on the drawn floor", { wrong, buildings: played })
      : completed({ buildings: played });
  },
};
/** Each HUD panel and band shown that reaches past the screen's edge, by its name and its box. */
const HUD_OFF_SCREEN = `JSON.stringify([...document.querySelectorAll("section.ui-panel[aria-label], nav[aria-label]")]
  .filter((part) => part.checkVisibility({ visibilityProperty: true }))
  .map((part) => ({ name: part.getAttribute("aria-label"), box: part.getBoundingClientRect() }))
  .filter(({ box }) => box.width > 0 && (box.left < -1 || box.top < -1 || box.right > innerWidth + 1 || box.bottom > innerHeight + 1))
  .map(({ name, box }) => name + " at " + [box.left, box.top, box.right, box.bottom].map(Math.round).join(",")))`;

/**
 * The board's second row, the neighbour's realm (the player leads it), by Visit: its realm drawn. No place is lit on a
 * visit to read it by: a phone's place bar gives its room to Leave.
 */
async function visitTheNeighbour({ browser }) {
  const row = await visitFromTheBoard(browser, 1);
  if (!row) return { row };
  const realm = await waitFor(browser, (seen) => seen.playable && onTheBoard(seen), SCENE_WAIT_MS);
  return { row, realm, foot: browser.read(VISIT_FOOT), ...(await theBoardDrawn(browser)) };
}

const onTheBoard = (seen) => seen.scene === "hex" && seen.rendered === "hex";

/** The board once every building it lays out stands drawn, or as it stands when that never comes; and the HUD. */
async function theBoardDrawn(browser) {
  const board = await readUntil(
    () => browser.read(BOARD_MODELS),
    (shown) => shown?.laidOut && shown.missing.length === 0,
    BOARD_DRAW_MS,
  );
  return { board, offScreen: browser.read(HUD_OFF_SCREEN) };
}

function visitingTheirRealm({ played, seen }) {
  if (!played.row) return blocked("the Season's board listed no other realm to visit", played);
  if (!played.realm || !onTheBoard(seen)) return failed("the visited realm never opened", played);
  if (!played.foot) return failed("the visit's foot with Leave is not shown", played);
  return (
    boardAndHudOf(LAB_NEIGHBOUR_REALM, played) ?? completed({ row: played.row, foot: played.foot, ...played.board })
  );
}

/**
 * Why the board or the HUD is not as a player arriving on `realm` sees it: another realm drawn, fewer buildings laid out
 * than the lab's realm holds, a building drawn without its model, a panel past the screen's edge; null when it is.
 */
function boardAndHudOf(realm, { board, offScreen }) {
  if (!board) return failed("the realm's board is not drawn", { board });
  if (board.realm !== realm) return failed(`the board draws realm ${board.realm}, not realm ${realm}`, { board });
  if (board.laidOut < LAB_BOARD_BUILDINGS)
    return failed(`the board lays out ${board.laidOut} of the realm's ${LAB_BOARD_BUILDINGS} buildings`, { board });
  if (board.missing.length)
    return failed(`${board.missing.length} buildings stand without their model: ${board.missing.join(" ")}`, { board });
  if (offScreen.length) return failed(`the HUD reaches past the screen: ${offScreen.join("; ")}`, { offScreen });
  return null;
}

/**
 * Points about a plot apart over the realm's board at its default view, each hovered then tapped: what its hover named,
 * the card the tap opened (the first one kept as a still), and how many commands the game signed meanwhile. A phone's
 * sweep keeps to the rows clear of its bands.
 */
async function sweepTheBoard({ browser, extraScreenshot }) {
  const signedBefore = browser.read(LAB_SENT);
  const taps = [];
  for (const offset of boardPoints()) {
    browser.hover(offset);
    const hover = await readUntil(() => browser.read(BOARD_HOVER), Boolean, HOVER_WAIT_MS, {
      everyMs: HOVER_POLL_MS,
    });
    browser.tap(offset);
    const card = await readUntil(() => browser.read(OPEN_CARD), Boolean, TAP_WAIT_MS, { everyMs: HOVER_POLL_MS });
    if (card && !taps.some((tap) => tap.card)) extraScreenshot("first-card");
    taps.push({ offset, hover, card });
    browser.press("Escape");
  }
  return { taps, signed: browser.read(LAB_SENT) - signedBefore };
}

const boardPoints = () => {
  const across = Math.round(VIEWPORT.height * 0.155);
  const down = Math.round(VIEWPORT.height * 0.133);
  const rows = onADesktop() ? [-2, -1, 0, 1, 2] : [-1, 0, 1];
  return rows.flatMap((row) =>
    [-3, -2, -1, 0, 1, 2, 3]
      .map((column) => [column * across, row * down])
      .filter(([dx]) => Math.abs(dx) < VIEWPORT.width / 2 - 40),
  );
};

/** A card's one control on a viewer's tap: its close. */
const READ_ONLY = ["Close"];

/**
 * On a visit each building's card is the building its hover named, read as it stands: its close its one control (no
 * Research, Delete or Upgrade). An open plot opens nothing, and nothing is signed.
 */
function aVisitReadsEachBuilding({ played }) {
  const buildings = played.taps.filter(({ hover }) => hover);
  if (buildings.length < BUILDINGS_FOUND)
    return failed(`the sweep found ${buildings.length} buildings on the visited board`, played);
  const wrong = buildings.find(({ hover, card }) => card?.title !== hover);
  if (wrong)
    return failed(`a tap at ${wrong.offset} on ${wrong.hover} opened ${wrong.card?.title ?? "no card"}`, played);
  const ordering = buildings.find(({ card }) => card.controls.join() !== READ_ONLY.join());
  if (ordering)
    return failed(`the visit's ${ordering.card.title} card offers ${ordering.card.controls.join(", ")}`, played);
  const plot = played.taps.find(({ hover, card }) => !hover && card);
  if (plot) return failed(`an open plot at ${plot.offset} opened ${plot.card.title}`, played);
  if (played.signed) return failed(`the visit signed ${played.signed} commands`, played);
  return completed({ buildings: buildings.map(({ hover }) => hover), taps: played.taps.length });
}

async function leaveTheVisit({ browser }) {
  browser.click("Leave");
  const home = await arrives(browser, "Realm", "hex");
  return { home, foot: browser.read(VISIT_FOOT), ...(await theBoardDrawn(browser)) };
}

function homeAgain({ played, seen }) {
  if (!played.home) return failed("Leave did not bring the player's realm back", played);
  if (played.foot) return failed(`the visit's foot stays after Leave: ${played.foot}`, played);
  return boardAndHudOf(LAB_HOME_REALM, played) ?? { ...inScene("hex")({ seen }), ...played.board };
}

/** At home each building's card is the building its hover named, and an open plot opens Build. */
function eachCardIsItsHover({ played }) {
  const buildings = played.taps.filter(({ hover }) => hover);
  if (buildings.length < BUILDINGS_FOUND)
    return failed(`the sweep found ${buildings.length} buildings on the player's board`, played);
  const wrong = buildings.find(({ hover, card }) => card?.title !== hover);
  if (wrong)
    return failed(`a tap at ${wrong.offset} on ${wrong.hover} opened ${wrong.card?.title ?? "no card"}`, played);
  if (!played.taps.some(({ hover, card }) => !hover && card?.title === "Build"))
    return failed("no open plot opened Build", played);
  return completed({ buildings: buildings.map(({ hover }) => hover), taps: played.taps.length });
}

/** A lab game built on the spire's (src/lab/game): the merge games and the owner's army after its fight. */
const labSpireGame = (scenario) => ({ ...LAB_SPIRE, lab: scenario });
/** The spire's game before its player settled: the run opens on the home page, and its first step enters the game. */
const LAB_SETTLE = { ...labSpireGame("settle"), entersFromHome: true };
/** The spire's game opened on the home page: the run's first step enters it by the card's Resume. */
const LAB_FROM_HOME = { ...labSpireGame("from-home"), entersFromHome: true };
/** The spire's army, the one a player picks first: the fixture's SPIRE_ARMY. */
export const PICKED_ARMY = 201;
/** The lab's ally in the field beside the player's army (`fieldAlly` in `deep-scenario.ts`). */
const FIELD_ALLY_ARMY = 399;
const MERGE_WAIT_MS = 10_000;
/** Where the pointer rests between hovers: high on the map, on no army's tile. */
const POINTER_PARKED = [0, -300];
const HOVER_MARKS = `JSON.stringify({
  tip: document.querySelector('[role="tooltip"][aria-hidden="false"]')?.textContent ?? null,
  open: [...document.querySelectorAll('[data-key] [data-open="true"]')].map((plate) => plate.closest("[data-key]")?.dataset.key ?? null),
})`;

async function parkThePointer(browser) {
  browser.hover(POINTER_PARKED);
  await readUntilStill(() => browser.read(HOVER_MARKS), SHEET_WAIT_MS);
}

/** An army's tile below its token at the map's default zoom (a player run never zooms): its label point's height. */
const TOKEN_ABOVE_TILE_PX = 100;

const DEEP_SITE_NAMES = deepSites.map(({ key, name }) => ({
  name,
  key: `deep:${key}`,
  beast: DEEP_BEASTS[key].name,
}));
const HELD_SITE = DEEP_SITE_NAMES.find(({ key }) => key === "deep:altar");
const deepSiteKindsVisible = ({ drawn, rings }, size) => {
  const count = deepSiteCount(size);
  if (Object.values(drawn).reduce((total, value) => total + value, 0) !== count || rings.length !== count) return false;
  for (let ring = 0; ring <= size + 1; ring++) {
    const kinds = rings.filter((entry) => entry.ring === ring).map(({ kind }) => kind);
    if (ring === 0 && (kinds.length !== 1 || kinds[0] !== rules.DEEP_FOUNDATION)) return false;
    if (ring > 0 && ring <= size && (kinds.length !== 6 * ring || !deepSites.every(({ id }) => kinds.includes(id))))
      return false;
    if (
      ring === size + 1 &&
      (kinds.length !== 6 ||
        kinds.includes(rules.DEEP_FOUNDATION) ||
        !deepSites.slice(1).every(({ id }) => kinds.includes(id)))
    )
      return false;
  }
  return true;
};

/** One Deep site's plate, found by its name: where a press on its model lands (page px from the centre), whether its plate stands wholly in the frame, and the card open now. */
const siteState = ({ key }) => `JSON.stringify((() => {
  const sheet = document.querySelector("[data-kit-sheet]")?.getAttribute("aria-label") ?? null;
  const guard = document.querySelector('[data-kit-sheet] [data-deep-guard="beast"]');
  const found = guard?.querySelector("[data-deep-beast] .deep-tile__owner, [data-fight-side='theirs']");
  const beast = found ? found.getAttribute("aria-label") ?? found.textContent : null;
  const slot = ${sitePlateSlot(JSON.stringify(key))};
  if (!slot || getComputedStyle(slot).display === "none" || !slot.firstElementChild) return { sheet, beast, token: null, inView: false };
  const box = slot.firstElementChild.getBoundingClientRect();
  return {
    sheet,
    beast,
    // The plate floats over the site's model: the press goes to the model under it, not to the hex behind the plate.
    token: [Math.round(box.left + box.width / 2 - innerWidth / 2), Math.round(box.bottom + ${SITE_MODEL_BELOW_PLATE} - innerHeight / 2)],
    inView: box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight,
  };
})())`;

const SITE_MODEL_BELOW_PLATE = 65;

const DEEP_SITE_SLOTS = `[...document.querySelectorAll('.mp-at[data-key^="deep-site:"]')]`;
const sitePlateSlot = (key) =>
  `document.querySelector('.mp-at[data-key="deep-site:' + window.__eternumMapSelection?.siteHexes?.[${key}]?.entity + '"]')`;

const namesItsBeast = (line, beast) =>
  beast === null ? line === null : typeof line === "string" && line.startsWith(beast);

const DEEP_HELD_SITE_STATE = `JSON.stringify({
  sheet: document.querySelector("[data-kit-sheet]")?.getAttribute("aria-label") ?? null,
  site: (() => {
    const slot = ${sitePlateSlot(JSON.stringify(HELD_SITE.key))};
    if (!slot || getComputedStyle(slot).display === "none" || !slot.firstElementChild) return null;
    const token = slot.firstElementChild.getBoundingClientRect();
    return [Math.round(token.left + token.width / 2 - innerWidth / 2), Math.round(token.bottom + ${SITE_MODEL_BELOW_PLATE} - innerHeight / 2)];
  })(),
})`;

const RACE_BOARD_STATE = `JSON.stringify((() => {
  const read = (selector) => {
    const node = document.querySelector(selector);
    const rect = node?.getBoundingClientRect();
    const pictures = [...(node?.querySelectorAll('[role="img"][aria-label]') ?? [])].map((picture) => picture.getAttribute("aria-label"));
    return { text: [node?.textContent ?? "", ...pictures].join(" "), visible: Boolean(rect && rect.width > 0 && rect.height > 0 && rect.top >= 0 && rect.bottom <= innerHeight) };
  };
  return { race: read('[data-season-board] .season-board__aspects'), members: read('[data-season-board] .season-board__rows'),
    banner: read('[data-daily-quest]'),
    scopes: window.__labChain?.scopes ?? [], ended: document.querySelector('[data-season-board] [data-race-ended]')?.dataset.raceEnded ?? null };
})())`;

/** What the opening interface shows: the line over the map, the places on the bar and the day banner's parts. */
const OPENING_STATE = `JSON.stringify({
  moment: document.querySelector("[data-tutorial-dock]")?.getAttribute("data-tutorial-dock") ?? null,
  lines: [...document.querySelectorAll("[data-tutorial-dock]")].map((node) => node.textContent),
  places: [...(document.querySelector('nav[aria-label="Places"]')?.querySelectorAll("button") ?? [])].map((node) => node.getAttribute("aria-label") ?? node.textContent),
  banner: document.querySelector("[data-daily-quest]")?.textContent ?? "",
  stores: [...document.querySelectorAll("[data-store-kind], [data-kind]")].map((node) => node.getAttribute("data-store-kind") ?? node.getAttribute("data-kind")),
})`;

const UNFOLD_TUTORIAL = `JSON.stringify((() => { const fold = document.querySelector('[data-tutorial-form="reminder"] .emissary-dock__fold-btn'); fold?.click(); return Boolean(fold); })())`;
const SKIP_PRESSES = 2;
const PRESS_SKIP_TUTORIAL = `JSON.stringify((() => { const skip = [...document.querySelectorAll("[data-tutorial-dock] button")].find((button) => button.textContent.trim() === ${JSON.stringify(HUD_WORDS.skipTutorial)}); skip?.click(); return Boolean(skip); })())`;

const CLOSE_SHOWN = `JSON.stringify(Boolean(document.querySelector('[aria-label="Close"]')))`;

async function putAwayTheWalletStep(browser) {
  if (!browser.read(CLOSE_SHOWN)) return;
  browser.click(HUD_WORDS.close);
  await readUntil(
    () => browser.read(CLOSE_SHOWN),
    (shown) => !shown,
    SHEET_WAIT_MS,
  );
}

async function skipTheTutorial(browser) {
  browser.read(UNFOLD_TUTORIAL);
  let presses = 0;
  const pressSkip = () => {
    if (presses === SKIP_PRESSES || !browser.read(PRESS_SKIP_TUTORIAL)) return false;
    presses += 1;
    return true;
  };
  await readUntil(pressSkip, (pressed) => !pressed && presses > 0, SHEET_WAIT_MS);
}

/** Every request this page made to a rank Herald serves a legacy game: a Season 1 game asks for none. */
const RANK_REQUESTS = `JSON.stringify(performance.getEntriesByType("resource").map((entry) => entry.name).filter((name) => /\\/leaderboard|\\/days\\/\\d+\\/ranks/.test(name)))`;

function raceBoardSteps(result) {
  const scenario = result === null ? "race" : result === "won" ? "race-finished" : "race-expired";
  return [
    { name: "enter-on-map", watchMs: 3_000, verify: inScene("map", "Deep") },
    ...(result === null
      ? [
          {
            name: "opening-at-launch",
            watchMs: 0,
            play: async ({ browser, extraScreenshot }) => {
              const state = await readUntil(
                () => browser.read(OPENING_STATE),
                (read) => read.lines.length > 0,
                PLAYABLE_WAIT_MS,
              );
              extraScreenshot("opening-line");
              return { state };
            },
            verify: ({ played }) =>
              played.state.moment === "deep" &&
              played.state.lines.length > 0 &&
              played.state.lines[0].includes("Hold sites to earn") &&
              !played.state.places.includes(HUD_WORDS.research)
                ? completed(played)
                : failed(
                    "The Deep race session must open on the Deep contextual lesson, with Research still waiting on Essence",
                    played,
                  ),
          },
          {
            name: "each-line-once-then-none-after-reload",
            watchMs: 0,
            play: async (context) => {
              const { browser } = context;
              const told = [];
              let state = browser.read(OPENING_STATE);
              for (let attempt = 0; attempt < 16 && state.lines.length > 0; attempt += 1) {
                const line = state.lines[0];
                told.push(line);
                browser.read(
                  `(() => { document.querySelector('[data-tutorial-dock] button[aria-label=${JSON.stringify(HUD_WORDS.close)}]')?.click(); return true; })()`,
                );
                state = await readUntil(
                  () => browser.read(OPENING_STATE),
                  (shown) => shown.lines[0] !== line,
                  SHEET_WAIT_MS,
                );
              }
              const back = await reloadOn("Deep", "map", scenario)(context);
              await putAwayTheWalletStep(browser);
              const after = browser.read(OPENING_STATE);
              context.extraScreenshot("opening-after-reload");
              return { told, after, back: back.reloaded };
            },
            verify: ({ played }) =>
              played.back &&
              played.told.length >= 2 &&
              new Set(played.told).size === played.told.length &&
              played.after.lines.length === 0
                ? completed(played)
                : failed("Each line must be told once, and none again after the page loads again", played),
          },
          {
            name: "skipped-tutorial-shows-the-banner",
            watchMs: 0,
            play: async (context) => {
              await skipTheTutorial(context.browser);
              const back = await reloadOn("Deep", "map", scenario)(context);
              // The lab's reloaded page offers the wallet step first; a player puts it away to play on.
              await putAwayTheWalletStep(context.browser);
              await openDailyQuestIfChip(context.browser);
              const state = await readUntil(
                () => context.browser.read(OPENING_STATE),
                (read) => read.banner.length > 0,
                PLAYABLE_WAIT_MS,
              );
              context.extraScreenshot("day-banner-everything");
              return { back, state };
            },
            verify: ({ played }) =>
              played.state.banner.length > 0
                ? completed(played)
                : failed("With the tutorial skipped the day banner must show", played),
          },
        ]
      : []),
    {
      name: "read-aspect-race",
      play: async ({ browser, extraScreenshot }) => {
        if (result === null) {
          browser.read(
            `(() => { document.querySelector('[data-daily-quest] button[aria-label=${JSON.stringify(HUD_WORDS.close)}]')?.click(); return true; })()`,
          );
          await openPlace(browser, HUD_WORDS.season);
        }
        const race = await readUntil(
          () => browser.read(RACE_BOARD_STATE),
          (state) => state.race.visible,
          PLAYABLE_WAIT_MS,
        );
        extraScreenshot("aspect-standings");
        browser.read(
          `(() => { document.querySelector('[data-season-board] .season-board__rows')?.scrollIntoView({ block: 'nearest' }); return true; })()`,
        );
        const members = await readUntil(
          () => browser.read(RACE_BOARD_STATE),
          (state) => state.members.visible,
          PLAYABLE_WAIT_MS,
        );
        extraScreenshot("aspect-members");
        browser.read(
          `(() => { document.querySelector('[data-season-board]')?.scrollIntoView({ block: 'start' }); return true; })()`,
        );
        return { race, members };
      },
      verify: ({ played }) => {
        const race = played.race?.race;
        const members = played.members?.members;
        const scoped = played.race?.scopes?.at(-1)?.structures ?? [];
        return race?.visible &&
          members?.visible &&
          race.text.includes("Luminary") &&
          race.text.includes("Prowess") &&
          race.text.includes("Havoc") &&
          race.text.includes("Insight") &&
          race.text.includes(result === "won" ? "10K" : "6.4K") &&
          (result !== "expired" || played.race.ended === "none") &&
          members.text.includes("1,250") &&
          members.text.includes("3,750") &&
          scoped.includes(7) &&
          scoped.includes(9) &&
          (result === null || played.race.ended)
          ? completed(played)
          : failed("The scoped native race must show four heights, both members' Glory and the early winner", played);
      },
    },
    {
      name: "no-site-rank-requests",
      watchMs: 0,
      play: async ({ browser }) => ({ requests: browser.read(RANK_REQUESTS) }),
      verify: ({ played }) =>
        played.requests.length === 0
          ? completed(played)
          : failed("A Season 1 game must ask Herald for no leaderboard and no day ranks", played),
    },
  ];
}

const DEEP_DRAIN_STATE = `JSON.stringify({
  all: [...document.querySelectorAll("[data-deep-drain]")].map((node) => ({
    loss: Number(node.dataset.deepDrain),
    ticksLeft: Number(node.dataset.ticksLeft),
  })),
})`;

/** The side colour of a map label (`--mp-side`, map-plates.css): an ally's army is drawn in another colour than the player's own. */
const ARMY_SIDES = `JSON.stringify(Object.fromEntries([...document.querySelectorAll('.mp-at[data-key^="army:"]')].map((slot) => [
  slot.getAttribute("data-key"),
  getComputedStyle(slot.querySelector("[style*='--mp-side']") ?? slot.firstElementChild ?? slot).getPropertyValue("--mp-side").trim(),
])))`;

const DRAWN_SITES = `JSON.stringify({
  drawn: window.__eternumMapSelection?.drawnSites ?? {},
  rings: window.__eternumMapSelection?.drawnDeepRings ?? [],
  plates: ${JSON.stringify(DEEP_SITE_NAMES.map((site) => site.key))}.flatMap((key) => {
    const slot = ${sitePlateSlot("key")};
    if (!slot || getComputedStyle(slot).display === "none" || !slot.firstElementChild) return [];
    const box = slot.firstElementChild.getBoundingClientRect();
    return [{ key, inView: box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight }];
  }),
})`;

async function attackFromTheDeepCard({ browser, extraScreenshot }) {
  await parkThePointer(browser);
  const before = browser.read(DEEP_HELD_SITE_STATE);
  if (!before.site) return { before };
  if (before.sheet !== HELD_SITE.name) {
    if (onADesktop()) browser.rightClick(before.site);
    else browser.tap(before.site);
  }
  const opened = await readUntil(
    () => browser.read(MERGE_STATE),
    (state) => state.buttons.some((label) => label.startsWith("Attack")),
    SHEET_WAIT_MS,
  );
  const attackLabel = opened.buttons.find((label) => label.startsWith("Attack"));
  if (!attackLabel) return { before, opened };
  const forecast = browser.read(
    `Array.from(document.querySelectorAll('[data-kit-sheet] [data-fight-side]'), node => node.getAttribute('aria-label'))`,
  );
  extraScreenshot("deep-forecast-before-attack");
  const after = browser.read("window.__labChain?.sent.length ?? 0");
  const armyId = browser.observe().selection?.army?.id;
  reportTheFirstFrame(
    browser,
    "fought",
    `(() => {
    const answer = (window.__labChain?.sent ?? []).slice(${after}).filter(({ command }) => command.kind === "BattleGuard").at(-1);
    const rows = (answer?.answered ?? []).filter(({ value }) => value !== null);
    const ours = rows.find(({ model, value }) => model === "ExplorerTroops" && Number(value.explorer_id) === ${armyId});
    const theirs = rows.find(({ model, value }) => model === "Guard" && Number(value.structure_id) === Number(answer.command.fields.defender_id));
    const count = (row) => (BigInt(row.value.troops.count) / ${RESOURCE_PRECISION}n).toLocaleString("en-US");
    return ours && theirs && document.querySelector('.mp-at[data-key="army:${armyId}"] .mp-count')?.textContent === count(ours)
      && [...document.querySelectorAll('[data-deep-guards] [data-guard-slot] .deep-tile__count')].some((tile) => tile.textContent === count(theirs));
  })()`,
  );
  browser.click(attackLabel);
  await readUntil(
    () =>
      browser.read(
        `(window.__labChain?.sent ?? []).slice(${after}).some(({ command, answered }) => command.kind === "BattleGuard" && answered.length > 0)`,
      ),
    Boolean,
    MERGE_WAIT_MS,
  );
  if (onADesktop()) browser.rightClick(before.site);
  else browser.tap(before.site);
  await readUntil(
    () => browser.read(DEEP_HELD_SITE_STATE),
    (state) => state.sheet === HELD_SITE.name,
    SHEET_WAIT_MS,
  );
  return { forecast, watching: true };
}

const deepLossVectors = readFileSync(
  resolve(
    dirname(fileURLToPath(import.meta.url)),
    "../../../../contracts/l3/world-native/tests/fixtures/oath-deep-loss.txt",
  ),
  "utf8",
)
  .trim()
  .split(/\s+/)
  .map(Number);
const deepSitesSteps = (lossPerTick = deepLossVectors[1] / RESOURCE_PRECISION) => [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map", "Deep") },
  {
    name: "ally-is-marked",
    watchMs: 0,
    play: async ({ browser, extraScreenshot }) => {
      const sides = await readUntil(
        () => browser.read(ARMY_SIDES),
        (read) => Boolean(read[`army:${PICKED_ARMY}`] && read[`army:${FIELD_ALLY_ARMY}`]),
        PLAYABLE_WAIT_MS,
      );
      extraScreenshot("ally-on-the-map");
      return { sides };
    },
    verify: ({ played }) =>
      played.sides[`army:${PICKED_ARMY}`] &&
      played.sides[`army:${FIELD_ALLY_ARMY}`] &&
      played.sides[`army:${PICKED_ARMY}`] !== played.sides[`army:${FIELD_ALLY_ARMY}`]
        ? completed(played)
        : failed("An ally's army must be drawn in a side colour other than the player's own", played),
  },
  { name: "pick-army", play: pickTheSpireArmy, watchMs: 1_500, verify: spireArmyPicked },
  {
    name: "field-army-drains",
    watchMs: 0,
    play: async ({ browser, extraScreenshot }) => {
      await openTheArmyPanel(browser);
      const drain = await readUntil(
        () => browser.read(DEEP_DRAIN_STATE),
        (state) => state.all.length > 0,
        SHEET_WAIT_MS,
      );
      extraScreenshot("field-army-drain");
      return { drain };
    },
    verify: ({ played }) =>
      played.drain.all.some((drain) => drain.loss === lossPerTick && drain.ticksLeft > 0)
        ? completed(played)
        : failed(
            "An army waiting in the Deep's field must show its troop loss each tick before it holds a site",
            played,
          ),
  },
  {
    name: "deep-sites-each-selected",
    watchMs: 0,
    play: async ({ browser, extraScreenshot }) => {
      // With the field army still picked, each site is visited and pressed as a player does: the camera brought to it,
      // its plate and model in the frame, then a click (desktop) or tap (phone) on the model selects its hex and opens its card.
      const visits = [];
      for (const site of [...DEEP_SITE_NAMES.filter((each) => each !== HELD_SITE), HELD_SITE]) {
        const { name, key } = site;
        await panToHex(browser, browser.read(`window.__eternumMapSelection?.siteHexes?.["${key}"] ?? null`));
        // The camera's hex stands at the frame's middle, which a phone's open card covers: a player drags the site up
        // above the card before pressing it, so its model is under the finger and not under the card.
        const token = () => browser.read(siteState(site)).token;
        if (!onADesktop()) {
          await panInto(browser, 0, ACROSS_THE_PHONE_PX, ["KeyA", "KeyD"], token);
          await panInto(browser, 1, ABOVE_THE_CARD_PX, ["KeyW", "KeyS"], token);
        }
        const before = await readUntilStill(() => browser.read(siteState(site)), SHEET_WAIT_MS);
        if (before.token && before.inView) browser.tap(before.token);
        const opened = await readUntil(
          () => browser.read(siteState(site)),
          (state) => state.sheet === name,
          SHEET_WAIT_MS,
        );
        extraScreenshot(`site-${name.toLowerCase()}`);
        visits.push({
          name,
          inView: before.inView,
          sheet: opened.sheet,
          beast: opened.beast,
          expectedBeast: site === HELD_SITE ? null : site.beast,
        });
      }
      return { visits };
    },
    verify: ({ played }) =>
      played.visits.every(
        (visit) =>
          visit.inView === true && visit.sheet === visit.name && namesItsBeast(visit.beast, visit.expectedBeast),
      )
        ? completed(played)
        : failed(
            "Each Deep site must be visited with its plate in the frame and open its own card, naming its own kind's beast while one guards it",
            played,
          ),
  },
  {
    name: "deep-sites-framed",
    watchMs: 0,
    play: async ({ browser, extraScreenshot }) => {
      await parkThePointer(browser);
      const sites = browser.read("window.__eternumMapSelection?.siteHexes");
      const heart = sites?.["deep:foundation"];
      const core = sites?.["deep:core"];
      const center = !onADesktop() && heart && core ? { col: (heart.col + core.col) / 2, row: heart.row } : heart;
      await panToHex(browser, center, onADesktop() ? HEX_CLOSE : 0);
      await zoomTheMap(browser, 100, ZOOM_IN_NOTCHES);
      const framed = await readUntil(
        () => browser.read(DRAWN_SITES),
        (state) =>
          deepSiteKindsVisible(state, 1) &&
          (!onADesktop() || state.plates.length >= DEEP_SITE_NAMES.length) &&
          state.plates.every((plate) => plate.inView),
        PLAYABLE_WAIT_MS,
      );
      extraScreenshot("deep-sites");
      return { framed };
    },
    verify: ({ played }) =>
      deepSiteKindsVisible(played.framed, 1) &&
      // A desktop frames all three plates over their models; a phone's narrow frame is walked site by site in the next step.
      (!onADesktop() || played.framed.plates.length >= DEEP_SITE_NAMES.length) &&
      played.framed.plates.every((plate) => plate.inView)
        ? completed(played)
        : failed(
            "The Heart and both rings must draw all thirteen sites, and the desktop must frame their plates",
            played,
          ),
  },
];

const READ_GATES = `JSON.stringify((() => {
  const map = window.__eternumMapSelection;
  return { day: map?.deepDay, gates: map?.deepGates ?? {}, occupants: map?.deepGateOccupants ?? {}, spacing: map?.deepSpacing };
})())`;

const deepBoardSteps = (label, assertBoard, frame) => [
  {
    name: "enter-on-map",
    play: ({ browser }) =>
      browser.read(VIEW_SWITCH_WORD) === DEEP_LAYER ? null : chooseLayer(DEEP_LAYER)({ browser }),
    watchMs: 3_000,
    verify: inScene("map", DEEP_LAYER),
  },
  {
    name: label,
    play: async ({ browser, extraScreenshot }) => {
      const read = () => ({ ...browser.read(DRAWN_SITES), ...browser.read(READ_GATES) });
      const board = await readUntil(read, assertBoard, PLAYABLE_WAIT_MS);
      if (frame && assertBoard(board)) await frame(browser, board);
      extraScreenshot(label);
      return board;
    },
    verify: ({ played }) => (assertBoard(played) ? completed(played) : failed("Unexpected Deep board", played)),
  },
];

const seasonDeep = release.definition.economy.deep.Some;
const grownGatesMatch = ({ day, gates, spacing }) =>
  day?.size === 3 &&
  deepGateTiles(seasonDeep, { size: 3, points: [2, 0, 3, 1] }, spacing).every(
    ({ aspect, col, row }) => gates[aspect]?.col === col && gates[aspect]?.row === row,
  );
const showDeepBoard = async (browser) => {
  await panToHex(browser, browser.read("window.__eternumMapSelection?.siteHexes?.['deep:foundation'] ?? null"));
  await zoomTheMap(browser, 100, ZOOM_IN_NOTCHES);
};

const showUnrolledSite = (browser, { day, spacing }) => {
  const site = deepLayout(spacing, seasonDeep, day.size)[11];
  return panToHex(browser, { col: site.col, row: site.row });
};

/**
 * Two of the realm's armies merged as a player merges them, then hovered (owner, 2026-10-25: "due to an army merge I dont
 * see the hover label"): the spire's army picked, the other right-clicked for the transfer card, its Merge pressed (and
 * pressed again where the button then names the training the merge loses) and answered by the chain, which keeps the army
 * tapped; then the surviving army's tile, hovered, opens its plate, and the emptied tile opens none. In merge-loses-training
 * the picked army holds stronger Logistics training, so the second press reads `confirm`; in merge-keeps-tapped one press merges.
 */
function labMergeSteps(confirm) {
  const tiles = { byArmy: null };
  return [
    { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
    { name: "pick-army", play: pickTheSpireArmy, watchMs: 0, verify: spireArmyPicked },
    { name: "open-merge", play: (context) => openTheMerge(context, tiles), watchMs: 0, verify: mergeCardOpen },
    {
      name: "merge",
      play: pressMerge,
      watchMs: 1_000,
      verify: (context) => mergedIntoTheTapped(context, confirm?.() ?? null),
    },
    {
      name: "hover-survivor",
      play: (context) => hoverTheTileOf(context, tiles, "survivor"),
      watchMs: 0,
      verify: survivorPlateOpens,
    },
    {
      name: "hover-emptied",
      play: (context) => hoverTheTileOf(context, tiles, "emptied"),
      watchMs: 0,
      verify: noArmyPlateOpens,
    },
  ];
}

const LAB_REALM = 7;
const ARMY_BEFORE_REINFORCE = 1_498;
const WHEAT_PER_TROOP = 2n;
const LEAST_REINFORCED = 404n * BigInt(RESOURCE_PRECISION);
const WHEAT_FOR_REVEALS = 192n * BigInt(RESOURCE_PRECISION);
/** How far below its token a realm's tile may lie at the map's zoom: the realm's token stands lower than an army's. */
const REALM_TILE_BELOW_TOKEN_PX = [70, 50, 90];
const REINFORCE_STATE = `JSON.stringify({
  sheet: document.querySelector("[data-kit-sheet]")?.getAttribute("aria-label") ?? null,
  text: document.querySelector("[data-kit-sheet]")?.textContent ?? null,
  buttons: [...(document.querySelector("[data-kit-sheet]")?.querySelectorAll("button") ?? [])].map((button) => button.getAttribute("aria-label") || button.textContent.trim()),
  sent: (window.__labChain?.sent ?? []).map(({ command }) => command.kind),
  armyToken: document.querySelector('.mp-at[data-key="army:${PICKED_ARMY}"]')?.textContent ?? null,
  structure: window.__eternumMapSelection?.structure?.id ?? null,
  reinforced: (window.__labChain?.sent ?? []).filter(({ command }) => command.kind === "ManageTroops").at(-1) ?? null,
})`;
const REALM_TOKEN = `JSON.stringify((() => {
  const slot = document.querySelector('.mp-at[data-key="structure:${LAB_REALM}"]');
  if (!slot?.firstElementChild || getComputedStyle(slot).display === "none") return null;
  const token = slot.firstElementChild.getBoundingClientRect();
  return [Math.round(token.left + token.width / 2 - innerWidth / 2), Math.round(token.top + token.height / 2 - innerHeight / 2)];
})())`;

/**
 * Reinforcing as Blitz does (owner, 4 November 2026: "right click from the realm to the army opens the reinforcement"):
 * on the lab's reinforce game (src/lab/game/reinforce-scenario.ts) the realm is selected from its tile, the army beside
 * it right-clicked for the Reinforce sheet (a phone's finger taps the realm and holds the army, through DevTools' touch
 * input), Max pressed and Reinforce sent; the chain's RecruitExplorer answer leaves the army 420 knights stronger and
 * the realm with no knights and 160 wheat, and the army's token reads it.
 */
const LAB_REINFORCE_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "select-realm", play: selectTheRealm, watchMs: 0, verify: realmSelected },
  { name: "open-reinforce", play: openTheReinforcement, watchMs: 0, verify: reinforceSheetOpen },
  { name: "reinforce", play: reinforceWithMax, watchMs: 1_000, verify: armyReinforced },
];

const LAB_MAP_SITES_STEPS = [
  { name: "enter-on-map", watchMs: 3000, verify: inScene("map") },
  { name: "pick-army", play: pickTheSpireArmy, watchMs: 0, verify: spireArmyPicked },
  { name: "use-well", play: (context) => useTheSite(context, wordAt("well")), watchMs: 0, verify: wellUsed },
  { name: "use-shrine", play: (context) => useTheSite(context, wordAt("shrine")), watchMs: 0, verify: shrineUsed },
];

const interactSiteAnswer = (before) => `JSON.stringify((() => {
  const sent = (window.__labChain?.sent ?? []).slice(${before}).filter(({ command }) => command.kind === "InteractSite").at(-1);
  return sent ? sent.answered.map(({ model, value }) => ({ model, gone: value === null, story: value?.story ?? null })) : null;
})())`;

async function useTheSite({ browser, extraScreenshot }, name) {
  for (const [dx, dy] of NEIGHBOUR_RING) {
    await pickTheSpireArmy({ browser });
    const armyAt = armyOnScreen(browser, PICKED_ARMY);
    if (!armyAt) return { found: false };
    browser.tap([armyAt[0] + dx, armyAt[1] + dy]);
    const state = await readUntil(
      () => browser.read(REINFORCE_STATE),
      (shown) => shown.sheet === name,
      SHEET_WAIT_MS,
    );
    if (state.sheet !== name) {
      browser.press("Escape");
      continue;
    }
    extraScreenshot(`${name.toLowerCase()}-card`);
    const before = browser.read(LAB_CHAIN_LENGTH) ?? 0;
    browser.click(wordAt("use"));
    const answer = await readUntil(
      () => browser.read(interactSiteAnswer(before)),
      (shown) => shown !== null,
      MERGE_WAIT_MS,
    );
    const pick = await readUntil(
      () => browser.read("Boolean(document.querySelector('[data-oath-pick]'))"),
      Boolean,
      SHEET_WAIT_MS,
    );
    return { found: true, state, answer, pick };
  }
  return { found: false };
}

const siteGone = (answer) => answer?.some(({ model, gone }) => model === "TileOccupancy" && gone) ?? false;
const usedFor = (answer, kind) => answer?.some(({ story }) => story?.SiteUsed?.benefit?.[kind] !== undefined) ?? false;

function wellUsed({ played }) {
  if (!played.found) return failed("No tile beside the army opens a Well's card", played);
  const refilled = played.answer?.some(
    ({ model, gone }) => (model === "ArmySlot" || model === "ExplorerTroops") && !gone,
  );
  return siteGone(played.answer) && refilled && usedFor(played.answer, "Well") && !played.pick
    ? completed(played)
    : failed("Using the Well must refill the army's stamina and leave the tile", played);
}

function shrineUsed({ played }) {
  if (!played.found) return failed("No tile beside the army opens a Shrine's card", played);
  return siteGone(played.answer) && usedFor(played.answer, "Shrine") && played.pick
    ? completed(played)
    : failed("Using the Shrine must open Swear an Oath and leave the tile", played);
}

const WHATS_NEW_POPUP = '[role="dialog"][data-standing-popup="whats-new"]';
const WHATS_NEW_SHOWN = `JSON.stringify((() => {
  const card = document.querySelector(${JSON.stringify(WHATS_NEW_POPUP)});
  return card && {
    title: card.getAttribute("aria-label"),
    thanks: Boolean(card.querySelector("[data-season-thanks]")),
    changes: card.querySelectorAll("li").length,
  };
})())`;
const WHATS_NEW_WAIT_MS = 5_000;
const WHATS_NEW_SCROLL_PX = 60;
const WHATS_NEW_SCROLLED = `JSON.stringify((() => {
  const card = document.querySelector(${JSON.stringify(WHATS_NEW_POPUP)});
  const medal = card?.querySelector("[data-popup-medal]");
  const title = card?.querySelector("[data-popup-title]");
  const scroller = card && [...card.querySelectorAll("*")].find(
    (element) => element.scrollHeight > element.clientHeight + 1 && getComputedStyle(element).overflowY === "auto",
  );
  if (!medal || !title) return null;
  const tops = () => ({ medal: medal.getBoundingClientRect().top, title: title.getBoundingClientRect().top });
  const before = tops();
  if (scroller) scroller.scrollTop = ${WHATS_NEW_SCROLL_PX};
  const after = tops();
  const figures = [...card.querySelectorAll("[data-change-move]")].map((move) => {
    const text = move.parentElement.textContent;
    const at = text.lastIndexOf(move.textContent);
    return { text: text.slice(Math.max(0, at - 16), at + move.textContent.length), spaced: /\\s/.test(text[at - 1] ?? "") };
  });
  return { scrolled: scroller?.scrollTop ?? 0, before, after, figures };
})())`;

const whatsNewShown = (browser, shown, waitMs) =>
  readUntil(
    () => browser.read(WHATS_NEW_SHOWN),
    (card) => Boolean(card) === shown,
    waitMs,
  );

const WHATS_NEW_STEPS = [
  {
    name: "note-on-entry",
    play: async ({ browser }) => ({ card: await whatsNewShown(browser, true, PLAYABLE_WAIT_MS) }),
    watchMs: 500,
    verify: ({ played, seen }) =>
      !isIn(seen, "Map", "map")
        ? inScene("map")({ seen })
        : played.card?.thanks && played.card.changes > 0
          ? completed(played)
          : failed("no season's thanks and newest note with its changes opened over the map on entry", played),
  },
  {
    name: "note-scrolls-whole",
    play: async ({ browser }) => ({ note: await browser.read(WHATS_NEW_SCROLLED) }),
    watchMs: 300,
    verify: ({ played }) => {
      const { note } = played;
      if (!note) return failed("the note's medal or title is missing", played);
      const medalMoved = note.after.medal - note.before.medal;
      const titleMoved = note.after.title - note.before.title;
      if (Math.abs(medalMoved - titleMoved) > 1)
        return failed("the medal stayed while the note scrolled under it", played);
      if (note.figures.some((figure) => !figure.spaced))
        return failed("a change's figure touches its sentence", played);
      return completed(played);
    },
  },
  {
    name: "note-not-now",
    play: async ({ browser }) => {
      browser.run(["click", `${WHATS_NEW_POPUP} footer button:first-child`]);
      return { card: await whatsNewShown(browser, false, WHATS_NEW_WAIT_MS) };
    },
    watchMs: 500,
    verify: ({ played }) => (played.card ? failed("Not now left the note open", played) : completed(played)),
  },
  {
    name: "note-after-reload",
    play: async (context) => {
      const back = await reloadOn("Map", "map", "whats-new")(context);
      return { ...back, card: await whatsNewShown(context.browser, true, WHATS_NEW_WAIT_MS) };
    },
    watchMs: 0,
    verify: ({ played, seen }) =>
      !played.reloaded
        ? failed("the page did not load again", played)
        : played.card
          ? failed("the note opened again after Not now and a reload", played)
          : inScene("map")({ seen }),
  },
];

const REFUSED_ORDER = `JSON.stringify((() => {
  const line = document.querySelector("[role=alert][data-refused-order]");
  return line && {
    why: line.dataset.refusedOrder,
    held: line.dataset.held ?? null,
    need: line.dataset.need ?? null,
    wait: line.dataset.wait ?? null,
    text: line.textContent,
  };
})())`;
const REFUSAL_WAIT_MS = 2_000;
const PHONE_TIP = `JSON.stringify(document.querySelector('[role="tooltip"][aria-hidden="false"] .ui-tip__line')?.textContent.trim() ?? null)`;
const WHEAT_SHORT_TIP = new RegExp(
  `^${wordTemplateAt("needsHave", ["(?<need>[0-9.,]+)", resourceName(ResourcesIds.Wheat, false), "(?<held>[0-9.,]+)"])} · (?<wait>${wordAt("noProduction")}|${wordTemplateAt("inTime", [".+"])})$`,
);

const phoneWheatRefusal = (line) => {
  const read = line && WHEAT_SHORT_TIP.exec(line)?.groups;
  return read && { why: "food", held: read.held, need: read.need, wait: read.wait, text: line };
};

const shownWheatRefusal = (browser) =>
  onADesktop() ? browser.read(REFUSED_ORDER) : phoneWheatRefusal(browser.read(PHONE_TIP));

async function pressBesideTheArmyForItsWheat({ browser }) {
  const armyAt = armyOnScreen(browser, PICKED_ARMY);
  if (!armyAt) return { refusal: null, aimed: "the army is not drawn on the view" };
  const pressed = [];
  for (const [dx, dy] of NEIGHBOUR_RING) {
    const at = [armyAt[0] + dx, armyAt[1] + dy];
    if (!onADesktop() && !onTheOpenMap(at)) continue;
    if (onADesktop()) browser.rightClick(at);
    else browser.tap(at);
    pressed.push(at);
    const refusal = await readUntil(
      () => shownWheatRefusal(browser),
      (shown) => shown?.why === "food",
      REFUSAL_WAIT_MS,
    );
    if (refusal?.why === "food") return { armyAt, pressed, refusal };
    if (!browser.observe().selection?.army) await pickTheSpireArmy({ browser });
  }
  return { armyAt, pressed, refusal: null };
}

function wheatRefusalSaysHowMuchAndWhen({ played }) {
  const { refusal } = played;
  if (!refusal) return failed("no tile beside the army was refused for its wheat", played);
  const held = Number(refusal.held);
  const need = Number(refusal.need);
  if (refusal.need === null || !(need > held))
    return failed("the wheat refusal says no amount against what is held", played);
  if (refusal.wait === null) return failed("the wheat refusal says nothing of when the realm will have it", played);
  return completed(played);
}

const LAB_WHEAT_SHORT_STEPS = [
  { name: "enter-on-map", watchMs: 3000, verify: inScene("map") },
  { name: "pick-army", play: pickTheSpireArmy, watchMs: 0, verify: spireArmyPicked },
  { name: "wheat-refusal", play: pressBesideTheArmyForItsWheat, watchMs: 300, verify: wheatRefusalSaysHowMuchAndWhen },
];

const LAB_SUPPLY_POST_STEPS = supplyPostSteps();

function supplyPostSteps() {
  const post = { offset: null };
  return [
    { name: "enter-on-map", watchMs: 3000, verify: inScene("map") },
    { name: "pick-army", play: pickTheSpireArmy, watchMs: 0, verify: spireArmyPicked },
    {
      name: "open-supply-post",
      play: (context) => openTheSupplyPost(context, post),
      watchMs: 0,
      verify: supplyPostOpen,
    },
    { name: "pick-army-again", play: pickTheSpireArmyFromTheDock, watchMs: 0, verify: spireArmyPicked },
    {
      name: "open-supply-post-with-army",
      play: (context) => openTheSupplyPostWithTheArmyPicked(context, post),
      watchMs: 0,
      verify: supplyPostOpenFromTheArmy,
    },
    { name: "open-reinforce", play: openTheReinforcement, watchMs: 0, verify: reinforceSheetOpen },
    {
      name: "reinforce-from-camp",
      watchMs: 1000,
      play: async (context) => {
        const result = await reinforceWithMax(context);
        const calldata = context.browser.read(
          `JSON.stringify(window.__labChain?.sent.find(({command}) => command.kind === "ManageTroops")?.command.span)`,
        );
        return { ...result, calldata };
      },
      verify: ({ played }) => {
        if (!played.calldata || BigInt(played.calldata.at(-2)) !== 0n || BigInt(played.calldata.at(-1)) !== 711n)
          return failed("Reinforcement must name the cleared camp", played);
        return armyReinforced({ played });
      },
    },
  ];
}

async function openTheSupplyPost({ browser, extraScreenshot }, post = { offset: null }) {
  const armyAt = armyOnScreen(browser, PICKED_ARMY);
  browser.press("Escape");
  if (!armyAt) return { found: false };
  for (const [dx, dy] of NEIGHBOUR_RING) {
    browser.tap([armyAt[0] + dx, armyAt[1] + dy]);
    const state = await readUntil(
      () => browser.read(REINFORCE_STATE),
      (shown) => SUPPLY_POST_SHEET.test(shown.sheet ?? ""),
      SHEET_WAIT_MS,
    );
    if (SUPPLY_POST_SHEET.test(state.sheet ?? "")) {
      extraScreenshot("supply-post");
      post.offset = [dx, dy];
      return { found: true, state };
    }
    browser.press("Escape");
  }
  return { found: false };
}

async function pickTheSpireArmyFromTheDock(context) {
  context.browser.press("Escape");
  await readUntil(
    () => context.browser.armies(),
    (armies) => armies.length > 0,
    SHEET_WAIT_MS,
  );
  return pickTheSpireArmy(context);
}

async function openTheSupplyPostWithTheArmyPicked({ browser, extraScreenshot }, post) {
  const armyAt = armyOnScreen(browser, PICKED_ARMY);
  const picked = browser.observe().selection?.army?.id ?? null;
  if (!armyAt || !post.offset) return { found: false, picked, offset: post.offset };
  browser.tap([armyAt[0] + post.offset[0], armyAt[1] + post.offset[1]]);
  const state = await readUntil(
    () => browser.read(REINFORCE_STATE),
    (shown) => SUPPLY_POST_SHEET.test(shown.sheet ?? ""),
    SHEET_WAIT_MS,
  );
  const found = SUPPLY_POST_SHEET.test(state.sheet ?? "");
  if (found) extraScreenshot("supply-post-from-army");
  return { found, picked, state };
}

function supplyPostOpenFromTheArmy({ played }) {
  if (played.picked !== PICKED_ARMY)
    return failed(`army ${PICKED_ARMY} must be picked before the post is clicked`, played);
  if (!played.found) return failed("A click on the supply post with the army picked must open the post", played);
  return supplyPostOpen({ played });
}

function supplyPostOpen({ played }) {
  if (!played.found) return failed("No tile beside the army opens its supply post", played);
  return /Armies in range/.test(played.state.text ?? "") && /1 beside post/.test(played.state.text ?? "")
    ? completed(played)
    : failed("The supply post must list the army beside it", played);
}

/** A tap's finger and a hold's, as the map's gesture recognizer tells them apart (its long press is 500 ms). */
const TAP_MS = 80;
const HOLD_MS = 800;

/** Taps under the realm's token until the map has the realm selected. */
async function selectTheRealm({ browser, devTools }) {
  await parkThePointer(browser);
  const token = browser.read(REALM_TOKEN);
  if (!token) return { token, tapped: null };
  for (const below of REALM_TILE_BELOW_TOKEN_PX) {
    const tapped = [token[0], token[1] + below];
    // A phone plays with a finger, a desktop with the mouse.
    if (!onADesktop()) await touchAt(devTools, tapped, TAP_MS);
    else browser.tap(tapped);
    const selected = await readUntil(
      () => browser.read(REINFORCE_STATE).structure,
      (structure) => structure === LAB_REALM,
      HOVER_WAIT_MS,
      { everyMs: HOVER_POLL_MS },
    );
    if (selected === LAB_REALM) return { token, tapped };
  }
  return { token, tapped: null };
}

function realmSelected({ played }) {
  if (!played.token) return failed("the map draws no token for the player's realm", played);
  return played.tapped ? completed(played) : failed("no tap under the realm's token selected it", played);
}

/** Right-clicks (a phone holds) the army's tile, found under its token, with the realm selected. */
async function openTheReinforcement({ browser, devTools }) {
  if (onADesktop()) await parkThePointer(browser);
  const army = browser.read(ARMY_TILES)[PICKED_ARMY];
  if (!army) return { army: null, state: null };
  if (!onADesktop()) await touchAt(devTools, army, HOLD_MS);
  else browser.rightClick(army);
  const state = await readUntil(
    () => browser.read(REINFORCE_STATE),
    (shown) => shown.sheet !== null,
    MERGE_WAIT_MS,
  );
  return { army, state };
}

function reinforceSheetOpen({ played }) {
  if (!played.army) return failed("the map draws no token for the realm's army", played);
  if (!played.state?.sheet?.startsWith("Reinforce "))
    return failed(`the right-click on the army opened ${played.state?.sheet ?? "no card"}`, played);
  return completed({ sheet: played.state.sheet, buttons: played.state.buttons });
}

/** Max, then Reinforce, then the chain's answer: the army's token reads more troops than before. */
const isReinforceVerb = (name) => /^Reinforce \+/.test(name);
const SUPPLY_POST_SHEET = /^Supply post/i;

async function reinforceWithMax({ browser, extraScreenshot }) {
  const unchosen = browser.read(REINFORCE_STATE);
  browser.click("Max");
  const chosen = await readUntil(
    () => browser.read(REINFORCE_STATE),
    (shown) => shown.text !== unchosen.text && shown.buttons.some(isReinforceVerb),
    SHEET_WAIT_MS,
  );
  extraScreenshot("max");
  const verb = chosen.buttons.find(isReinforceVerb);
  if (verb) browser.click(verb);
  const after = await readUntil(
    () => browser.read(REINFORCE_STATE),
    (shown) =>
      shown.sent.includes("ManageTroops") && !shown.armyToken?.endsWith(ARMY_BEFORE_REINFORCE.toLocaleString("en-US")),
    MERGE_WAIT_MS,
  );
  return { chosen: chosen.text, after };
}

function armyReinforced({ played }) {
  const { after } = played;
  if (!after.sent.includes("ManageTroops")) return failed("Reinforce sent no troop command", played);
  const troops = Number((after.armyToken ?? "").replace(/^T\d/, "").replaceAll(",", ""));
  if (!(troops > ARMY_BEFORE_REINFORCE))
    return failed(`the army's token reads ${after.armyToken} after the reinforcement`, played);
  if (after.buttons.some(isReinforceVerb)) return failed("the Reinforce sheet stays open after the answer", played);
  const moved = troopChange(after.reinforced);
  const paid = {
    knights: balanceChange(after.reinforced, ResourcesIds.Knight),
    wheat: balanceChange(after.reinforced, ResourcesIds.Wheat),
  };
  const wheatLeft = BigInt(
    after.reinforced?.answered.find(
      ({ model, value }) => model === "ResourceBalance" && Number(value.resource_type) === ResourcesIds.Wheat,
    )?.value.balance ?? -1,
  );
  if (
    !(moved >= LEAST_REINFORCED) ||
    paid.knights !== -moved ||
    paid.wheat !== -WHEAT_PER_TROOP * moved ||
    wheatLeft < WHEAT_FOR_REVEALS
  )
    return failed(
      `the chain moved ${moved} troops for ${paid.knights} knights and ${paid.wheat} wheat, leaving ${wheatLeft} wheat`,
      played,
    );
  return completed({ chosen: played.chosen, sent: after.sent, troops, panel: after.sheet });
}

/**
 * The owner's army just after its fight (src/lab/game/after-battle-scenario.ts): 4,015 knights on the camp they had
 * cleared, beside the ruin they attacked, both on battle cooldown. With nothing selected, hovering the army's tile opens
 * its plate (owner, 2026-10-25: "I hover the tile but no label ?").
 */
const LAB_AFTER_BATTLE_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "pick-army", play: pickTheSpireArmy, watchMs: 0, verify: spireArmyPicked },
  { name: "hover-army", play: hoverTheArmyAtRest, watchMs: 0, verify: survivorPlateOpens },
];

/**
 * The owner's fight, played (owner, 2026-10-28: "it moves the camera when I fight"): realm 7's army beside the ruin it
 * attacked on prod (src/lab/game/ruin-fight-scenario.ts). Picking the army in the HUD is a request to look at it, so the
 * camera goes to it; from there the fight leaves the camera where it was: the ruin's card opened from the map (a
 * desktop's right-click, a phone's tap), then Attack, its BattleGuard answered by the lab's chain, the ruin cleared, the
 * army's troops down by its losses, without a cash chest.
 */
const LAB_RUIN_FIGHT_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "pick-army", play: pickTheArmyAndReadTheCamera, watchMs: 0, verify: cameraWentToTheArmy },
  {
    name: "open-the-fight",
    play: openTheRuinsCardUntil(offersAttack),
    watchMs: 0,
    verify: fightCardOpenedCameraStill,
  },
  { name: "attack", play: attackTheRuin, watchMs: 0, verify: ruinClearedCameraStill },
  { name: "feed-after-the-clear", play: readTheFeedAfterTheClear, watchMs: 0, verify: theClearIsOneRow },
];
/**
 * The owner's card of 31 October ("I should still have the projection even if I'm too far I think"): the army two tiles
 * from the ruin (`scenario=ruin-far`), its card opened from the map. Each side reads what this attack leaves it, and
 * Attack waits for the army to get there.
 */
const LAB_RUIN_FAR_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "pick-army", play: pickTheArmyAndReadTheCamera, watchMs: 0, verify: cameraWentToTheArmy },
  { name: "open-the-far-card", play: openTheRuinsCardUntil(showsBothSides), watchMs: 0, verify: farCardForecasts },
];
const SITE_EFFECT_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "pick-army", play: pickTheArmyAndReadTheCamera, watchMs: 0, verify: cameraWentToTheArmy },
  {
    name: "site-effects-card",
    play: async (context) => {
      const state = FIGHT_STATE.replaceAll(`structure:${LAB_RUIN}`, `structure:${7 * 2 ** 32 + LAB_RUIN}`);
      const opened = await openTheRuinsCardUntil(showsBothSides, state)(context);
      const text = context.browser.read(
        `JSON.stringify([...document.querySelectorAll('[data-kit-sheet]')].filter(node => node.getBoundingClientRect().width).map(node => node.textContent).join(' '))`,
      );
      return { opened, text };
    },
    watchMs: 0,
    verify: ({ played }) =>
      played.opened.after.sides.some((side) => side.includes("500")) && /3k|3,000/.test(played.text)
        ? completed(played)
        : failed("The camp must show 500 guards and the doubled resource payout", played),
  },
];

/** The ruin beside the army (site-fixture.ts) and how near a framed army stands to the camera's target, in hexes. */
const LAB_RUIN = 710;
const FRAMED_WITHIN_HEXES = 6;
/** What a player sees of the fight: where the camera looks, the army, the card, the ruin's and army's tokens, the chest. */
const FIGHT_STATE = `JSON.stringify({
  camera: window.__eternumMapSelection?.camera ?? null,
  army: window.__eternumMapSelection?.army ?? null,
  sheet: document.querySelector("[data-kit-sheet]")?.getAttribute("aria-label") ?? null,
  buttons: [...(document.querySelector("[data-kit-sheet]")?.querySelectorAll("button") ?? [])].map((button) => button.getAttribute("aria-label") || button.textContent.trim()),
  attackHeld: [...(document.querySelector("[data-kit-sheet]")?.querySelectorAll("button") ?? [])].every((button) => !button.textContent.trim().startsWith("Attack") || button.disabled),
  sides: [...(document.querySelector("[data-kit-sheet]")?.querySelectorAll("[data-fight-side]") ?? [])].map((side) => side.getAttribute("aria-label")),
  sent: (window.__labChain?.sent ?? []).map(({ command }) => command.kind),
  armyToken: document.querySelector('.mp-at[data-key="army:${PICKED_ARMY}"]')?.textContent ?? null,
  ruinToken: (() => {
    const slot = document.querySelector('.mp-at[data-key="structure:${LAB_RUIN}"]');
    if (!slot || getComputedStyle(slot).display === "none" || !slot.firstElementChild) return null;
    const token = slot.firstElementChild.getBoundingClientRect();
    return [
      Math.round(token.left + token.width / 2 - innerWidth / 2),
      Math.round(token.top + token.height / 2 + ${TOKEN_ABOVE_TILE_PX} - innerHeight / 2),
    ];
  })(),
})`;

/** Picks the army from the HUD, as the Armies list or the dock does, reading where the camera looked before and after. */
async function pickTheArmyAndReadTheCamera({ browser }) {
  browser.hover(POINTER_PARKED);
  const before = browser.read(FIGHT_STATE).camera;
  const picked = await pickTheSpireArmy({ browser });
  const onTheArmy = (shown) =>
    shown.camera && shown.army && hexesApart(shown.camera, shown.army.hex) <= FRAMED_WITHIN_HEXES;
  const after = await readUntil(() => browser.read(FIGHT_STATE), onTheArmy, SPIRE_WAIT_MS);
  return { ...picked, before, after };
}

/** The pick is a request to look: the camera went to the army. */
function cameraWentToTheArmy({ played }) {
  const { before, after } = played;
  if (!played.army) return failed(`no army on the HUD selects army ${PICKED_ARMY}`, played);
  if (!after.camera || !after.army) return failed("the page reports no camera or no selected army", played);
  if (hexesApart(after.camera, after.army.hex) > FRAMED_WITHIN_HEXES)
    return failed(`the camera looks at ${JSON.stringify(after.camera)}, away from the army`, played);
  return completed({ before, after: after.camera, army: after.army.hex });
}

/**
 * On a phone the ruin is first panned low, just above the picked army's row, where its card, taller than the row, will
 * cover it once open (the owner's taps met fights there): a camera that framed the tapped tile above its card would
 * show here as a move. Its tile's offset below the screen's middle, in pixels: under the card, still clear of the row.
 */
const UNDER_THE_CARD_PX = [70, 160];
/** How far from the middle a ruin may stand across a phone and still be tapped whole: a far ruin is panned within. */
const ACROSS_THE_PHONE_PX = [-120, 120];
/** Where a site's model stands clear of a phone's open card (page px from the centre, upward): below the top bar, above the card. */
const ABOVE_THE_CARD_PX = [-300, -60];
const PAN_BURSTS = 16;
const PAN_TAP_MS = 30;
const underTheCard = (token) => token && token[1] >= UNDER_THE_CARD_PX[0] && token[1] <= UNDER_THE_CARD_PX[1];
async function panTheRuinUnderTheCard(browser, state = FIGHT_STATE) {
  const readRuin = () => browser.read(state).ruinToken;
  await panInto(browser, 0, ACROSS_THE_PHONE_PX, ["KeyA", "KeyD"], readRuin);
  await panInto(browser, 1, UNDER_THE_CARD_PX, ["KeyW", "KeyS"], readRuin);
}

/**
 * Pans the map in bursts along one axis until the point `readPoint` gives (page px from the centre) stands within
 * `band` on it. `keys` are first taken as the one that moves the point forward on the axis and the one that moves it
 * back; a key that moved it the other way is turned round.
 */
async function panInto(browser, axis, band, keys, readPoint) {
  let [forward, back] = keys;
  let last = readPoint();
  for (let burst = 0; burst < PAN_BURSTS && last && (last[axis] < band[0] || last[axis] > band[1]); burst += 1) {
    const ahead = last[axis] < band[0];
    browser.eval(`window.__playtest.pan(["${ahead ? forward : back}"], ${PAN_TAP_MS}).then(() => true)`);
    await cameraAtRest(browser);
    const now = readPoint();
    if (now && (ahead ? now[axis] < last[axis] : now[axis] > last[axis])) [forward, back] = [back, forward];
    last = now;
  }
}

const PAN_MS = 400;
const HEX_CLOSE = 1;

async function panToHex(browser, target, tolerance = HEX_CLOSE) {
  if (!target) throw new Error("The map has not published the hex to walk to");
  const camera = () => browser.read(`window.__eternumMapSelection?.camera ?? null`);
  const burst = async (key, ticks) => {
    const from = camera();
    browser.eval(`window.__playtest.pan(["${key}"], ${ticks}).then(() => true)`);
    const to = await cameraAtRest(browser);
    return [to.col - from.col, to.row - from.row];
  };
  const right = await burst("KeyD", PAN_MS);
  const up = await burst("KeyW", PAN_MS);
  const determinant = right[0] * up[1] - right[1] * up[0];
  if (determinant === 0)
    throw new Error(`The camera's keys move it along one line only: ${JSON.stringify([right, up])}`);
  for (let attempt = 0; attempt < PAN_BURSTS; attempt += 1) {
    const at = camera();
    const miss = [target.col - at.col, target.row - at.row];
    const distance = Math.hypot(...miss);
    if (distance <= tolerance) return;
    const maxHold = distance <= HEX_CLOSE ? PAN_TAP_MS : PAN_MS;
    const rights = (miss[0] * up[1] - miss[1] * up[0]) / determinant;
    const ups = (right[0] * miss[1] - right[1] * miss[0]) / determinant;
    for (const [key, opposite, amount] of [
      ["KeyD", "KeyA", rights],
      ["KeyW", "KeyS", ups],
    ]) {
      const ticks = Math.min(Math.round(Math.abs(amount) * PAN_MS), maxHold);
      if (ticks > 0) await burst(amount > 0 ? key : opposite, ticks);
    }
  }
}

function offersAttack(shown) {
  return shown.buttons.some((text) => text.startsWith("Attack"));
}
function showsBothSides(shown) {
  return shown.sides.length === 2;
}

/**
 * Opens the ruin's card from the map with the army selected, a desktop's right-click, a phone's tap, and reads it
 * once it shows what `ready` waits for.
 */
function openTheRuinsCardUntil(ready, requestedState) {
  return async ({ browser, extraScreenshot }) => {
    const state = requestedState ?? FIGHT_STATE;
    if (!onADesktop()) await panTheRuinUnderTheCard(browser, state);
    const before = browser.read(state);
    if (!before.ruinToken) return { before, after: before };
    extraScreenshot("before-fight");
    if (onADesktop()) browser.rightClick(before.ruinToken);
    else browser.tap(before.ruinToken);
    const after = await readUntil(() => browser.read(state), ready, MERGE_WAIT_MS);
    extraScreenshot("fight-card");
    return { before, after };
  };
}

/** The far card forecasts both sides, each with what this attack leaves it, and holds Attack back. */
function farCardForecasts({ played }) {
  const { before, after } = played;
  if (!before.ruinToken) return failed("the map draws no token for the ruin", played);
  if (!showsBothSides(after)) return failed("the ruin's card shows no fight", played);
  if (after.sides.some((side) => side.endsWith("—"))) return failed(`no forecast: ${after.sides.join(" · ")}`, played);
  if (!after.attackHeld) return failed("Attack can be pressed from out of reach", played);
  return completed({ sheet: after.sheet, sides: after.sides, buttons: after.buttons });
}

function fightCardOpenedCameraStill({ played }) {
  const { before, after } = played;
  if (!before.ruinToken) return failed("the map draws no token for the ruin", played);
  if (!onADesktop() && !underTheCard(before.ruinToken))
    return failed("the ruin could not be panned under where its card opens", played);
  if (!after.buttons.some((text) => text.startsWith("Attack")))
    return failed("the ruin's card offers no Attack", played);
  if (!before.camera) return failed("the page reports no camera", played);
  if (!sameHex(before.camera, after.camera))
    return failed(`opening the fight moved the camera from ${JSON.stringify(before.camera)}`, played);
  return completed({ camera: after.camera, sheet: after.sheet, buttons: after.buttons });
}

/** Presses Attack, then waits for the chain's answer: the ruin gone and the surviving troops shown. */
async function attackTheRuin({ browser, extraScreenshot }) {
  const before = browser.read(FIGHT_STATE);
  const attack = before.buttons.find((text) => text.startsWith("Attack"));
  if (attack) browser.click(attack);
  const after = await readUntil(
    () => browser.read(FIGHT_STATE),
    (shown) => shown.sent.includes("BattleGuard") && shown.ruinToken === null && shown.armyToken?.includes("4,011"),
    MERGE_WAIT_MS,
  );
  extraScreenshot("cleared-ruin");
  await watchFor(CAMERA_REPORT_MS);
  return { attack, before, after, settled: browser.read(FIGHT_STATE) };
}

/**
 * The Feed after the ruin's clear (owner, 31 October: "in the feed can this be a single line ?"): the attack that
 * cleared the ruin is told by the clear's one row, with no row of its own. A desktop opens the Feed from its place, a
 * phone from its place bar. Rows are read by their story (`data-story`, src/ui/features/event-feed/feed-line.tsx).
 */
async function readTheFeedAfterTheClear({ browser }) {
  const opened = browser.observe().panels.includes(HUD_WORDS.feed) || (await openTheFeed(browser));
  const rows = await readUntil(
    () => browser.read(FEED_ROW_STORIES),
    (stories) => stories.includes("SitePayout"),
    MERGE_WAIT_MS,
  );
  return { opened, rows };
}

/** The Feed opened as a player opens it: a desktop's Feed place, a phone's place bar. */
async function openTheFeed(browser) {
  await openPlace(browser, HUD_WORDS.feed);
  return readUntil(() => browser.observe().panels.includes(HUD_WORDS.feed), Boolean, SHEET_WAIT_MS);
}

const FEED_ROW_STORIES = `JSON.stringify([...document.querySelectorAll("[data-feed-line]")].map((row) => row.dataset.story))`;

function theClearIsOneRow({ played }) {
  if (!played.opened) return failed(`the ${HUD_WORDS.feed} did not open`, played);
  const clears = played.rows.filter((story) => story === "SitePayout").length;
  if (clears !== 1) return failed(`the Feed shows ${clears} rows for the ruin's clear`, played);
  if (played.rows.includes("BattleEvent"))
    return failed("the attack that cleared the ruin has a row of its own", played);
  return completed(played);
}

function ruinClearedCameraStill({ played }) {
  const { before, after, settled } = played;
  if (!played.attack) return failed("no Attack to press", played);
  if (!after.sent.includes("BattleGuard")) return failed("Attack sent no BattleGuard", played);
  if (after.ruinToken !== null) return failed("the ruin still stands on the map", played);
  if (!settled.armyToken?.includes("4,011")) return failed(`the army's token reads ${settled.armyToken}`, played);
  if (!before.camera) return failed("the page reports no camera", played);
  if (!sameHex(before.camera, settled.camera))
    return failed(`the fight moved the camera from ${JSON.stringify(before.camera)}`, played);
  return completed({
    camera: { before: before.camera, after: settled.camera },
    army: settled.armyToken,
    sent: after.sent,
  });
}

/**
 * The owner's army after its fight, nothing selected, at each zoom step from the closest to the farthest (owner,
 * 2026-10-27: "at a certain zoom level I cant get the hover modal"): its token stands over its own model, and the pointer
 * anywhere on its model, feet to head, opens its plate, at every step; so does every other army drawn, such as the
 * realm's second army beside it in the merge game (owner, 2026-10-28: "again on desktop the hover label disappears at a
 * certain zoom level"). The page reports its world (dev overlays), so each model is hovered where the renderer draws it.
 */
const LAB_HOVER_ZOOM_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "pick-army", play: pickTheSpireArmy, watchMs: 0, verify: spireArmyPicked },
  { name: "hover-every-zoom", play: hoverEveryArmyAtEveryZoom, watchMs: 0, verify: armiesAnswerAtEveryZoom },
];
/**
 * The spire's game on high ground (owner, 2026-10-27: "when exploring a tile thats not empty the tile selection to move
 * bugs"): with the army selected, every tile it is offered is lit above all of the snow, rock and tundra under it, so no
 * lit tile is cut or hidden by its own ground. The page reports its world (dev overlays): the plates as drawn and the
 * ground the renderer samples.
 */
const LAB_HIGH_GROUND_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "pick-army", play: pickTheSpireArmy, watchMs: 1_500, verify: spireArmyPicked },
  { name: "lit-tiles-on-ground", play: readTheLitTiles, watchMs: 0, verify: litTilesClearTheirGround },
  { name: "army-on-ground", play: readTheArmies, watchMs: 0, verify: armiesStandOnTheirGround },
];
const LIT_PLATES = `JSON.stringify(window.__gameRenderer?.worldmapScene?.highlightHexManager.getDebugState() ?? null)`;
const STANDING_ARMIES = `JSON.stringify(window.__gameRenderer?.worldmapScene?.armyManager.getDebugState().armies ?? null)`;
const PLATE_FLOAT_LIMIT = 0.06;

/** The selected army's lit tiles, read as drawn, once their roll-in has ended. */
async function readTheLitTiles({ browser, extraScreenshot }) {
  const lit = await readUntilStill(() => browser.read(LIT_PLATES), SHEET_WAIT_MS);
  extraScreenshot("lit");
  return { plates: lit?.plates ?? null, explores: lit?.exploreCount ?? 0 };
}

function litTilesClearTheirGround({ played }) {
  const { plates, explores } = played;
  if (!plates) return failed("the page does not report its world (window.__gameRenderer): no plate measured");
  if (plates.length === 0) return failed("the selected army is offered no lit tile");
  if (explores === 0) return failed("the selected army is offered no tile to explore: no plate on the fog's floor");
  const buried = plates.filter((plate) => plate.lowest <= 0);
  const floating = plates.filter((plate) => plate.highest > PLATE_FLOAT_LIMIT);
  const clearance = {
    lowest: Math.min(...plates.map((plate) => plate.lowest)),
    highest: Math.max(...plates.map((plate) => plate.highest)),
  };
  if (buried.length > 0)
    return failed(`${buried.length} of ${plates.length} lit plates lie under their own ground`, { buried, clearance });
  if (floating.length > 0)
    return failed(`${floating.length} of ${plates.length} lit plates float over their tile`, { floating, clearance });
  return completed({ plates: plates.length, clearance });
}

async function readTheArmies({ browser }) {
  return { armies: browser.read(STANDING_ARMIES) };
}

function armiesStandOnTheirGround({ played }) {
  const { armies } = played;
  if (!armies?.length) return failed("the page reports no army standing on the map");
  const sunk = armies.filter((army) => army.overGround < 0);
  const floating = armies.filter((army) => army.overGround > PLATE_FLOAT_LIMIT);
  if (sunk.length > 0) return failed(`${sunk.length} of ${armies.length} armies stand under their ground`, { sunk });
  if (floating.length > 0)
    return failed(`${floating.length} of ${armies.length} armies float over their ground`, { floating });
  return completed({ armies });
}

/** Points on an army's model as drawn, its tile (0) to its top (1): the head is where the tile behind lay. */
const MODEL_SHARES = [0.2, 0.6, 1];
/**
 * A point on a model, `share` of the way from its tile to its top on screen, kept a pixel inside the top: the pointer
 * stands on a whole pixel, and one rounded from the top itself may stand over it.
 */
const onTheModel = ({ tile, top }, share) => {
  const inside = Math.min(share, 1 - 1 / Math.max(1, Math.hypot(top.x - tile.x, top.y - tile.y)));
  return { x: tile.x + (top.x - tile.x) * inside, y: tile.y + (top.y - tile.y) * inside };
};
/** Wheel notches from the closest zoom past which the farthest must have been reached. */
const ZOOM_STEPS_MAX = 14;

/** Every army's label in a plate reading. */
const armyLabels = (seen) => seen?.things?.filter((thing) => thing.key?.startsWith("army:")) ?? [];

/**
 * Lets the army go, zooms all the way in, then at each notch out reads every army's token and hovers each army's model,
 * feet to head.
 */
async function hoverEveryArmyAtEveryZoom({ browser, extraScreenshot }) {
  for (let press = 0; press < ESCAPES_TO_DESELECT; press += 1) browser.press("Escape");
  await zoomTheMap(browser, -100, ZOOM_IN_NOTCHES);
  const page = browser.read("JSON.stringify({ width: innerWidth, height: innerHeight })");
  const offsetOf = ({ x, y }) => [Math.round(x - page.width / 2), Math.round(y - page.height / 2)];
  const zooms = [];
  for (let notch = 0; notch <= ZOOM_STEPS_MAX; notch += 1) {
    await parkThePointer(browser);
    const distance = browser.observe().worldmapDistance;
    const armies = [];
    for (const rest of armyLabels(browser.read(PLATES_EXPRESSION))) {
      const hovers = [];
      for (const share of rest.over ? MODEL_SHARES : []) {
        browser.hover(offsetOf(onTheModel(rest.over, share)));
        const seen = await readUntil(
          () => armyLabels(browser.read(PLATES_EXPRESSION)).find((thing) => thing.key === rest.key),
          (label) => label?.open === true,
          HOVER_WAIT_MS * 2,
          { everyMs: HOVER_POLL_MS },
        );
        hovers.push({ share, opened: seen?.open === true });
      }
      await parkThePointer(browser);
      const against = againstTheirThings({ things: [rest] });
      armies.push({ key: rest.key, rest: against.standing[0] ?? null, offModel: against.off.length > 0, hovers });
    }
    extraScreenshot(`zoom-${notch}`);
    zooms.push({ distance, armies });
    if (Math.abs(distance - FARTHEST_CAMERA_DISTANCE) <= CLOSEST_DISTANCE_TOLERANCE) break;
    await zoomTheMap(browser, 100, 1);
  }
  return { zooms };
}

/**
 * From the closest zoom to the farthest, the picked army read at every step, and every army read with its token over its
 * model and its plate open wherever its model is hovered.
 */
function armiesAnswerAtEveryZoom({ played }) {
  const { zooms } = played;
  const near = (distance, target) => Math.abs(distance - target) <= CLOSEST_DISTANCE_TOLERANCE;
  if (!near(zooms[0]?.distance, CLOSEST_CAMERA_DISTANCE) || !near(zooms.at(-1)?.distance, FARTHEST_CAMERA_DISTANCE))
    return failed("the camera did not step from the closest zoom to the farthest", played);
  const picked = `army:${PICKED_ARMY}`;
  const undrawn = zooms.filter((zoom) => !zoom.armies.some((army) => army.key === picked && army.hovers.length > 0));
  if (undrawn.length > 0)
    return failed(`army ${PICKED_ARMY}'s token or model is not read at ${undrawn.length} zooms`, {
      ...played,
      undrawn,
    });
  const readAt = (test) =>
    zooms.flatMap((zoom) => zoom.armies.filter(test).map((army) => ({ distance: zoom.distance, ...army })));
  const off = readAt((army) => !army.rest || army.offModel);
  if (off.length > 0) return failed(`${off.length} army tokens stand off their models`, { ...played, off });
  const closed = readAt((army) => army.hovers.some((hover) => !hover.opened));
  return closed.length === 0
    ? completed(played)
    : failed(`hovering an army's model opens no plate ${closed.length} times`, { ...played, closed });
}

// The open card and its buttons, the commands the lab's chain has been sent, and the army a merge's answer destroyed.
const MERGE_STATE = `JSON.stringify({
  question: document.querySelector('[data-kit-sheet] [role="alertdialog"]')?.getAttribute("aria-label") ?? null,
  sheet: document.querySelector("[data-kit-sheet]")?.getAttribute("aria-label") ?? null,
  buttons: [...(document.querySelector("[data-kit-sheet]")?.querySelectorAll("button") ?? [])].map((button) => button.getAttribute("aria-label") || button.textContent.trim()),
  sent: (window.__labChain?.sent ?? []).map(({ command }) => command.kind),
  destroyed: (window.__labChain?.sent ?? []).flatMap(({ answered }) =>
    answered.filter(({ model, value }) => model === "ExplorerTroops" && value === null).map(({ key }) => Number(key.split(":")[1]))),
})`;
// Each army's token drawn at rest, and the tile under it, as offsets from the screen's centre.
const ARMY_TILES = `JSON.stringify(Object.fromEntries([...document.querySelectorAll('.mp-at[data-key^="army:"]')]
  .filter((slot) => slot.querySelector(".mp-token") && getComputedStyle(slot).display !== "none")
  .map((slot) => {
    const token = slot.firstElementChild.getBoundingClientRect();
    return [slot.dataset.key.split(":")[1], [
      Math.round(token.left + token.width / 2 - innerWidth / 2),
      Math.round(token.top + token.height / 2 + ${TOKEN_ABOVE_TILE_PX} - innerHeight / 2),
    ]];
  })))`;

/** Picks each army from the HUD until the map has the spire's selected: the camera comes onto it. */
async function pickTheSpireArmy({ browser }) {
  const armies = browser.armies();
  for (const { label } of armies) {
    await pickArmy(browser, label);
    if (browser.observe().selection?.army?.id === PICKED_ARMY) return { armies, army: label };
  }
  return { armies, army: null };
}

function spireArmyPicked({ played }) {
  return played.army ? completed(played) : failed(`no army on the HUD selects army ${PICKED_ARMY}`, played);
}

/** Notes both armies' tiles from their tokens at rest, then right-clicks the other army's, as a player opens the card. */
async function openTheMerge({ browser }, tiles) {
  await parkThePointer(browser);
  tiles.byArmy = browser.read(ARMY_TILES);
  const other = Object.keys(tiles.byArmy).find((id) => Number(id) !== PICKED_ARMY);
  if (!other) return { tiles: tiles.byArmy, state: null };
  browser.rightClick(tiles.byArmy[other]);
  const state = await readUntil(
    () => browser.read(MERGE_STATE),
    (shown) => shown.sheet !== null,
    MERGE_WAIT_MS,
  );
  return { tiles: tiles.byArmy, state };
}

function mergeCardOpen({ played }) {
  if (Object.keys(played.tiles ?? {}).length !== 2)
    return failed("the map does not draw the realm's two armies", played);
  if (!played.state?.sheet) return failed("the right-click on the other army opened no card", played);
  const merge = played.state.buttons.find((text) => text.startsWith("Merge into"));
  return merge ? completed({ ...played, merge }) : failed("the card offers no Merge", played);
}

/**
 * Presses the card's Merge and, when the button then asks again with the training the merge loses, that button too; then waits
 * for the chain's answer to leave the realm one army.
 */
async function pressMerge({ browser }) {
  const before = browser.read(MERGE_STATE);
  const merge = before.buttons.find((text) => text.startsWith("Merge into"));
  if (merge) browser.click(merge);
  const asked = await readUntil(
    () => browser.read(MERGE_STATE),
    (shown) => shown.sent.length > 0 || shown.question !== null,
    MERGE_WAIT_MS,
  );
  const confirm = asked.question;
  const confirmButton = confirm && browser.read(MERGE_CONFIRM_BUTTON);
  if (confirmButton) browser.tap(confirmButton.offset);
  const after = await readUntil(
    () => ({ ...browser.read(MERGE_STATE), armies: browser.armies() }),
    (shown) => shown.destroyed.length === 1 && shown.armies.length === 1,
    MERGE_WAIT_MS,
  );
  return { merge, confirm, before, after };
}

/** The merge asked again only where it loses stronger Logistics training, in those words; it sent the transfer, and only the army tapped is left. */
function mergedIntoTheTapped({ played }, confirm) {
  if (!played.merge) return failed("no Merge to press", played);
  if (played.confirm !== confirm)
    return failed(
      confirm ? `the merge never asked "${confirm}"` : `a merge that loses no training asked "${played.confirm}"`,
      played,
    );
  if (!played.after.sent.includes("ManageTroops")) return failed("Merge sent no troop transfer", played);
  if (played.after.destroyed.length !== 1) return failed("the chain's answer destroyed no army", played);
  if (played.after.destroyed[0] !== PICKED_ARMY)
    return failed(`the merge kept the army picked, not army ${played.after.destroyed[0]} it was merged into`, played);
  if (played.after.armies.length !== 1)
    return failed(`the HUD lists ${played.after.armies.length} armies after the merge`, played);
  return completed({
    merge: played.merge,
    confirm: played.confirm,
    sent: played.after.sent,
    destroyed: played.after.destroyed[0],
    left: played.after.armies,
  });
}

/** Rests the pointer off the armies, then hovers a tile, and reads the labels drawn. */
async function hoverAndRead(browser, extraScreenshot, offset, name) {
  await parkThePointer(browser);
  browser.hover(offset);
  const plates = await readUntil(
    () => browser.read(PLATES_EXPRESSION),
    (shown) => openArmyPlates(shown).length > 0,
    HOVER_WAIT_MS * 2,
    { everyMs: HOVER_POLL_MS },
  );
  return { plates, shot: extraScreenshot(name) };
}

/** Hovers the survivor's tile or the one the merge emptied, both noted before the merge. */
async function hoverTheTileOf({ browser, extraScreenshot }, tiles, which) {
  const [emptied] = browser.read(MERGE_STATE).destroyed;
  const survivor = Object.keys(tiles.byArmy ?? {})
    .map(Number)
    .find((id) => id !== emptied);
  const offset = tiles.byArmy?.[which === "survivor" ? survivor : emptied];
  if (!offset) return { which, survivor, emptied, offset: null };
  return { which, survivor, emptied, offset, ...(await hoverAndRead(browser, extraScreenshot, offset, which)) };
}

/** Lets the army go (Escape), then hovers its tile, found under its token. */
async function hoverTheArmyAtRest({ browser, extraScreenshot }) {
  for (let press = 0; press < ESCAPES_TO_DESELECT; press += 1) browser.press("Escape");
  await parkThePointer(browser);
  const offset = browser.read(ARMY_TILES)[PICKED_ARMY] ?? null;
  const selected = browser.observe().selection?.army ?? null;
  if (!offset) return { survivor: PICKED_ARMY, offset, selected };
  return { survivor: PICKED_ARMY, offset, selected, ...(await hoverAndRead(browser, extraScreenshot, offset, "army")) };
}

const openArmyPlates = (plates) =>
  (plates?.things ?? []).filter((thing) => thing.kind === "plate" && thing.open && thing.key?.startsWith("army:"));

function survivorPlateOpens({ played }) {
  const opened = openArmyPlates(played.plates).map(({ key, text }) => ({ key, text }));
  const shown = { survivor: played.survivor, offset: played.offset, selected: played.selected, opened };
  if (!played.offset) return failed(`no token drawn for army ${played.survivor}`, shown);
  return opened.some(({ key }) => key === `army:${played.survivor}`)
    ? completed(shown)
    : failed(`hovering army ${played.survivor}'s tile opens no plate for it`, shown);
}

function noArmyPlateOpens({ played }) {
  const opened = openArmyPlates(played.plates).map(({ key, text }) => ({ key, text }));
  const shown = { survivor: played.survivor, emptied: played.emptied, offset: played.offset, opened };
  if (!played.offset) return failed("no tile noted for the emptied army", shown);
  return opened.length === 0 ? completed(shown) : failed("the emptied tile opens an army's plate", shown);
}

const labDayTurn = (scenario) => ({
  mode: "frontier",
  lab: scenario,
  chainId: "0x1ab9",
  gameId: 1,
  card: FRONTIER.card,
});

/**
 * Realm 7's day 2 ending on prod's recorded history (src/lab/game/day-turn-scenario.ts), in the session (day-turn,
 * day-turn-slow) or before it opened (day-later, day-later-short), the map opened where the realm stood on day 2: the
 * summary rises with what the player's history gives of day 2, and Continue brings the camera onto the realm's day-3
 * site.
 */
const labDayTurnSteps = (expected) => [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "day-summary", play: readTheDaySummary, watchMs: 0, verify: summaryShows(expected) },
  { name: "continue", play: continueIntoTheNewDay, watchMs: 0, verify: cameraOnTheNewSite },
];

/** Prod's leading player's own day 2: 35 reveals and 5 sites cleared, paying 7,246 Essence and 524 Labor. */
const RECORDED_DAY_2 = {
  totals: ["35Reveals", "5Sites cleared", "+524Labor", "+7.2KEssence"],
  notice: null,
};
/** Day 2 past the history read: each total a dash, and the card says why. */
const DAY_2_OUT_OF_REACH = {
  totals: ["—Reveals", "—Sites cleared", "—Labor", "—Essence"],
  notice: wordAt("dayTotalsUnknown"),
};
/** Realm 7's site on day 3 of the lab's calendar: its region's column, four regions a day down (contract hexes). */
const LAB_DAY_3_SITE = { col: 650, row: 850 };
/** The live turn waits for the day's last seconds and the mist, and a slow history for its answer after the moment. */
const DAY_SUMMARY_WAIT_MS = 90_000;
const NEW_DAY_WAIT_MS = 20_000;
/** The camera's hex is reported at most every 100 ms. */
const CAMERA_REPORT_MS = 1_000;
const DAY_END_STATE = `JSON.stringify({
  phase: document.querySelector("[data-day-end]")?.dataset.dayEnd ?? "day",
  card: document.querySelector("section[aria-label$=' complete']")?.getAttribute("aria-label") ?? null,
  totals: [...document.querySelectorAll("section[aria-label$=' complete'] [data-total]")].map((cell) => cell.textContent),
  notice: document.querySelector("section[aria-label$=' complete'] .ui-notice")?.textContent ?? null,
  camera: window.__eternumMapSelection?.camera ?? null,
})`;

/** Waits for the ended day's summary over the map, and reads it and where the camera looks. */
async function readTheDaySummary({ browser }) {
  return readUntil(
    () => browser.read(DAY_END_STATE),
    (shown) => shown.card !== null,
    DAY_SUMMARY_WAIT_MS,
  );
}

function summaryShows(expected) {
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

/** Presses Continue, waits for the screen to come back up on the new day, and reads where the camera looks. */
async function continueIntoTheNewDay({ browser }) {
  const before = browser.read(DAY_END_STATE);
  browser.run(["click", DAY_SUMMARY_GO_ON]);
  await readUntil(
    () => browser.read(DAY_END_STATE),
    (shown) => shown.phase === "day",
    NEW_DAY_WAIT_MS,
  );
  await cameraAtRest(browser);
  return { before, after: browser.read(DAY_END_STATE) };
}

/** The screen back up on the new day with the camera on the realm's site that day. */
const cameraOnSite =
  (site, day) =>
  ({ played }) => {
    const { before, after } = played;
    if (after.phase !== "day") return failed(`the screen is still on the day's end (${after.phase})`, played);
    const on = after.camera;
    if (!on || Math.abs(on.col - site.col) > 1 || Math.abs(on.row - site.row) > 1)
      return failed(
        `the camera looks at ${JSON.stringify(on)}, not the realm's ${day} site ${JSON.stringify(site)}`,
        played,
      );
    return completed({ before: before.camera, after: on, site });
  };

const cameraOnTheNewSite = cameraOnSite(LAB_DAY_3_SITE, "day-3");

/**
 * The owner's phone (owner, 2026-10-25: "eventually I go back to mobile and it doesnt reload the map I get a black
 * screen"): in the game a minute before day 2 ends, the tab goes to the background (its window minimized, the page then
 * frozen as a phone freezes it), losing its WebGL context as a phone takes it, and Herald's stream goes silent with its
 * socket still open; past the day's end the tab comes back. On WebGL the lost context must boot the page again and the
 * map draw; on WebGPU, whose device this machine keeps, the silent stream must be dropped and resumed. Either way the
 * day's summary shows and Continue brings the camera onto the realm's day-3 site.
 */
function labDayTurnAsleepSteps() {
  /** The night, from the tab going away to the map drawn again: the later steps read what the sleep left. */
  const night = {};
  return [
    { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
    {
      name: "tab-sleeps",
      // Each run's night replaces the one before.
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

/**
 * A device arriving in day 3 with no summary to read (day-later-quiet: day 2 not played; day-later-played-on: the player
 * played on in day 3 on another device): the day's end still plays, and behind its black the camera comes onto the
 * realm's day-3 site.
 */
const labDayLaterNoSummarySteps = [
  { name: "enter-on-map", watchMs: 0, verify: inScene("map") },
  { name: "into-the-new-day", play: waitForTheNewDay, watchMs: 0, verify: cameraOnTheNewSiteWithNoSummary },
];

/** Long enough past day 2's end, the tab put away up to a minute before it, for the end to pass while it sleeps. */
const ASLEEP_MS = 80_000;
/** The page boots again and its history answers after the tab is back. */
const WOKEN_WAIT_MS = 90_000;
const DAY_END_PASS_MS = 20_000;
const WINDOW_STATE_WAIT_MS = 5_000;
/** A pixel this dark (0–255 grey) is the black of an undrawn canvas, below the map's darkest drawn ground. */
const DARK_LEVEL = 12;
/** The share of the band an undrawn map leaves black past what the map before the night did. */
const BLACK_MAP_SHARE = 0.5;
/** The map's middle band on a phone, clear of the HUD's top strip and its foot. */
const MAP_BAND = { left: 0.1, top: 0.3, width: 0.8, height: 0.3 };

/** What the tab is as it goes away: the game's GPU, Herald's streams and the page's load. */
const TAB_STATE = `JSON.stringify({
  visibility: document.visibilityState,
  gpu: document.getElementById("main-canvas")?.getContext("webgl2") ? "webgl2" : "webgpu",
  streams: window.__labChain?.streams ?? null,
  loadedAt: performance.timeOrigin,
})`;
/** The phone puts the tab away: its WebGL context is lost, if it has one, and Herald's stream goes silent. */
const TAB_GOES_AWAY = `(() => {
  const lost = document.getElementById("main-canvas")?.getContext("webgl2")?.getExtension("WEBGL_lose_context");
  lost?.loseContext();
  window.__labChain?.silence();
  return JSON.stringify({ visibility: document.visibilityState, contextLost: Boolean(lost) });
})()`;

/** The driven page's value for an expression, read through DevTools: it reaches a page that is not the front tab. */
async function readInPage(devTools, expression) {
  const { result } = await devTools.send("Runtime.evaluate", { expression, returnByValue: true });
  return JSON.parse(result.value ?? "null");
}

/**
 * The map's middle band in a screenshot of the page: its share of near-black pixels. A lost canvas draws nothing, so the
 * band is black but for the labels and HUD over it.
 */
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

function tabShown(devTools, visibility) {
  const shown = () => readInPage(devTools, "JSON.stringify(document.visibilityState)").catch(() => null);
  return readUntil(shown, (state) => state === visibility, WINDOW_STATE_WAIT_MS);
}

/** The window the page is drawn in, minimized (the page hidden) or brought back (shown). */
async function setWindowState(devTools, windowState) {
  const { windowId } = await devTools.sendToBrowser("Browser.getWindowForTarget", { targetId: devTools.targetId });
  await devTools.sendToBrowser("Browser.setWindowBounds", { windowId, bounds: { windowState } });
}

/**
 * Puts the tab away a while: its window minimized, the game's GPU and Herald's stream gone as a phone loses them, the
 * page frozen; then the tab is left asleep past the day's end.
 */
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

/**
 * Brings the tab back: the page let run, its window shown again; then waits for the ended day's summary. The context
 * loss the sleep provoked is logged by the client as an error, which is this step's outcome.
 */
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

/** A read of the day's end that a page booting again may not answer yet. */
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

/** The map drawn after the night as before the tab went away: its middle band no more black than it was, near enough. */
function mapDrawsAsBeforeSleep(played, night) {
  const awake = night.mapAwake;
  if (played.dark > awake.dark + BLACK_MAP_SHARE)
    return failed(`the map is black (${played.dark} of its middle band, ${awake.dark} before the tab slept)`, {
      awake,
      drawn: played,
    });
  return completed({ awake, drawn: played });
}

/** Reads the day's end through its phases until its summary shows or the day is back up, for at most `timeoutMs`. */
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

/** Waits for the day's end a device arriving in a new day goes through, and reads where the camera then looks. */
function waitForTheNewDay(context) {
  return waitForADayTurn(DAY_END_PASS_MS)(context);
}

function cameraOnTheNewSiteWithNoSummary({ played }) {
  if (played.after.card !== null) return failed(`a summary shows (${played.after.card}) for a day not played`, played);
  const camera = cameraOnTheNewSite({ played });
  return camera.status === "completed" ? completed({ ...camera, phases: played.phases }) : camera;
}

/** The lab opens the game 30 s before day 1, and the turn's mist and black follow: past both, whatever the boot took. */
const SEASON_OPENS_WAIT_MS = 60_000;
/**
 * A player in the season before its first day (src/lab/game/season-opens-scenario.ts), as dev's game 6 was entered on
 * 10-26: the map draws while their realm has no site yet, then day 1's turn plays, with no summary for a day before the
 * season, and leaves the camera on the realm's first site.
 */
const LAB_SEASON_OPENS_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "into-day-1", play: waitForADayTurn(SEASON_OPENS_WAIT_MS), watchMs: 0, verify: dayOneTurnedOntoTheRealm },
];
/** Realm 7's site on day 1 of the lab's calendar: its region's column, the first row of regions (contract hexes). */
const LAB_DAY_1_SITE = { col: 650, row: 50 };
const cameraOnTheFirstSite = cameraOnSite(LAB_DAY_1_SITE, "day-1");

function dayOneTurnedOntoTheRealm({ played }) {
  if (played.phases.length < 2) return failed("day 1 began with no turn played", played);
  if (played.after.card !== null) return failed(`a summary shows (${played.after.card}) before any day`, played);
  const camera = cameraOnTheFirstSite({ played });
  return camera.status === "completed" ? completed({ ...camera, phases: played.phases }) : camera;
}

/** The step lists a run can play, by name, each with its game; a run plays its role's list unless it names another. */
const STILL_MS = 6_000;

/**
 * The realm view as a player first meets it: the game entered on its map (a cold cache, as a first visit), the first
 * press of Realm (the realm's models, ground and props load now), the realm held still, back to the map, the realm
 * again, and the realm's address loaded again (a warm HTTP cache; the map boots first and hands off). A lab game is
 * opened again on its realm, its chain being the tab's. Each step reports its downloads, GPU work, long frames, the
 * frames where the drawn scene changed and the scene marks (requested, presentable); `--viewport 390x844` plays it at
 * a phone's size.
 */
const realmLoadSteps = (labScenario = null) => [
  { name: "map-still", play: holdStill, watchMs: 0, verify: inScene("map") },
  { name: "first-realm", play: goTo("Realm", "hex"), watchMs: 0, verify: inScene("hex") },
  { name: "realm-still", play: holdStill, watchMs: 0, verify: inScene("hex") },
  { name: "back-to-map", play: goTo("Map", "map"), watchMs: 0, verify: inScene("map") },
  { name: "realm-again", play: goTo("Realm", "hex"), watchMs: 0, verify: inScene("hex") },
  { name: "reload-on-realm", play: reloadOn("Realm", "hex", labScenario), watchMs: 0, verify: inScene("hex") },
];

async function holdStill() {
  await watchFor(STILL_MS);
  return {};
}

/**
 * The page's address loaded again in the same browser, as a player's refresh: it is playable on `place` again. A lab
 * game is opened again on that scene, its chain being the tab's. Returns the new page's entry milestones (warm cache).
 */
function reloadOn(place, scene, labScenario = null) {
  const reload = labScenario
    ? `(() => {
        const lab = new URL("/lab/game", location.origin);
        lab.searchParams.set("scenario", ${JSON.stringify(labScenario)});
        lab.searchParams.set("scene", ${JSON.stringify(scene)});
        for (const [key, value] of new URLSearchParams(location.search)) {
          if (key === "rendererMode" || key === "dev") lab.searchParams.set(key, value);
        }
        setTimeout(() => location.assign(lab), 0);
      })()`
    : "setTimeout(() => location.reload(), 0)";
  return async ({ browser }) => {
    const before = browser.observe();
    browser.run(["eval", reload]);
    const back = await waitFor(
      browser,
      (seen) => seen.timeOrigin !== before.timeOrigin && seen.playable && isIn(seen, place, scene),
      PLAYABLE_WAIT_MS,
    );
    if (back) await watchFor(SCENE_HOLD_MS);
    return {
      reloaded: browser.observe().timeOrigin !== before.timeOrigin,
      milestones: browser.read("JSON.stringify(window.__eternumGameEntryTimeline ?? [])"),
    };
  };
}

/**
 * The game entered, cold then warm, and what keeps running once it is: the boot (a fresh profile), then a still window
 * read for the frame callbacks, timers, CSS animations, hidden full-screen layers and canvases still alive after the
 * doorway handed off, then the same address loaded again from the HTTP cache and the same read. A player enters through
 * the home page's card (`--player`), a spectator by the Watch link; the lab's built Kingdom needs no live game.
 */
const entrySteps = (labScenario = null) => [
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

/**
 * Two readings of what the page keeps running, a still window apart (`compareCensus`), and the first seconds of play
 * after the doorway dropped, judged from one continuous frame record (`judgeAfterDoorway`). The record is kept beside
 * its judgment, so the judgment can be replayed from what was observed.
 */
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

/** The page time the doorway dropped at on this page (a reload has its own), or null. */
const DISMISSED_AT_EXPRESSION = `JSON.stringify(
  (window.__eternumGameEntryTimeline ?? []).find((milestone) => milestone.name === "overlay-dismissed")?.timestamp ?? null
)`;

const GAME_SESSION_MS = 10 * 60_000;
const LAB_PAGE_SESSION_MS = 3 * 60_000;
const WATCH_IDLE_MS = 15 * 60_000;
const WATCH_PLAY_MS = 15 * 60_000;
const HIDDEN_TAB_MS = 60_000;
const SESSION_FAILED_MOVES_IN_A_ROW = 3;
const SESSION_PAN_KEYS = ["KeyD", "KeyS", "KeyA", "KeyD", "KeyS", "KeyD", "KeyS", "KeyD"];
const SESSION_PAN_KEY_MS = 2_000;
const LAB_DRAG_MOVES = 12;
const LAB_WHEEL_NOTCHES = 8;
const LAB_WHEEL_GAP_MS = 120;

const panTheMapForTheSession = {
  name: "pan",
  play: async ({ browser }) => {
    browser.run(["eval", `void window.__playtest.pan(${JSON.stringify(SESSION_PAN_KEYS)}, ${SESSION_PAN_KEY_MS})`]);
    await watchFor(SESSION_PAN_KEYS.length * SESSION_PAN_KEY_MS + POLL_MS);
  },
};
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

const GAME_SESSION_MOVES = [panTheMapForTheSession, zoomTheMapForTheSession, openTheRealmAndComeBack];
const LIVE_SESSION_MOVES = [panTheMapForTheSession, zoomTheMapForTheSession, travelToOtherRealms];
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

const firstEntrySteps = () => {
  const shared = { game: null, aspect: null };
  return [
    rehearsalStep({ name: "found-a-realm", play: (context) => foundHostRealm(context, shared) }),
    { ...FRONTIER_MAP.opening[0], name: "on-map", play: goTo("Map", "map") },
    rehearsalStep({
      name: "deploy-and-explore",
      play: (context) => sendOneOrder(context, REHEARSAL_WORDS.explore),
      sends: 0,
    }),
  ];
};

const exploreBesideTheArmy = { name: "explore", play: exploreBesideArmy };
const PLAYER_SESSION_MOVES = [...LIVE_SESSION_MOVES, openTheRealmAndComeBack, exploreBesideTheArmy];

const perfSessionSteps = (moves, labScenario = null) => [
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

const memorySessionSteps = (moves) =>
  MEMORY_CHECKPOINT_MINUTES.flatMap((minute, index) => {
    const heap = { name: `heap-${minute}`, play: saveHeapSnapshot, watchMs: 0, verify: heapSnapshotSaved };
    if (index === 0) return [heap];
    const playedMs = (minute - MEMORY_CHECKPOINT_MINUTES[index - 1]) * 60_000;
    const session = { name: `play-to-${minute}`, play: playSession(moves, playedMs), watchMs: 0 };
    return [{ ...session, verify: sessionPlayed(inScene("map")) }, heap];
  });

const RELOADS_IN_A_ROW = 10;

const reloadsInARow = () =>
  Array.from({ length: RELOADS_IN_A_ROW }, (_, index) => ({
    name: `reload-${index + 1}`,
    play: reloadOn("Map", "map"),
    watchMs: 0,
    opensPage: true,
    verify: inScene("map"),
  }));

const LAB_PAGE_PERF_STEPS = [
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
const OTHER_DEVICE_MOVES = [exploreBesideTheArmy, panTheMapForTheSession];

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

const awaySteps = ({ name, asleep, ms, elsewhere = null, inAnotherTab = false }) => {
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

const resumeSteps = (aways) => [...entrySteps(), ...aways.flatMap(awaySteps)];

const IDLE_AWAYS = [
  { name: "hidden-15min", asleep: false, ms: 15 * 60_000 },
  { name: "asleep-15min", asleep: true, ms: 15 * 60_000 },
];

const reloadWatchSteps = (moves) => [
  { name: "idle", play: idleThenHideTheTab, watchMs: 0, verify: inScene("map") },
  { name: "play", play: playSession(moves, WATCH_PLAY_MS), watchMs: 0, verify: sessionPlayed(inScene("map")) },
];

export const UNMEASURED_COMMANDS = {
  Battle:
    "lab-deep-army-battle checks army-vs-army attacks in the Deep on desktop and phone; no lab-actions step times it",
  InteractSite: "lab-map-sites checks a Well and a Shrine on desktop and phone; no lab-actions step times it",
  ClaimDailyQuest: "lab-daily-quest checks collection on desktop and phone; no lab-actions step times it",
  ApplyRelic: "army relic activation has a control, but no lab-actions step times it",
  BuyItem: "shop item purchase is covered by shop-sheet.test.tsx and shop-scenario.ts; no lab-actions step times it",
  BuyGiftSeal:
    "gift Seal purchase is covered by shop-sheet.test.tsx and shop-scenario.ts; no lab-actions step times it",
  MarkGameSettled:
    "sent by the value relay's operator once a season's game has ended (apps/value-relay), never by a player",
  SetEntityName: "no control in the game sends it",
  SetRealmSkin:
    "sent from the app's Cosmetics page outside a match (shell/cosmetics/realm-skin-equip.ts); the lab-actions lists time presses on the lab game's map, and no list drives an app page yet",
};

/**
 * Places shared out of the player's view, opened from their messages and left again (the lab's far-place game: the
 * neighbour's realm and army, which the player's Herald scope does not carry, shared in Global). Playtest 29 October
 * 2026, B5.
 */
const FAR_PLACE_STEPS = [
  { name: "enter-on-map", watchMs: 8_000, verify: inScene("map") },
  { name: "open-far-realm", play: openTheFarPlace("structure"), watchMs: 0, verify: openedTheFarPlace("structure") },
  { name: "leave-far-realm", play: leaveTheFarVisit, watchMs: 0, verify: leftForHome },
  { name: "open-far-army", play: openTheFarPlace("army"), watchMs: 0, verify: openedTheFarPlace("army") },
  { name: "leave-far-army", play: leaveTheFarVisit, watchMs: 0, verify: leftForHome },
];

/**
 * Deploy a small army through the normal dock, then delete it from its panel's trash: Cancel keeps it, and the
 * confirm's Delete removes it for good.
 */
function armyManagementSteps() {
  let armyId;
  const count = (browser) =>
    browser.read(
      `JSON.stringify(document.querySelector('.mp-at[data-key="army:${armyId}"] .mp-count')?.textContent ?? null)`,
    );
  /** The sheet's button named verb (the trash by its label), or the delete confirm's with `asked`. */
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
        if (onADesktop()) return { armyId, troops: count(browser) };
        browser.click(`${arrived.label}: details`);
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

const BARRACKS = "Barracks";
const BUILD_BARRACKS_STEP = {
  name: "build-barracks",
  play: async ({ browser }) => {
    const built = await buildOnAnOpenPlot({ browser }, BARRACKS);
    if (!built.plot) return built;
    await readUntil(() => browser.read(SHEET_NAME) !== "Build", Boolean, ORDER_OUTCOME_WAIT_MS);
    browser.press("Escape");
    browser.tap(built.plot);
    const sheet = await readUntil(
      () => browser.read(SHEET_NAME),
      (name) => name === BARRACKS,
      SHEET_WAIT_MS,
    );
    return { ...built, sheet };
  },
  watchMs: 3_000,
  verify: ({ played }) =>
    played.sheet === BARRACKS ? completed(played) : failed("Barracks did not appear on the chosen plot", played),
};

const REHEARSAL_WORDS = {
  startAdventure: wordAt("sharedLink.play"),
  copyLink: wordAt("invite.copy"),
  join: (aspect) => wordTemplateAt("aspectStep.join", [aspect]),
  invited: wordAt("aspectStep.invited"),
  enter: wordAt("spire.enter"),
  move: wordAt("move"),
  explore: wordAt("explore"),
  attack: wordAt("deep.attack"),
  forecasts: {
    lost: wordAt("fight.armyLost"),
    holds: wordAt("fight.holds"),
    victory: wordAt("fightResult.victory"),
  },
  take: wordAt("deep.take"),
};
const JOIN_PREFIX = REHEARSAL_WORDS.join("");

const DEEP_SITE_KEYS = new Set(DEEP_SITE_NAMES.map(({ name }) => name));

const DEEP_SITE_PLATES = `JSON.stringify(${DEEP_SITE_SLOTS}.flatMap((slot) => {
    if (getComputedStyle(slot).display === "none" || !slot.firstElementChild) return [];
    const box = slot.firstElementChild.getBoundingClientRect();
    if (box.left < 0 || box.right > innerWidth || box.top < 0 || box.bottom > innerHeight) return [];
    return [{ key: slot.getAttribute("data-key"),
      token: [Math.round(box.left + box.width / 2 - innerWidth / 2), Math.round(box.bottom + ${SITE_MODEL_BELOW_PLATE} - innerHeight / 2)] }];
  }))`;

const DEEP_SITE_CARD = `JSON.stringify((() => {
  const sheet = document.querySelector("[data-kit-sheet]");
  return {
    name: sheet?.getAttribute("aria-label") ?? null,
    text: sheet?.textContent ?? "",
    holder: sheet?.querySelector("[data-deep-side]")?.dataset.deepSide ?? null,
    guard: sheet?.querySelector("[data-deep-guard]")?.dataset.deepGuard ?? null,
    occupiedSlots: sheet?.querySelectorAll("[data-deep-guards] [data-guard-slot]").length ?? null,
    buttons: [...(sheet?.querySelectorAll("button:not([disabled])") ?? [])].map((button) => button.getAttribute("aria-label") || button.textContent.trim()),
  };
})())`;

async function selectArmy(browser, army) {
  for (const { label } of browser.armies()) {
    await pickArmy(browser, label);
    if (browser.observe().selection?.army?.id === army) return true;
  }
  return false;
}

function s1RehearsalSteps() {
  const shared = {
    game: null,
    aspect: null,
    link: null,
    deepArmy: null,
    allyDeepArmy: null,
  };
  return [
    rehearsalStep({ name: "found-the-host-realm", play: (context) => foundHostRealm(context, shared) }),
    rehearsalStep({ name: "answer-a-standing-oath", play: answerAStandingOath, sends: 0 }),
    { ...FRONTIER_MAP.opening[0], name: "host-on-map", play: goTo("Map", "map") },
    rehearsalStep({ name: "copy-the-invite-link", play: (context) => copyInviteLink(context, shared), sends: 0 }),
    rehearsalStep({
      name: "ally-founds-from-the-invite",
      as: "ally",
      play: (context) => foundFromInvite(context, shared),
    }),
    rehearsalStep({
      name: "ally-shares-the-aspect",
      as: "ally",
      play: (context) => readOwnAspect(context, shared),
      sends: 0,
    }),
    { ...FRONTIER_MAP.opening[0], name: "ally-on-map", as: "ally", play: goTo("Map", "map") },
    rehearsalStep({
      name: "ally-sends-an-army",
      as: "ally",
      play: (context) => sendOneOrder(context, REHEARSAL_WORDS.explore),
      sends: 0,
    }),
    rehearsalStep({ name: "ally-fights-on-the-surface", as: "ally", play: fightOnTheSurface, sends: 0 }),
    { name: "ally-opens-realm", as: "ally", play: goTo("Realm", "hex"), watchMs: 3_000, verify: inScene("hex") },
    rehearsalStep({ name: "ally-builds-a-barracks", as: "ally", play: buildABarracksOnce }),
    { ...FRONTIER_MAP.opening[0], name: "ally-back-on-map", as: "ally", play: goTo("Map", "map") },
    { name: "open-realm", play: goTo("Realm", "hex"), watchMs: 3_000, verify: inScene("hex") },
    rehearsalStep({ name: "build-barracks", play: buildABarracksOnce }),
    { ...FRONTIER_MAP.opening[0], name: "back-on-map", play: goTo("Map", "map") },
    rehearsalStep({
      name: "send-an-army",
      play: (context) => sendOneOrder(context, REHEARSAL_WORDS.explore),
      sends: 0,
    }),
    rehearsalStep({ name: "fragment-spends-are-off", play: fragmentSpendsAreOff, sends: 0 }),
    rehearsalStep({ name: "fight-on-the-surface", play: fightOnTheSurface, sends: 0 }),
    rehearsalStep({ name: "enter-the-deep", sends: 0, play: (context) => enterTheDeep(context, shared, "deepArmy") }),
    rehearsalStep({
      name: "fight-a-beast",
      play: (context) => actAtADeepSite(context, shared, "deepArmy", BEAST_SITE),
    }),
    rehearsalStep({
      name: "ally-enters-the-deep",
      sends: 0,
      as: "ally",
      play: (context) => enterTheDeep(context, shared, "allyDeepArmy"),
    }),
    rehearsalStep({
      name: "ally-fights-a-guard",
      as: "ally",
      play: (context) => actAtADeepSite(context, shared, "allyDeepArmy", RIVAL_SITE),
    }),
    rehearsalStep({
      name: "ally-takes-an-empty-site",
      as: "ally",
      play: (context) => actAtADeepSite(context, shared, "allyDeepArmy", EMPTY_SITE),
    }),
  ];
}

function s1TestnetSteps() {
  const shared = { game: null, aspect: null };
  return [
    rehearsalStep({ name: "found-the-host-realm", play: (context) => foundHostRealm(context, shared) }),
    { ...FRONTIER_MAP.opening[0], name: "host-on-map", play: goTo("Map", "map") },
    rehearsalStep({
      name: "send-an-army",
      play: (context) => sendOneOrder(context, REHEARSAL_WORDS.explore),
      sends: 0,
    }),
    rehearsalStep({ name: "fragment-spends-are-off", play: fragmentSpendsAreOff, sends: 0 }),
  ];
}

function rehearsalStep({ name, as, play, sends = 1 }) {
  return {
    name,
    as,
    watchMs: 0,
    play: async (context) => {
      const before = context.browser.read(SENT_ACTIONS);
      const played = await play(context);
      if (played.blocked || played.failed || played.already || sends === 0) return played;
      const sent = await readUntil(
        () => sentSince(before, context.browser.read(SENT_ACTIONS)),
        (actions) => actions.length >= sends,
        ORDER_OUTCOME_WAIT_MS,
      );
      const receipts = await receiptsOf(context.owner, gameShardOf(context.browser), sent);
      return { ...played, receipts };
    },
    verify: ({ played }) => {
      if (played.blocked) return blocked(played.blocked, played);
      if (played.failed) return failed(played.failed, played);
      if (sends === 0 || played.already) return completed(played);
      if (played.receipts.length < sends)
        return failed(`the page sent ${played.receipts.length} of the step's ${sends} actions`, played);
      if (!allApplied(played.receipts)) return failed("the chain did not apply every action the step sent", played);
      return completed(played);
    },
  };
}

async function foundHostRealm(context, shared) {
  const seated = await takeASeat(context, shared);
  return seated.already ? seated : { ...seated, ...(await knightsAtHome(context.browser)) };
}

async function takeASeat({ browser }, shared) {
  const cards = await readUntil(
    () => browser.read(ASPECT_CARDS),
    (shown) => shown.length === 4 && shown.every(({ open }) => open),
    PLAYABLE_WAIT_MS,
  );
  const orders = cards.length === 4 ? await chooseAspect(browser, cards[0].label) : null;
  await waitFor(browser, (seen) => seen.playable, PLAYABLE_WAIT_MS);
  shared.game = gameShardOf(browser);
  if (!orders) return { already: "the host founded in this game earlier", game: shared.game };
  shared.aspect = cards[0].label.slice(JOIN_PREFIX.length);
  return { aspect: shared.aspect, orders, game: shared.game };
}

function seatThen(step) {
  const shared = { game: null, aspect: null };
  return [rehearsalStep({ name: "seat-in-the-game", play: (context) => takeASeat(context, shared) }), step];
}

async function knightsAtHome(browser) {
  const docked = browser.armies();
  const deploy = await offeredDeploy(browser);
  browser.press("Escape");
  if (docked.length > 0)
    return { docked, deploy, failed: "the founded realm docks an army: its Knights start at home" };
  if (!offersItsKnightsOut(deploy)) return { deploy, failed: "the founded realm offers no Knights at home to deploy" };
  return { deploy };
}

async function chooseAspect(browser, label) {
  browser.click(label);
  return chooseFirstOrder(browser);
}

async function openTheSeason(browser) {
  await openPlace(browser, HUD_WORDS.season);
  return readUntil(
    () => browser.read(RACE_BOARD_STATE),
    (state) => state.race.visible,
    PLAYABLE_WAIT_MS,
  );
}

const REFERRALS_INVITE = "[data-referrals-invite]";
const REFERRALS_LINES = `JSON.stringify([...document.querySelectorAll(${JSON.stringify(`${REFERRALS_INVITE} p`)})].map((line) => line.textContent))`;

function readerOfTheAspectFriendsStartIn() {
  const startsIn = aspects.map(({ name }) => ({ name, line: wordTemplateAt("referrals.startsIn", [name]) }));
  return (lines) => startsIn.find(({ line }) => lines?.includes(line))?.name ?? null;
}

async function copyInviteLink({ browser, extraScreenshot }, shared) {
  const game = browser.read("JSON.stringify(location.href)");
  browser.run(["open", `${new URL(game).origin}/referrals`]);
  const aspectFriendsStartIn = readerOfTheAspectFriendsStartIn();
  const lines = await readUntil(() => browser.read(REFERRALS_LINES), aspectFriendsStartIn, PLAYABLE_WAIT_MS);
  const aspect = aspectFriendsStartIn(lines);
  if (!aspect) return { lines, failed: "the referrals page does not say which Aspect friends start in" };
  if (shared.aspect && shared.aspect !== aspect)
    return { lines, failed: `the referrals page does not say friends start in ${shared.aspect}` };
  shared.aspect = aspect;
  browser.read(`(() => {
    const write = navigator.clipboard.writeText.bind(navigator.clipboard);
    navigator.clipboard.writeText = (text) => { window.__copiedInvite = text; return write(text); };
    return true;
  })()`);
  const copy = await readUntil(
    () => browser.read(buttonIn(REFERRALS_INVITE, `^${REHEARSAL_WORDS.copyLink}$`)),
    Boolean,
    PLAYABLE_WAIT_MS,
  );
  if (!copy) return { lines, failed: "the invite's link was never made" };
  browser.tap(copy.offset);
  shared.link = await readUntil(
    () => browser.read("JSON.stringify(window.__copiedInvite ?? null)"),
    Boolean,
    SHEET_WAIT_MS,
  );
  extraScreenshot("invite-copied");
  browser.run(["open", game]);
  await waitFor(browser, (seen) => seen.playable, PLAYABLE_WAIT_MS);
  if (!shared.link || !/\/s\/[A-Za-z0-9]{8}\?via=system$/.test(shared.link))
    return { lines, link: shared.link, failed: "Copy link wrote no invite link" };
  return { lines, aspect: shared.aspect, link: shared.link };
}

const SHARED_LINK_TITLE = `JSON.stringify(document.querySelector("h1")?.textContent ?? null)`;
const INVITED_LINE = `JSON.stringify(document.querySelector(".aspect-picker__invited")?.textContent ?? null)`;

async function foundFromInvite({ browser, owner, extraScreenshot }, shared) {
  if (!shared.link || !shared.game) return { blocked: "the host made no invite link" };
  browser.run(["open", shared.link]);
  const landing = await readUntil(() => browser.read(SHARED_LINK_TITLE), Boolean, PLAYABLE_WAIT_MS);
  extraScreenshot("invite-landing");
  await answerStandingPrompts(browser, owner);
  browser.click(REHEARSAL_WORDS.startAdventure);
  const game = { chainId: shared.game.chainId, gameId: shared.game.gameId };
  await findHomeCardEntry(browser, owner, PLAYABLE_WAIT_MS, { card: FRONTIER.card, game });
  browser.run(["click", ENTRY_BUTTON]);
  const cards = await readUntil(
    () => browser.read(ASPECT_CARDS),
    (shown) => shown.length === 4 && shown.every(({ open }) => open),
    PLAYABLE_WAIT_MS,
  );
  const invited = browser.read(INVITED_LINE);
  extraScreenshot("invited-aspect-step");
  if (cards.length !== 4) return { landing, already: "the friend founded in this game earlier" };
  const hosts = cards.find(({ label }) => label === REHEARSAL_WORDS.join(shared.aspect));
  if (!hosts) return { landing, cards, invited, failed: `the friend was not offered ${shared.aspect}` };
  const tagged = cards[0] === hosts && hosts.invite === REHEARSAL_WORDS.invited;
  const orders = await chooseAspect(browser, hosts.label);
  await waitFor(browser, (seen) => seen.playable, PLAYABLE_WAIT_MS);
  return { landing, cards, invited, tagged, orders, ...(await knightsAtHome(browser)) };
}

const OWN_ASPECT = `JSON.stringify(document.querySelector("[data-season-board] [data-own] .season-board__aspect-name")?.textContent ?? null)`;

async function readOwnAspect({ browser }, shared) {
  await openTheSeason(browser);
  const standing = await readUntil(() => browser.read(OWN_ASPECT), Boolean, PLAYABLE_WAIT_MS);
  browser.press("Escape");
  return standing?.startsWith(shared.aspect)
    ? { standing }
    : { standing, failed: `the friend's home is not in ${shared.aspect}` };
}

function secondDeepArrival(size, gate, spacing) {
  const fields = readFileSync(
    new URL("../../../../contracts/l3/world-native/tests/fixtures/deep-map-arrivals.txt", import.meta.url),
    "utf8",
  )
    .trim()
    .split(/\s+/)
    .map(Number);
  const count = fields.shift();
  const tile = (q, r) => deepAxialToTile(spacing, [q - 36, r - 36]);
  for (let index = 0; index < count; index++) {
    const [candidate, , , occupied] = fields.splice(0, 4);
    fields.splice(0, occupied);
    const [, tiles] = fields.splice(0, 2);
    const prefix = fields.splice(0, tiles * 2);
    const first = tile(prefix[0], prefix[1]);
    if (candidate === size && first.col === gate.col && first.row === gate.row) return tile(prefix[2], prefix[3]);
  }
  throw new Error(`No arrival vector for the size ${size} gate at ${gate.col}, ${gate.row}`);
}

const DEEP_LAYER = layerName(3);

async function enterTheDeep(context, shared, slot) {
  const { browser, extraScreenshot } = context;
  await focusTheArmyFromItsDock(browser);
  const panel = await readTheArmyPanel({ browser });
  if (!panel.spireButton) return { blocked: "no army stands beside its realm's Spire", panel: panel.state };
  const { state } = await pressSpire({ browser });
  const deep = state.depths.find(({ depth }) => depth === DEEP_LAYER);
  if (!deep)
    return { blocked: `the Spire offers no ${DEEP_LAYER} row: its depth is not researched`, depths: state.depths };
  if (!deep.enabled || deep.button !== REHEARSAL_WORDS.enter)
    return {
      blocked: `the Spire's ${DEEP_LAYER} row offers ${deep.button ?? "nothing"}: ${deep.line}`,
      depths: state.depths,
    };
  shared[slot] = state.army?.id ?? null;
  const aspect = aspects.find(({ name }) => name === shared.aspect)?.id;
  const board = browser.read(READ_GATES);
  const gate = board.gates[aspect];
  if (!gate || !board.day) return { failed: "The gate for today's Aspect is missing", board, aspect };
  const occupant = board.occupants[aspect];
  if (occupant && (slot === "deepArmy" || occupant !== shared.deepArmy))
    return { failed: `The gate is occupied by entity ${occupant}`, board, aspect };
  const before = browser.read(SENT_ACTIONS);
  browser.click(`${REHEARSAL_WORDS.enter} ${DEEP_LAYER}`);
  const arrived = await waitFor(browser, (seen) => isIn(seen, DEEP_LAYER, "map"), PLAYABLE_WAIT_MS);
  extraScreenshot("arrived-at-the-gate");
  if (!arrived) return { depths: state.depths, failed: `Enter did not bring the army's camera into the ${DEEP_LAYER}` };
  const receipt = await receiptOfTheNextAction(context, before);
  if (!receipt?.applied) return { failed: "The chain did not apply entry to the Deep", receipt };
  const expected = occupant ? secondDeepArrival(board.day.size, gate, board.spacing) : gate;
  const selection = await readUntil(
    () => browser.observe().selection?.army ?? null,
    (army) => army?.id === Number(shared[slot]) && army.hex?.col === expected.col && army.hex?.row === expected.row,
    ORDER_OUTCOME_WAIT_MS,
  );
  if (selection?.hex?.col !== expected.col || selection?.hex?.row !== expected.row)
    return {
      failed: "The army missed the first available tile in today's arrival order",
      expected,
      selection,
      receipt,
    };
  return { depths: state.depths, army: state.army, expected, selection, receipt };
}

const BEAST_SITE = {
  verb: REHEARSAL_WORDS.attack,
  matches: (card) => card.guard === "beast",
  missing: `no ${DEEP_LAYER} site in view holds today's beast`,
};
const RIVAL_SITE = {
  verb: REHEARSAL_WORDS.attack,
  matches: (card) => card.holder === "rival" && card.occupiedSlots > 0,
  missing: `no rival Aspect holds a ${DEEP_LAYER} site in view`,
};
const EMPTY_SITE = {
  verb: REHEARSAL_WORDS.take,
  matches: (card) => card.guard === "open" || (card.holder === "rival" && card.occupiedSlots === 0),
  missing: `no ${DEEP_LAYER} site in view stands empty: each holds today's beast or a guard`,
};

const SELECTED_HEX = `JSON.stringify(window.__eternumMapSelection?.hex ?? null)`;

async function openDeepSite(browser, plate) {
  const before = JSON.stringify(browser.read(SELECTED_HEX));
  browser.tap(plate.token);
  await readUntil(
    () => JSON.stringify(browser.read(SELECTED_HEX)),
    (hex) => hex !== before,
    SHEET_WAIT_MS,
  );
  return readUntil(
    () => browser.read(DEEP_SITE_CARD),
    (card) => DEEP_SITE_KEYS.has(card.name),
    SHEET_WAIT_MS,
  );
}

async function actAtADeepSite({ browser, extraScreenshot }, shared, slot, want) {
  const army = shared[slot];
  if (army === null) return { blocked: `no army entered the ${DEEP_LAYER}` };
  if (!(await selectArmy(browser, army))) return { army, blocked: `the army that entered the ${DEEP_LAYER} is gone` };
  const seen = [];
  for (const plate of browser.read(DEEP_SITE_PLATES)) {
    const card = await openDeepSite(browser, plate);
    seen.push({ name: card.name, buttons: card.buttons });
    if (want.matches(card)) return actOnTheSite({ browser, extraScreenshot }, want);
  }
  return { army, seen, blocked: want.missing };
}

async function actOnTheSite({ browser, extraScreenshot }, want) {
  const sheetButton = (label) => browser.read(buttonIn("[data-kit-sheet]", `^${label}(?:\\s|$)`));
  const move = sheetButton(REHEARSAL_WORDS.move);
  if (move) browser.tap(move.offset);
  const verb = await readUntil(() => sheetButton(want.verb), Boolean, ORDER_OUTCOME_WAIT_MS);
  const card = browser.read(DEEP_SITE_CARD);
  extraScreenshot(`${want.verb.toLowerCase()}-offered`);
  if (!verb)
    return { card, moved: Boolean(move), blocked: `the ${card.name} never offered ${want.verb}: ${card.text}` };
  browser.tap(verb.offset);
  const claimed = (now) => now.name === card.name && now.holder === "own" && now.occupiedSlots === 0;
  const after = await readUntil(() => browser.read(DEEP_SITE_CARD), claimed, ORDER_OUTCOME_WAIT_MS);
  extraScreenshot(`after-${want.verb.toLowerCase()}`);
  if (!claimed(after))
    return { card, after, failed: `the ${card.name} was not claimed with empty slots after ${want.verb}` };
  return { site: card.name, moved: Boolean(move), card, after };
}

async function receiptOfTheNextAction({ browser, owner }, before) {
  const sent = await readUntil(
    () => sentSince(before, browser.read(SENT_ACTIONS)),
    (actions) => actions.length > 0,
    ORDER_OUTCOME_WAIT_MS,
  );
  const [receipt] = await receiptsOf(owner, gameShardOf(browser), sent.slice(-1));
  return receipt ?? null;
}

async function sendOneOrder(context, verb) {
  const deployed = await deployWhenTheDockIsEmpty(context);
  if (deployed?.blocked || deployed?.failed) return deployed;
  const before = context.browser.read(SENT_ACTIONS);
  const order = await orderBesideArmy(context, verb);
  if (!order.army) return { deployed, order, blocked: "the dock holds no army to send" };
  if (!order.target) return { deployed, order, blocked: `nothing beside the readiest army offers ${verb}` };
  const receipt = await receiptOfTheNextAction(context, before);
  if (!receipt?.applied) return { deployed, order, receipt, failed: `the chain did not apply the ${verb}` };
  return { deployed, army: order.armyId, receipt };
}

const REHEARSAL_ARMY_TROOPS = 500;

async function deployWhenTheDockIsEmpty(context) {
  if (context.browser.armies().length > 0) return null;
  return deployAnArmy(context, REHEARSAL_ARMY_TROOPS);
}

async function deployAnArmy(context, atMost) {
  const { browser, extraScreenshot } = context;
  if (!browser.read(buttonLabelled("^Deploy"))) return { blocked: "the dock has no open slot to deploy into" };
  const docked = browser.armies().length;
  const before = browser.read(SENT_ACTIONS);
  const deploy = await deployFromTheDock(context, undefined, undefined, atMost);
  extraScreenshot("deploy");
  if (!deploy.locate) return { deploy, blocked: "the dock offers no Deploy sheet with troops to send" };
  const receipt = await receiptOfTheNextAction(context, before);
  if (!receipt)
    return { offers: browser.read(SHEET_BUTTONS), blocked: "the Deploy sheet sent nothing: no troops at home" };
  if (!receipt.applied) return { receipt, failed: "the chain did not apply the Deploy" };
  const arrived = await readUntil(() => browser.armies().length > docked, Boolean, ORDER_OUTCOME_WAIT_MS);
  return arrived ? { receipt } : { receipt, failed: "the deployed army did not reach the dock" };
}

const SITE_SEARCH_REVEALS = 6;

async function buildABarracksOnce(context) {
  const built = await BUILD_BARRACKS_STEP.play(context);
  const stands = !built.plot && built.tapped?.some(({ sheet }) => sheet === BARRACKS);
  return stands ? { ...built, already: "the realm holds a Barracks built in this game earlier" } : built;
}

const OATH_PICK = "[data-oath-pick]";
const OATH_WAITING = "[data-oath-waiting]";
const OATH_CARD = "[data-oath-id]";
const OATH_SWEAR = "[data-oath-swear]";
const OATH_REDRAW = "[data-reroll-oath]";
const OATH_CONFIRM_VERB = '[data-oath-pick] [role="alertdialog"] footer button:last-child';
const OATH_CARD_TEXTS = `JSON.stringify([...document.querySelectorAll(${JSON.stringify(OATH_CARD)})].map((card) => card.textContent.trim()))`;

const REROLL_OATH = "RerollOath";
const FRAGMENT_SPENDS = "JSON.stringify(window.__eternumFragmentSpends?.() ?? null)";
const gameSpends = (browser) => browser.read(FRAGMENT_SPENDS) ?? [];
const FRAGMENT_SPEND_CONTROLS = {
  refill: buttonLabelled("Refill"),
  shop: buttonLabelled("^(Fragments [0-9,]+|Shop)$"),
};

async function fragmentSpendsAreOff({ browser, extraScreenshot }) {
  const enabled = browser.read(FRAGMENT_SPENDS);
  if (enabled === null) return { failed: "the page reports no rules for the game" };
  if (enabled.length > 0) return { enabled, failed: `the game's rules enable ${enabled.join(", ")}` };
  const army = await focusTheArmyFromItsDock(browser);
  if (!army) return { blocked: "the dock holds no army whose panel would offer a refill" };
  extraScreenshot("army-panel");
  const controls = Object.keys(FRAGMENT_SPEND_CONTROLS);
  const shown = controls.filter((control) => browser.read(FRAGMENT_SPEND_CONTROLS[control]));
  if (shown.length > 0)
    return { army, shown, failed: `the page offers ${shown.join(" and ")} with Fragment spends off` };
  return { army, absent: controls, enabledForTheGame: enabled };
}

async function openTheWaitingOath(browser) {
  const token = await readUntil(() => browser.read(elementAt(OATH_WAITING)), Boolean, SHEET_WAIT_MS);
  if (token && !browser.read(elementAt(OATH_PICK))) browser.tap(token.offset);
  return readUntil(() => browser.read(elementAt(OATH_PICK)), Boolean, SHEET_WAIT_MS);
}

async function chooseAnOfferedOath(context) {
  const { browser, extraScreenshot } = context;
  const pick = await openTheWaitingOath(browser);
  if (!pick) return null;
  extraScreenshot("oath-pick");
  const cards = browser.read(OATH_CARD_TEXTS);
  const redraw = Boolean(browser.read(elementAt(OATH_REDRAW)));
  if (redraw && !gameSpends(browser).includes(REROLL_OATH))
    return { redraw, refused: "the Oath pick offers a Redraw the game's rules turn off" };
  const before = browser.read(SENT_ACTIONS);
  browser.tap(browser.read(elementAt(OATH_CARD)).offset);
  browser.tap(browser.read(elementAt(OATH_SWEAR)).offset);
  const receipt = await receiptOfTheNextAction(context, before);
  const closed = await readUntil(() => browser.read(elementAt(OATH_PICK)) === null, Boolean, ORDER_OUTCOME_WAIT_MS);
  return { cards, receipt, closed, redraw };
}

const oathRefusal = (oath) => {
  if (oath === null) return null;
  if (oath.refused) return oath.refused;
  if (!oath.receipt?.applied) return "the chain did not apply the Oath choice";
  return oath.closed ? null : "the Oath pick stayed open after its choice";
};

async function answerAStandingOath(context) {
  const oath = await chooseAnOfferedOath(context);
  const refused = oathRefusal(oath);
  if (refused) return { oath, failed: refused };
  return oath ? { oath } : { none: "no Oath pick stands over the map" };
}

async function fightOnTheSurface(context) {
  const reveals = [];
  let raised = null;
  for (let reveal = 0; ; reveal += 1) {
    const fight = await attackBesideAnArmy(context);
    if (fight.failed) return { reveals, raised, ...fight };
    if (fight.receipt) {
      const oath = await chooseAnOfferedOath(context);
      const refused = oathRefusal(oath);
      return refused ? { reveals, raised, ...fight, oath, failed: refused } : { reveals, raised, ...fight, oath };
    }
    if (fight.declined.length > 0 && !raised) {
      raised = await deployAnArmy(context, Infinity);
      if (raised.failed) return { reveals, ...fight, raised, failed: raised.failed };
    }
    if (reveal === SITE_SEARCH_REVEALS)
      return { reveals, raised, ...fight, blocked: `no site beside an army forecasts a win after ${reveal} reveals` };
    const revealed = await sendOneOrder(context, REHEARSAL_WORDS.explore);
    if (!revealed.receipt?.applied) return { reveals, ...revealed };
    reveals.push(revealed.receipt);
  }
}

const FIGHT_FORECAST = `JSON.stringify(${JSON.stringify(Object.values(REHEARSAL_WORDS.forecasts))}
  .find((word) => document.querySelector("[data-kit-sheet]")?.textContent.includes(word)) ?? null)`;
const WINNING_FORECASTS = [REHEARSAL_WORDS.forecasts.victory];

async function attackBesideAnArmy(context) {
  const { browser, extraScreenshot } = context;
  const offered = [];
  const declined = [];
  for (const { label } of browser.armies()) {
    await pickArmy(browser, label);
    const army = browser.observe().selection?.army?.id ?? null;
    const armyAt = armyOnScreen(browser, army);
    if (!armyAt) continue;
    const target = await findTheAttack(browser, armyAt);
    offered.push({ army, offered: target.offered });
    if (!target.offset) continue;
    const before = browser.read(SENT_ACTIONS);
    if (onADesktop()) browser.rightClick(target.offset);
    else if (!target.opened) browser.tap(target.offset);
    const attack = await readUntil(
      () => browser.read(buttonIn("[data-kit-sheet]", `^${REHEARSAL_WORDS.attack}$`)),
      Boolean,
      SHEET_WAIT_MS,
    );
    extraScreenshot("attack-offered");
    if (!attack) return { army, offered, failed: "the site beside the army opened no card offering Attack" };
    const forecast = browser.read(FIGHT_FORECAST);
    if (!WINNING_FORECASTS.includes(forecast)) {
      declined.push({ army, forecast });
      browser.press("Escape");
      continue;
    }
    browser.tap(attack.offset);
    const receipt = await receiptOfTheNextAction(context, before);
    extraScreenshot("after-attack");
    if (!receipt?.applied) return { army, offered, forecast, receipt, failed: "the chain did not apply the attack" };
    return { army, offered, declined, forecast, receipt };
  }
  return { offered, declined };
}

const CENSUS_BENCH_FRAMES = 20;
const CENSUS_BENCH_ROUNDS = 5;

const FRAME_CENSUS = `window.__frameCensus ??= (() => {
  const game = window.__gameRenderer;
  const held = {};
  const sceneNow = () => game.sceneManager.getSceneByName(game.sceneManager.getCurrentScene()).getScene();
  const weigh = (root) => {
    let triangles = 0;
    let meshes = 0;
    root.traverseVisible((node) => {
      if (!node.isMesh || !node.geometry) return;
      const geometry = node.geometry;
      const vertices = geometry.index ? geometry.index.count : (geometry.attributes.position?.count ?? 0);
      triangles += (vertices / 3) * (node.isInstancedMesh ? node.count : 1);
      meshes += 1;
    });
    return { triangles: Math.round(triangles), meshes };
  };
  const nameOf = (node, index) => {
    const named = node.name || node.children.find((child) => child.name)?.name || "";
    return index + ":" + node.type + (named ? ":" + named : "");
  };
  const hold = (id, apply) => {
    apply();
    held[id] = setInterval(apply, 50);
  };
  const release = (id) => {
    clearInterval(held[id]);
    delete held[id];
  };
  const switches = {
    output: (on) => {
      const renderer = game.renderer;
      if (!on) held.output = [renderer.toneMapping, renderer.outputColorSpace];
      [renderer.toneMapping, renderer.outputColorSpace] = on ? held.output : [0, "srgb-linear"];
    },
    pixel: (on) => {
      held.pixelRatio ??= game.renderer.getPixelRatio();
      game.renderer.setPixelRatio(on ? held.pixelRatio : held.pixelRatio * 0.8);
    },
  };
  const gpuFinished = async () => {
    const backend = game.renderer.backend;
    if (backend.device) return backend.device.queue.onSubmittedWorkDone();
    backend.gl.readPixels(0, 0, 1, 1, backend.gl.RGBA, backend.gl.UNSIGNED_BYTE, new Uint8Array(4));
  };
  const median = (values) => Math.round(values.toSorted((left, right) => left - right)[values.length >> 1] * 100) / 100;
  return {
    parts: () => {
      const partsOf = (parent, path) =>
        parent.children.flatMap((node, index) => {
          if (!node.visible) return [];
          const id = [...path, index];
          const part = { id: "child:" + id.join("/"), label: id.slice(0, -1).map((at) => at + "/").join("") + nameOf(node, index), ...weigh(node) };
          return path.length === 0 ? [part, ...partsOf(node, id)] : [part];
        });
      return JSON.stringify([
        ...partsOf(sceneNow(), []),
        { id: "output", label: "tone map and sRGB output pass", ownDraws: 1 },
        { id: "pixel", label: "pixel ratio x0.8", ownDraws: 0 },
      ]);
    },
    set: (id, on) => {
      if (id.startsWith("child:")) {
        const node = id.slice(6).split("/").reduce((parent, at) => parent.children[Number(at)], sceneNow());
        if (on) release(id), (node.visible = true);
        else hold(id, () => (node.visible = false));
      } else switches[id](on);
      return true;
    },
    bench: async (frames, rounds) => {
      const scene = sceneNow();
      const render = () => game.renderer.render(scene, game.camera);
      await game.renderer.compileAsync(scene, game.camera);
      render();
      await gpuFinished();
      const cpu = [];
      const whole = [];
      for (let round = 0; round < rounds; round += 1) {
        const start = performance.now();
        for (let frame = 0; frame < frames; frame += 1) render();
        cpu.push((performance.now() - start) / frames);
        await gpuFinished();
        whole.push((performance.now() - start) / frames);
      }
      return { cpuMs: median(cpu), frameMs: median(whole), draws: game.renderer.info.render.drawCalls ?? game.renderer.info.render.calls };
    },
  };
})(), true`;

async function benchTheScene(devTools) {
  const { result, exceptionDetails } = await devTools.send("Runtime.evaluate", {
    expression: `window.__frameCensus.bench(${CENSUS_BENCH_FRAMES}, ${CENSUS_BENCH_ROUNDS})`,
    awaitPromise: true,
    returnByValue: true,
  });
  if (exceptionDetails) throw new Error(`the scene's bench threw: ${exceptionDetails.exception?.description}`);
  return result.value;
}

async function weighEachPart({ browser, devTools }) {
  if (!browser.read("Boolean(window.__gameRenderer)")) return { missing: "window.__gameRenderer" };
  browser.read(FRAME_CENSUS);
  const parts = browser.read("window.__frameCensus.parts()");
  const whole = await benchTheScene(devTools);
  const weighed = [];
  for (const part of parts) {
    browser.read(`window.__frameCensus.set(${JSON.stringify(part.id)}, false)`);
    const off = await benchTheScene(devTools);
    browser.read(`window.__frameCensus.set(${JSON.stringify(part.id)}, true)`);
    const on = await benchTheScene(devTools);
    weighed.push({ ...part, on, off, savedMs: Math.round((on.frameMs - off.frameMs) * 100) / 100 });
  }
  return {
    whole,
    parts: weighed.filter(drawsWhatItOwns).toSorted((left, right) => right.savedMs - left.savedMs),
    unweighed: weighed.filter((part) => !drawsWhatItOwns(part)),
  };
}

const drawsWhatItOwns = (part) => part.ownDraws === undefined || part.on.draws - part.off.draws === part.ownDraws;

const weighedEachPart = (onScene) => (context) => {
  if (context.played.missing)
    return blocked(`the page reports no renderer (${context.played.missing})`, context.played);
  if (!context.played.parts?.length) return failed("no part of the scene was weighed", context.played);
  const scene = onScene(context);
  return scene.status === "completed" ? completed(context.played) : scene;
};

const holdAPanelOpen = ([name, open]) => ({
  name: `panel-${name}`,
  play: async ({ browser }) => {
    browser.press("Escape");
    const before = await hudPartsAtRest(browser);
    await open(browser);
    const layout = await hudWithANewPart(browser, before).catch(() => null);
    await holdStill();
    browser.press("Escape");
    return { opened: Boolean(layout && opensAPartBeyond(before)(layout)) };
  },
  watchMs: 1_000,
  verify: ({ played }) => (played.opened ? completed(played) : blocked(`the ${name} panel did not open`, played)),
});

const [ENTER_LAB_MAP, LAB_EXPLORE, LAB_MOVE, OPEN_LAB_REALM, LAB_LEVEL_UP, LAB_BUILD, LAB_BACK_TO_MAP] = ACTION_STEPS;

const FRAME_BUDGET_STEPS = [
  ENTER_LAB_MAP,
  { name: "map-still", play: holdStill, watchMs: 0, verify: inScene("map") },
  { ...panTheMapForTheSession, watchMs: 1_000, verify: inScene("map") },
  { name: "zoom", play: zoomOutAndIn, watchMs: 1_000, verify: zoomedOutAndIn(inScene("map")) },
  { name: "select-army", play: selectTheReadiestArmy, watchMs: 3_000, verify: armySelected },
  LAB_EXPLORE,
  LAB_MOVE,
  ...HUD_SHEETS.map(holdAPanelOpen),
  OPEN_LAB_REALM,
  { name: "realm-still", play: holdStill, watchMs: 0, verify: inScene("hex") },
  LAB_LEVEL_UP,
  LAB_BUILD,
  LAB_BACK_TO_MAP,
  { name: "map-after", play: holdStill, watchMs: 0, verify: inScene("map") },
];

const FRAME_CENSUS_STEPS = [
  ENTER_LAB_MAP,
  { name: "map-census", play: weighEachPart, watchMs: 0, verify: weighedEachPart(inScene("map")) },
  OPEN_LAB_REALM,
  { name: "realm-census", play: weighEachPart, watchMs: 0, verify: weighedEachPart(inScene("hex")) },
];

export const STEP_SETS = {
  "army-stock": {
    game: FRONTIER,
    steps: [
      ...FRONTIER_MAP.opening,
      { name: "open-realm", play: goTo("Realm", "hex"), watchMs: 3_000, verify: inScene("hex") },
      BUILD_BARRACKS_STEP,
    ],
  },
  "army-management": { game: FRONTIER, steps: armyManagementSteps() },
  "s1-rehearsal": {
    game: { ...FRONTIER, entersFromHome: true },
    answersStandingPrompts: true,
    steps: s1RehearsalSteps(),
  },
  "s1-testnet": {
    game: { ...FRONTIER, entersFromHome: true },
    answersStandingPrompts: true,
    steps: s1TestnetSteps(),
  },
  "s1-purchases": {
    game: { ...FRONTIER, entersFromHome: true },
    answersStandingPrompts: true,
    steps: seatThen(purchasesStep),
  },
  "s1-pay-picker-lab": { game: { ...FRONTIER, card: { verbs: ["resume"] } }, steps: [labPayPickerStep] },
  "s1-holdings": {
    game: { ...FRONTIER, entersFromHome: true },
    answersStandingPrompts: true,
    steps: seatThen(holdingsStep),
  },
  "s1-wallet-send": { game: { home: true }, steps: [walletSendStep] },
  "s1-wallet-screens": { game: { home: true }, steps: [walletScreensStep] },
  "s1-cosmetics-load": { game: { home: true }, steps: [cosmeticsLoadStep] },
  "s1-supply-buy": { game: FRONTIER, steps: [supplyBuyStep] },
  "s1-realm-card": { game: FRONTIER, steps: [realmCardStep] },
  "s1-invite-popup": { game: FRONTIER, steps: [invitePopupStep] },
  "s1-aspect-step": { game: { home: true }, steps: [aspectPreselectedStep] },
  spectator: { game: FRONTIER, steps: SPECTATOR_STEPS },
  "map-frames": { game: FRONTIER, steps: MAP_FRAME_STEPS },
  player: { game: FRONTIER, steps: PLAYER_STEPS },
  "stale-release": {
    game: FRONTIER,
    steps: [
      ...FRONTIER_MAP.opening,
      {
        name: "stale-release-move",
        play: moveAcrossRelease,
        watchMs: 10_000,
        verify: ({ played, actionLatency, window }) => {
          if (!played.army || !played.target) return blocked("no adjacent Move offered", played);
          if (!played.firstSent || !played.applied) return failed("release boundary was not exercised", played);
          const orders = describeOrders({ armyTrace: actionLatency.armyMovement, ...window });
          return played.stale
            ? completed({ orders, cost: played.cost, message: played.message })
            : failed("the held move did not report stale release", { orders, ...played });
        },
      },
    ],
  },
  actions: { game: FRONTIER, steps: ACTION_STEPS },
  "order-unanswered": { game: FRONTIER, steps: UNANSWERED_ORDER_STEPS },
  "ownership-rings": { game: FRONTIER, steps: OWNERSHIP_RING_STEPS },
  "blitz-orders": { game: BLITZ, steps: BLITZ_ORDER_STEPS },
  "blitz-spectator": { game: BLITZ, steps: BLITZ_SPECTATOR_STEPS },
  "blitz-burst": { game: BLITZ, steps: BLITZ_BURST_STEPS },
  "blitz-plates": { game: BLITZ, steps: plateSteps(BLITZ_MAP, { selectArmy: false }), devOverlays: true },
  "blitz-plates-player": { game: BLITZ, steps: plateSteps(BLITZ_MAP, { selectArmy: true }), devOverlays: true },
  "frontier-plates": { game: FRONTIER, steps: plateSteps(FRONTIER_MAP, { selectArmy: false }), devOverlays: true },
  "frontier-plates-player": {
    game: FRONTIER,
    steps: plateSteps(FRONTIER_MAP, { selectArmy: true }),
    devOverlays: true,
  },
  "lab-spire": { game: LAB_SPIRE, steps: LAB_SPIRE_STEPS },
  "lab-site-effects": { game: labSpireGame("site-effects"), steps: SITE_EFFECT_STEPS },
  "lab-stamina-mist": { game: { ...LAB_SPIRE, lab: "stamina-mist" }, steps: staminaEffectSteps(false) },
  "lab-stamina-wind": { game: { ...LAB_SPIRE, lab: "stamina-wind" }, steps: staminaEffectSteps(true) },
  "lab-layers": { game: LAB_SPIRE, steps: LAB_LAYERS_STEPS },
  "lab-layer-looks": { game: { ...LAB_SPIRE, lab: "ethereal-depths" }, steps: LAYER_LOOK_STEPS },
  "lab-deep-looks": { game: labSpireGame("deep-grown"), steps: DEEP_LOOK_STEPS },
  "lab-region-edge": { game: labSpireGame("region-edge"), steps: REGION_EDGE_STEPS },
  "lab-unique-built": { game: labSpireGame("unique-built"), steps: UNIQUE_BUILT_STEPS },
  "lab-ethereal-1": { game: { ...LAB_SPIRE, lab: "ethereal-depths" }, steps: LAB_VEIL_STEPS },
  "lab-spire-on-water": { game: labSpireGame("spire-on-water"), steps: VEIL_WATER_STEPS },
  "lab-merge-loses-training": {
    game: labSpireGame("merge-loses-training"),
    steps: labMergeSteps(() => wordTemplateAt("transferTroops.mergeQuestion", ["1,498", "2,517 Knights"])),
  },
  "lab-merge-keeps-tapped": { game: labSpireGame("merge-keeps-tapped"), steps: labMergeSteps(null) },
  "lab-supply-post": { game: labSpireGame("supply-post"), steps: LAB_SUPPLY_POST_STEPS },
  "lab-whats-new": { game: labSpireGame("whats-new"), steps: WHATS_NEW_STEPS },
  "lab-wheat-short": { game: labSpireGame("wheat-short"), steps: LAB_WHEAT_SHORT_STEPS },
  "lab-map-sites": { game: labSpireGame("map-sites"), steps: LAB_MAP_SITES_STEPS },
  "lab-reinforce": { game: labSpireGame("reinforce"), steps: LAB_REINFORCE_STEPS },
  "lab-actions": { game: labSpireGame("actions"), steps: ACTION_STEPS },
  "frame-budget": { game: labSpireGame("actions"), steps: FRAME_BUDGET_STEPS },
  "frame-census": { game: labSpireGame("actions"), steps: FRAME_CENSUS_STEPS, devOverlays: true },
  "lab-actions-spire": { game: LAB_SPIRE, steps: SPIRE_ACTION_STEPS },
  "lab-double-click": { game: { ...LAB_SPIRE, lab: "camp" }, steps: LAB_DOUBLE_CLICK_STEPS },
  "lab-actions-merge": { game: labSpireGame("merge-loses-training"), steps: mergeActionSteps() },
  "lab-economy": { game: { ...labSpireGame("economy"), mode: "blitz" }, steps: ECONOMY_STEPS },
  "lab-actions-transfer": { game: labSpireGame("merge-loses-training"), steps: transferActionSteps() },
  "lab-battle-target": { game: labSpireGame("battle-target"), steps: BATTLE_TARGET_STEPS },
  "lab-deep-battle-target": { game: labSpireGame("deep-battle-target"), steps: DEEP_BATTLE_TARGET_STEPS },
  "lab-deep-take": { game: labSpireGame("deep-take"), steps: DEEP_TAKE_STEPS },
  "lab-deep-army-battle": { game: labSpireGame("deep-army-battle"), steps: DEEP_ARMY_BATTLE_STEPS },
  "lab-oath-battle-target": {
    game: labSpireGame("oath-battle-target"),
    steps: battleTargetSteps(attackFromTheSiteCard, "Map", true),
  },
  "lab-actions-oath-pick": { game: labSpireGame("oath-pick"), steps: oathPickSteps(false) },
  "lab-actions-oath-replace": { game: labSpireGame("oath-replace"), steps: oathPickSteps(true) },
  "lab-oath-slots": { game: labSpireGame("oath-slots"), steps: OATH_SLOTS_STEPS },
  "lab-town": { game: labSpireGame("town"), steps: TOWN_DEPLOY_STEPS },
  "lab-scouts": { game: labSpireGame("scouts"), steps: SCOUT_DEPLOY_STEPS },
  "lab-actions-deploy": { game: labSpireGame("actions"), steps: DEPLOY_ACTION_STEPS },
  "lab-actions-research": { game: labSpireGame("research"), steps: RESEARCH_ACTION_STEPS },
  "lab-actions-shop": { game: labSpireGame("shop"), steps: SHOP_ACTION_STEPS },
  "lab-daily-quest": { game: labSpireGame("quest"), steps: DAILY_QUEST_STEPS },
  ...Object.fromEntries(
    Object.entries(BANE_COLLECTIONS).map(([stage, expected]) => [
      `lab-bane-${stage}`,
      { game: labSpireGame(`bane-${stage}`), steps: baneCollectionSteps(expected) },
    ]),
  ),
  "lab-far-place": { game: labSpireGame("far-place"), steps: FAR_PLACE_STEPS, devOverlays: true },
  "lab-relic-forecasts": { game: labSpireGame("relics"), steps: RELIC_FORECAST_STEPS },
  "lab-map-signs": { game: labSpireGame("map-signs"), steps: mapSignsSteps("Map") },
  "lab-map-signs-snow": { game: labSpireGame("map-signs-snow"), steps: mapSignsSteps("Map") },
  "lab-map-signs-deep": { game: labSpireGame("map-signs-deep"), steps: mapSignsSteps("Deep") },
  "lab-map-signs-new": { game: LAB_SPIRE, steps: mapSignsSteps("Map") },
  "lab-map-signs-dawn": { game: labSpireGame("map-signs-dawn"), steps: mapSignsSteps("Map") },
  "lab-map-signs-dusk": { game: labSpireGame("map-signs-dusk"), steps: mapSignsSteps("Map") },
  "lab-map-signs-lifting": {
    game: labSpireGame("map-signs-lifting"),
    steps: baneLiftSteps("Map"),
    devOverlays: true,
  },
  "lab-map-signs-deep-new": { game: labSpireGame("deep"), steps: mapSignsSteps("Deep") },
  "lab-map-signs-deep-baned": { game: labSpireGame("map-signs-deep-baned"), steps: mapSignsSteps("Deep") },
  "lab-map-signs-deep-lifting": {
    game: labSpireGame("map-signs-deep-lifting"),
    steps: baneLiftSteps("Deep"),
    devOverlays: true,
  },
  "lab-race": { game: labSpireGame("race"), steps: raceBoardSteps(null) },
  "lab-realm-world": {
    game: labSpireGame("realm-world"),
    steps: [
      {
        name: "world-screen",
        watchMs: 3_000,
        play: async ({ browser, extraScreenshot }) => {
          await skipTheTutorial(browser);
          await reloadUntilPlayable(browser);
          await putAwayTheWalletStep(browser);
          await readUntil(
            () => browser.read(`document.querySelectorAll('nav[aria-label="Armies"] button').length`),
            (armies) => armies > 0,
            SCENE_WAIT_MS,
          );
          const shot = extraScreenshot("world");
          const menuOpened = openThePlaceMenu(browser);
          const worldHud = browser.read(`(() => ({
            places: [...document.querySelectorAll('nav[aria-label="Places"] button')].map((button) => button.getAttribute('aria-label') || button.textContent?.trim()),
            menuButton: Boolean(document.querySelector('.frontier-bar > button[data-hud-menu][aria-label="${HUD_WORDS.menu}"]')),
            questChip: Boolean(document.querySelector('[data-daily-quest-chip]')),
            depthSwitch: Boolean(document.querySelector('[data-surface-deep-switch]')),
            realmWorld: [...document.querySelectorAll('[aria-label="${wordAt("mapView")}"] :is([role="tab"], [aria-pressed], .frontier-place-switch__realm)')].map((tab) => tab.getAttribute('aria-label') || tab.textContent?.trim()),
            armies: document.querySelectorAll('nav[aria-label="Armies"] button').length,
            desktopStores: [...document.querySelectorAll('.frontier-realm-card [aria-label="Stores"] [data-store]')].map((tile) => tile.dataset.store),
            realmCard: Boolean(document.querySelector('.frontier-realm-card')),
            placePill: Boolean(document.querySelector('[data-place-pill]')),
          }))()`);
          if (menuOpened) browser.press("Escape");
          return { shot, worldHud };
        },
        verify: ({ seen, played }) => {
          const base = inScene("map", layerName(3))({ seen, played });
          if (base.status !== "completed") return base;
          const h = played.worldHud;
          const realm = wordAt("realm");
          const mapView = wordAt("mapView");
          const hasAllLayers = sharedWords.layerNames.every((name) => h.realmWorld.includes(name));
          const ok = onADesktop()
            ? h.realmCard &&
              h.places.includes(HUD_WORDS.research) &&
              h.places.includes(HUD_WORDS.season) &&
              h.places.includes(HUD_WORDS.feed) &&
              h.places.includes(HUD_WORDS.settings) &&
              !h.places.includes(HUD_WORDS.chat) &&
              !h.places.includes("Relics") &&
              h.questChip &&
              everyStock(h.desktopStores) &&
              h.depthSwitch &&
              h.realmWorld.includes(realm) &&
              hasAllLayers &&
              !h.realmWorld.includes("World") &&
              h.armies > 0
            : h.placePill &&
              h.menuButton &&
              h.questChip &&
              h.depthSwitch &&
              h.realmWorld.includes(realm) &&
              hasAllLayers &&
              h.armies > 0 &&
              h.places.join() ===
                [realm, `${mapView}, ${layerName(3)}`, HUD_WORDS.research, HUD_WORDS.season, HUD_WORDS.chat].join();
          return ok
            ? completed(played)
            : failed("World view must render the full approved HUD parts for this viewport", played);
        },
      },
      {
        name: "world-selected-army",
        watchMs: 1_500,
        play: async ({ browser, extraScreenshot }) => {
          const army = browser.read(dockArmyName(1));
          await pickArmy(browser, army);
          const selected = await readUntil(
            () =>
              browser.read(
                `Boolean(document.querySelector('nav[aria-label="Armies"] button[aria-label="${army}"][aria-pressed="true"]'))`,
              ),
            Boolean,
            SHEET_WAIT_MS,
          );
          const detailsShown = await readUntil(
            () =>
              browser.read(
                onADesktop()
                  ? `Boolean(document.querySelector('[data-kit-sheet][aria-label="${army}"]'))`
                  : `Boolean(document.querySelector('button[aria-label="${army}: details"]'))`,
              ),
            Boolean,
            SHEET_WAIT_MS,
          );
          return {
            selected,
            detailsShown,
            shot: extraScreenshot("world-selected"),
          };
        },
        verify: ({ played }) =>
          played.selected && played.detailsShown
            ? completed(played)
            : failed(
                "Selecting the first army on World must highlight it and show its army panel or picked row",
                played,
              ),
      },
      {
        name: "realm-screen",
        watchMs: 2_000,
        play: async ({ browser, extraScreenshot }) => {
          await pressPlace(browser, "Realm");
          await waitFor(browser, (seen) => isIn(seen, "Realm", "hex"), SCENE_WAIT_MS);
          const idleUnobstructed = onADesktop()
            ? true
            : browser.read(`!document.querySelector('section[aria-label="Realm"]')`);
          const shot = extraScreenshot("realm");
          if (!onADesktop()) {
            browser.read(
              `(() => { const chip = document.querySelector('.frontier-bar button.frontier-stock-chips'); if (!chip) return false; chip.click(); return true; })()`,
            );
          }
          await readUntil(
            () => browser.read(`Boolean(document.querySelector('section[aria-label="Realm"] [data-realm-castle]'))`),
            Boolean,
            PLAYABLE_WAIT_MS,
          );
          const realmHud = browser.read(`(() => ({
            stocks: [...document.querySelectorAll('.frontier-realm-card [aria-label="Stores"] [data-store]')].map((tile) => tile.dataset.store),
            hasCastleHead: Boolean(document.querySelector('section[aria-label="Realm"] [data-realm-castle]')),
            hasDepthSwitch: Boolean(document.querySelector('[data-surface-deep-switch]')),
            hasDeploy: Boolean(document.querySelector('nav[aria-label="Armies"] button[aria-label=${JSON.stringify(DEPLOY)}]')),
          }))()`);
          const hasRealmPanel = browser.read(`Boolean(document.querySelector('section[aria-label="Realm"]'))`);
          if (!onADesktop()) {
            browser.read(
              `(() => { const chip = document.querySelector('.frontier-bar button.frontier-stock-chips'); if (!chip) return false; chip.click(); return true; })()`,
            );
            await readUntil(
              () => browser.read(`!document.querySelector('section[aria-label="Realm"]')`),
              Boolean,
              SHEET_WAIT_MS,
            );
          }
          return {
            idleUnobstructed,
            realmHud,
            hasRealmPanel,
            shot,
          };
        },
        verify: ({ seen, played }) =>
          seen.scene === "hex" &&
          played.idleUnobstructed &&
          played.hasRealmPanel &&
          played.realmHud.hasDeploy &&
          played.realmHud.hasCastleHead &&
          everyStock(played.realmHud.stocks)
            ? completed(played)
            : failed("Realm view must render with the realm card's rank and every stock, and Deploy", {
                seen,
                played,
              }),
      },
      {
        name: "realm-build-sheet",
        watchMs: 1_500,
        play: async ({ browser, extraScreenshot }) => {
          let sheet = null;
          for (const offset of [
            [0, -110],
            [-85, -55],
            [85, -55],
            [0, -70],
            ...PLOT_CANDIDATES,
            [85, 55],
            [-85, 55],
            [0, 110],
          ]) {
            browser.tap(offset);
            sheet = await readUntil(
              () => browser.read(SHEET_NAME),
              (name) => name !== null,
              SHEET_WAIT_MS,
            );
            if (sheet === "Build") break;
            if (sheet !== null) browser.press("Escape");
          }
          const placed = await readUntil(
            () => ({
              inRightRail: onADesktop()
                ? browser.read(`Boolean(document.querySelector('[data-rail-panel] [data-kit-sheet]'))`)
                : true,
              realmPanelShown: browser.read(`Boolean(document.querySelector('section[aria-label="Realm"]'))`),
            }),
            (shown) => shown.inRightRail && shown.realmPanelShown === onADesktop(),
            SHEET_WAIT_MS,
          );
          return { sheet, ...placed, shot: extraScreenshot("realm-build") };
        },
        verify: ({ played }) =>
          played.sheet === "Build" && played.inRightRail && played.realmPanelShown === onADesktop()
            ? completed(played)
            : failed(
                "Pressing an empty plot must open Build in the right rail while Realm stays visible on desktop",
                played,
              ),
      },
      {
        name: "deploy-sheet",
        watchMs: 1_500,
        play: async ({ browser, extraScreenshot }) => {
          browser.press("Escape");
          await readUntil(
            () => browser.read(SHEET_NAME),
            (name) => name === null,
            SHEET_WAIT_MS,
          );
          await pressOnceDrawn(browser, "button", DEPLOY, SHEET_WAIT_MS);
          const sheet = await readUntil(
            () => browser.read(SHEET_NAME),
            (name) => name === DEPLOY,
            PLAYABLE_WAIT_MS,
          );
          const readDeployHud = () =>
            browser.read(`(() => ({
            troopCards: [...document.querySelectorAll('[data-kit-sheet] [aria-label="Troop type"] button')].map((b) => b.getAttribute("aria-label")),
            hasSize: Boolean(document.querySelector('[data-kit-sheet] .size-row input[type="range"]')),
            deployEnabled: Boolean(document.querySelector('[data-kit-sheet] .ui-window__foot button[data-kind="primary"]:not([disabled])')),
            inRightRail: Boolean(document.querySelector('[data-rail-panel] [data-kit-sheet][aria-label=${JSON.stringify(DEPLOY)}]')),
          }))()`);
          const deployHud = await readUntil(
            readDeployHud,
            (hud) => hud.troopCards.length >= 3 && hud.hasSize && hud.deployEnabled,
            SHEET_WAIT_MS,
          );
          return {
            sheet,
            deployHud,
            shot: extraScreenshot("deploy"),
          };
        },
        verify: ({ played }) =>
          played.sheet === DEPLOY &&
          played.deployHud.troopCards.length >= 3 &&
          played.deployHud.hasSize &&
          played.deployHud.deployEnabled &&
          (!onADesktop() || played.deployHud.inRightRail)
            ? completed(played)
            : failed("Deploy sheet must open at full stack with troop cards, its size row and enabled Deploy", played),
      },
    ],
  },
  "lab-panels": {
    game: labSpireGame("panels"),
    steps: [
      {
        name: "panel-research",
        watchMs: 3_000,
        play: async ({ browser, extraScreenshot }) => {
          await skipTheTutorial(browser);
          await reloadUntilPlayable(browser);
          await openPlace(browser, HUD_WORDS.research);
          const ready = await readUntil(
            () =>
              browser.read(`JSON.stringify({
                open: Boolean(document.querySelector('${onADesktop() ? "[data-wide-page] " : ""}section[aria-label="${HUD_WORDS.research}"]')),
                rows: document.querySelectorAll('section[aria-label="${HUD_WORDS.research}"] [data-node]').length,
              })`),
            (state) => state.open && state.rows > 0,
            SHEET_WAIT_MS,
          );
          return { ...ready, shot: extraScreenshot("research") };
        },
        verify: ({ played }) =>
          played.open && played.rows > 0
            ? completed(played)
            : failed("Research drawer must open with its rows visible", played),
      },
      {
        name: "panel-feed",
        watchMs: 0,
        play: async ({ browser, extraScreenshot }) => {
          await openPlace(browser, HUD_WORDS.feed);
          const ready = await readUntil(
            () =>
              browser.read(`JSON.stringify({
                open: Boolean(document.querySelector('${onADesktop() ? "[data-right-page] " : ""}section[aria-label="${HUD_WORDS.feed}"]')),
                rows: document.querySelectorAll('section[aria-label="${HUD_WORDS.feed}"] [data-feed-line]').length,
              })`),
            (state) => state.open && state.rows > 0,
            SHEET_WAIT_MS,
          );
          return { ...ready, shot: extraScreenshot("feed") };
        },
        verify: ({ played }) =>
          played.open && played.rows > 0
            ? completed(played)
            : failed("Feed drawer must open with stories visible", played),
      },
      {
        name: "panel-chat",
        watchMs: 0,
        play: async ({ browser, extraScreenshot }) => {
          await openPlace(browser, HUD_WORDS.chat);
          const ready = await readUntil(
            () =>
              browser.read(`JSON.stringify({
                open: Boolean(document.querySelector('${onADesktop() ? "[data-chat-pane] " : ""}section[aria-label="${HUD_WORDS.chat}"]')),
              })`),
            (state) => state.open,
            SHEET_WAIT_MS,
          );
          return { ...ready, shot: extraScreenshot("chat") };
        },
        verify: ({ played }) =>
          played.open ? completed(played) : failed("Chat drawer must open from its place", played),
      },
      {
        name: "panel-menu",
        watchMs: 0,
        play: async ({ browser, extraScreenshot }) => {
          const target = onADesktop() ? HUD_WORDS.settings : HUD_WORDS.menu;
          if (onADesktop()) browser.clickTab(HUD_WORDS.settings);
          else browser.tapPlace(HUD_WORDS.menu);
          const ready = await readUntil(
            () =>
              browser.read(`JSON.stringify({
                open: Boolean(document.querySelector('[aria-label="${target}"]:not(button)')),
                rows: [...document.querySelectorAll('section[aria-label="Menu"] .menu-tiles [aria-label]')].map((row) => row.getAttribute('aria-label')),
                places: [...document.querySelectorAll('nav[aria-label="Places"] button')].map((button) => button.getAttribute('aria-label')),
              })`),
            (state) => state.open && (onADesktop() || state.rows.length > 0),
            SHEET_WAIT_MS,
          );
          return { ...ready, target, shot: extraScreenshot("menu") };
        },
        verify: ({ played }) =>
          played.open &&
          (onADesktop() ||
            (played.rows.includes(HUD_WORDS.feed) &&
              played.rows.includes(HUD_WORDS.settings) &&
              played.places.includes(HUD_WORDS.research) &&
              played.places.includes(HUD_WORDS.chat)))
            ? completed(played)
            : failed("Menu or Settings must open from its control", played),
      },
      {
        name: "panel-settings",
        watchMs: 0,
        play: async ({ browser, extraScreenshot }) => {
          if (!browser.read(`Boolean(document.querySelector('.ui-settings'))`))
            await openPlace(browser, HUD_WORDS.settings);
          const ready = await readUntil(
            () =>
              browser.read(`JSON.stringify({
                rows: [...document.querySelectorAll('.ui-settings .ui-setting__name')].map((name) => name.textContent),
                qualities: [...document.querySelectorAll('.ui-settings .ui-setting')]
                  .filter((row) => row.querySelector('.ui-setting__name')?.textContent === 'Quality')
                  .flatMap((row) => [...row.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent)),
              })`),
            (state) => state.qualities.length > 0,
            SHEET_WAIT_MS,
          );
          const shot = extraScreenshot("settings");
          browser.run(["press", "Escape"]);
          return { ...ready, shot };
        },
        verify: ({ played }) =>
          played.qualities.length > 0 ? completed(played) : failed("Settings must open with its Quality row", played),
      },
    ],
  },
  "lab-hud-sheets": { game: labSpireGame("panels"), steps: HUD_SHEET_STEPS },
  "lab-share-cards": { game: labSpireGame("panels"), steps: SHARE_CARD_STEPS },
  "lab-player-page": { game: labSpireGame("panels"), steps: PLAYER_PAGE_STEPS },
  "lab-race-expired": { game: labSpireGame("race-expired"), steps: raceBoardSteps("expired") },
  "lab-race-finished": { game: labSpireGame("race-finished"), steps: raceBoardSteps("won") },

  "lab-discovered-spire": { game: labSpireGame("discovered-spire"), steps: DISCOVERED_SPIRE_STEPS },
  "lab-oath-decline": { game: labSpireGame("oath-replace"), steps: oathDiscardSteps() },
  "lab-oath-vitriol": {
    game: labSpireGame("oath-vitriol"),
    steps: [
      ...oathPickSteps(false, "Deep").slice(0, -1),
      ...deepSitesSteps(deepLossVectors[10] / RESOURCE_PRECISION).slice(3),
    ],
  },
  "lab-deep": { game: labSpireGame("deep"), steps: deepSitesSteps() },
  ...Object.fromEntries(
    [
      [1, "deep"],
      [2, "deep-middle"],
    ].map(([size, lab]) => [
      `lab-deep-rings-${size}`,
      {
        game: labSpireGame(lab),
        steps: deepBoardSteps(`rings-${size}`, ({ day }) => day?.size === size, showDeepBoard),
      },
    ]),
  ),
  "lab-deep-grown": {
    game: labSpireGame("deep-grown"),
    steps: deepBoardSteps("size-3", (board) => grownGatesMatch(board) && deepSiteKindsVisible(board, 3), showDeepBoard),
  },
  "lab-deep-settling": {
    game: labSpireGame("deep-settling"),
    steps: deepBoardSteps("settling", (board) => board.day?.size === 3 && board.rings.length === 13, showUnrolledSite),
  },
  "lab-deep-spire-settling": {
    game: labSpireGame("deep-spire-settling"),
    steps: [
      {
        name: "enter-on-map",
        play: ({ browser }) =>
          browser.read(VIEW_SWITCH_WORD) === sharedWords.layerNames[2]
            ? null
            : chooseLayer(sharedWords.layerNames[2])({ browser }),
        watchMs: 3_000,
        verify: inScene("map", sharedWords.layerNames[2]),
      },
      ...LAB_SPIRE_STEPS.slice(1, 3),
      {
        name: "spire-deep-row-settling",
        play: pressSpire,
        watchMs: 0,
        verify: ({ played: { state } }) =>
          state.depths.some((row) => row.depth === DEEP_LAYER && row.enabled && Boolean(row.line))
            ? completed(state)
            : failed("A settling Deep must offer Enter from the Spire", state),
      },
    ],
  },
  "lab-deep-crowded": {
    game: labSpireGame("deep-crowded"),
    steps: deepBoardSteps("crowded-gate", (board) => board.occupants[1] === PICKED_ARMY && board.day?.size === 1),
  },
  "lab-no-lords": {
    game: labSpireGame("upkeep"),
    steps: [
      { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
      {
        name: "no-lords-controls",
        play: async ({ browser }) => {
          const panel = await openTheArmyPanel(browser);
          const controls = browser.read(
            `JSON.stringify([...document.querySelectorAll("button")].map(button => button.getAttribute("aria-label") ?? button.textContent.trim()).filter(label => /^(Withdraw|Deposit LORDS|LORDS )|LORDS$/.test(label)))`,
          );
          return { panel, controls };
        },
        watchMs: 0,
        verify: ({ played }) =>
          played.panel?.sheet === played.panel?.army && played.controls?.length === 0
            ? completed(played)
            : failed("Army panel missing or retired LORDS controls present", played),
      },
    ],
  },
  "lab-actions-demolish": { game: labSpireGame("upkeep"), steps: DEMOLISH_ACTION_STEPS },
  "lab-actions-settle": { game: LAB_SETTLE, steps: SETTLE_ACTION_STEPS },
  "lab-aspect-settle": { game: { ...labSpireGame("aspect-settle"), entersFromHome: true }, steps: ASPECT_SETTLE_STEPS },
  "lab-aspect-settle-invited": {
    game: { ...labSpireGame("aspect-settle-invited"), entersFromHome: true },
    steps: ASPECT_SETTLE_INVITED_STEPS,
  },
  "lab-actions-fight": { game: labSpireGame("fight"), steps: FIGHT_ACTION_STEPS },
  "lab-actions-fight-lost": { game: labSpireGame("fight-lost"), steps: FIGHT_LOST_STEPS },
  "lab-hud-devices": { game: labSpireGame("map-sites"), steps: HUD_DEVICE_STEPS },
  "lab-after-battle": { game: labSpireGame("after-battle"), steps: LAB_AFTER_BATTLE_STEPS },
  "lab-visit": { game: labSpireGame("visit"), steps: LAB_VISIT_STEPS, devOverlays: true },
  "lab-reenter": { game: LAB_FROM_HOME, steps: labReenterSteps() },
  "lab-cosmetics": { game: { ...labSpireGame("wonder-skin"), entersFromHome: true }, steps: labCosmeticsSteps() },
  "lab-ruin-fight": { game: labSpireGame("ruin-fight"), steps: LAB_RUIN_FIGHT_STEPS },
  "lab-ruin-far": { game: labSpireGame("ruin-far"), steps: LAB_RUIN_FAR_STEPS },
  "lab-hover-zoom": { game: labSpireGame("after-battle"), steps: LAB_HOVER_ZOOM_STEPS, devOverlays: true },
  "lab-hover-zoom-pair": { game: labSpireGame("merge-loses-training"), steps: LAB_HOVER_ZOOM_STEPS, devOverlays: true },
  "lab-high-ground": { game: labSpireGame("high-ground"), steps: LAB_HIGH_GROUND_STEPS, devOverlays: true },
  "lab-day-turn": { game: labDayTurn("day-turn"), steps: labDayTurnSteps(RECORDED_DAY_2) },
  "lab-day-later": { game: labDayTurn("day-later"), steps: labDayTurnSteps(RECORDED_DAY_2) },
  "lab-day-turn-slow": { game: labDayTurn("day-turn-slow"), steps: labDayTurnSteps(RECORDED_DAY_2) },
  "lab-day-later-short": { game: labDayTurn("day-later-short"), steps: labDayTurnSteps(DAY_2_OUT_OF_REACH) },
  "lab-painted-buildings": {
    game: { ...LAB_SPIRE, lab: "painted-buildings" },
    steps: [
      { name: "painted-map", watchMs: 10_000, verify: inScene("map") },
      { name: "painted-board", play: goTo("Realm", "hex"), watchMs: 10_000, verify: inScene("hex") },
      { name: "return-to-map", play: goTo("Map", "map"), watchMs: 3_000, verify: inScene("map") },
    ],
  },
  "lab-realm-height": {
    game: { ...LAB_SPIRE, lab: "realm-height" },
    steps: [realmHeightStep],
    devOverlays: true,
  },
  "lab-day-turn-asleep": { game: labDayTurn("day-turn-asleep"), steps: labDayTurnAsleepSteps() },
  "lab-day-later-quiet": { game: labDayTurn("day-later-quiet"), steps: labDayLaterNoSummarySteps },
  "lab-day-later-played-on": { game: labDayTurn("day-later-played-on"), steps: labDayLaterNoSummarySteps },
  "lab-season-opens": { game: labDayTurn("season-opens"), steps: LAB_SEASON_OPENS_STEPS },
  entry: { game: FRONTIER, steps: entrySteps() },
  "lab-entry": { game: { ...LAB_SPIRE, lab: "painted-buildings" }, steps: entrySteps("painted-buildings") },
  "lab-realm-load": { game: { ...LAB_SPIRE, lab: "painted-buildings" }, steps: realmLoadSteps("painted-buildings") },
  "blitz-realm-load": { game: BLITZ, steps: realmLoadSteps() },
  "still-map": { game: FRONTIER, steps: stillMapSteps(FRONTIER_MAP) },
  "lab-still-map": { game: { ...LAB_SPIRE, lab: "painted-buildings" }, steps: stillMapSteps(FRONTIER_MAP) },
  "still-map-frozen-sun": { game: FRONTIER, steps: frozenSunStillMapSteps(FRONTIER_MAP), devOverlays: true },
  "blitz-still-map": { game: BLITZ, steps: stillMapSteps(BLITZ_MAP) },
  "blitz-still-map-frozen-sun": { game: BLITZ, steps: frozenSunStillMapSteps(BLITZ_MAP), devOverlays: true },
  "perf-session": { game: FRONTIER, steps: perfSessionSteps(LIVE_SESSION_MOVES) },
  "player-perf-session": {
    game: { ...FRONTIER, entersFromHome: true },
    answersStandingPrompts: true,
    steps: [...firstEntrySteps(), ...perfSessionSteps(PLAYER_SESSION_MOVES)],
  },
  "player-reloads": {
    game: { ...FRONTIER, entersFromHome: true },
    answersStandingPrompts: true,
    steps: [...firstEntrySteps(), ...reloadsInARow()],
  },
  "player-memory-session": {
    game: { ...FRONTIER, entersFromHome: true },
    answersStandingPrompts: true,
    steps: [...firstEntrySteps(), ...memorySessionSteps(PLAYER_SESSION_MOVES)],
  },
  "cosmetics-equip": {
    game: { ...FRONTIER, entersFromHome: true },
    answersStandingPrompts: true,
    steps: cosmeticsEquipSteps(),
  },
  "lab-perf-session": {
    game: { ...LAB_SPIRE, lab: "painted-buildings" },
    steps: perfSessionSteps(GAME_SESSION_MOVES, "painted-buildings"),
  },
  "biomes-lab-perf": { game: { page: "/lab/biomes?armies=1&beasts=1&structures=1" }, steps: LAB_PAGE_PERF_STEPS },
  "reload-watch": { game: FRONTIER, steps: reloadWatchSteps(LIVE_SESSION_MOVES) },
  resume: {
    game: FRONTIER,
    steps: resumeSteps([
      { name: "hidden-5min", asleep: false, ms: 5 * 60_000 },
      { name: "asleep-5min", asleep: true, ms: 5 * 60_000 },
      { name: "asleep-30min", asleep: true, ms: 30 * 60_000 },
    ]),
  },
  "resume-idle": { game: FRONTIER, steps: resumeSteps(IDLE_AWAYS) },
  "resume-idle-player": {
    game: FRONTIER,
    steps: [
      ENTER_ON_MAP,
      ...IDLE_AWAYS.flatMap((away) => [
        ...awaySteps(away),
        { name: `select-army-${away.name}`, play: selectTheReadiestArmy, watchMs: 3_000, verify: armySelected },
        { name: `explore-${away.name}`, play: exploreBesideArmy, watchMs: 6_000, verify: explored },
      ]),
    ],
  },
  "resume-long": { game: FRONTIER, steps: resumeSteps([{ name: "asleep-2h", asleep: true, ms: 120 * 60_000 }]) },
  "other-tab": {
    game: FRONTIER,
    steps: resumeSteps([
      { name: "other-tab-10min", asleep: false, ms: 10 * 60_000, elsewhere: OTHER_DEVICE_MOVES, inAnotherTab: true },
    ]),
  },
  "other-device": {
    game: FRONTIER,
    steps: resumeSteps([
      { name: "hidden-10min", asleep: false, ms: 10 * 60_000, elsewhere: OTHER_DEVICE_MOVES },
      { name: "asleep-30min", asleep: true, ms: 30 * 60_000, elsewhere: OTHER_DEVICE_MOVES },
    ]),
  },
  "lab-reload-watch": { game: { ...LAB_SPIRE, lab: "painted-buildings" }, steps: reloadWatchSteps(GAME_SESSION_MOVES) },
};

/**
 * The player's own realm selected on the map, and the hexes its owner holds ringed, as the page reports its selection
 * (`window.__eternumMapSelection`); the verdict keeps that report, ring population included.
 */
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

/** Nothing selected on the map and nothing ringed. */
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

const NO_SELECTION_REPORT =
  "the page reports no map selection (window.__eternumMapSelection): this build cannot show it";

/** Escape steps back: a pinned order, then the selection. */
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

/** Holds a real signed move until the operator applies a compatible release; no RPC answer is fabricated. */
async function moveAcrossRelease({ base, browser, devTools, extraScreenshot, owner }) {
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

/**
 * A next order's life, one way of leaving per step, ahead of the explores so the army's stamina goes to them first.
 * Each holds the army's first order in flight at the network for as long as it acts; refused answers that send as the
 * node refusing it, without it reaching the node; the others let it go.
 */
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

/** A desktop's HUD orders from the map itself, as Blitz's does: a right-click sends at once, nothing is queued. */
const DESKTOP_ORDERS = "a desktop orders from the map at once: the queued next order is a phone's";

/** The run plays at a desktop's width (the HUD's left column and contextual orders). */
const onADesktop = () => VIEWPORT.width >= DESKTOP_MIN_WIDTH;

const everyStock = (tiles) => tiles.includes("fragments") && tiles.includes("lords") && tiles.length > 2;

/**
 * Centres the army, finds tiles beside it that offer an order, taps and confirms the first (the first order) and, once
 * its send is held at the network, acts with the others: the tile after the first stays beside the army when it stands
 * on the first, so an order queued for it can run. The held send then goes, or fails.
 */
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
  await closePickedArmy(browser);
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

/**
 * Tiles that offer the army an order: two beside each other, and another one for a step that needs it. Its paths are
 * planned once it is selected, slower than a tap at 4x: a pass that finds none is tried once more.
 */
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

/** The console lines the client logs while `provoke` plays out. */
async function linesLoggedDuring(browser, provoke) {
  const logged = () => browser.run(["console"], { allowFailure: true }).split("\n");
  const before = logged().length;
  await provoke();
  const provoked = () =>
    logged()
      .slice(before)
      .map((line) => line.trim());
  await readUntil(provoked, (lines) => refusalErrors(lines).length > 0, REFUSAL_LOG_MS);
  return readUntilStill(provoked, REFUSAL_LOG_MS, {
    same: (now, last) => refusalErrors(now).length === refusalErrors(last).length,
    everyMs: REFUSAL_LINES_GAP_MS,
  });
}

/**
 * What each tile of the ring offers the army, the pin cleared after. A tile holding the player's own realm or another
 * of their armies selects that instead: it offers this army nothing, and the army is picked again.
 */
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

/**
 * The first tile and the one after it on the ring, both offering an order, the most Moves first (a move costs less
 * stamina), and another ring tile that offers one, if any.
 */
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

/** The order bar's next order, as a screen reader names its chip: "Next order Queued". */
const nextOrderShown = (browser) => browser.read(`Boolean(document.querySelector('[aria-label="Next order Queued"]'))`);

/** What the order bar offers after a tap: the order its row names, "short" when a cost of it is not covered, or null. */
function orderVerb(bar) {
  if (!bar) return null;
  return bar.short ? "short" : bar.verb;
}

/** The neighbour's realm and army in the far-place game, each shared by a message with its chip. */
const FAR_PLACES = { structure: 8, army: 211 };
const farPlaceChip = (kind) =>
  `section[aria-label="${HUD_WORDS.chat}"] [data-place-key$="/${kind}:${FAR_PLACES[kind]}"] button`;
const FAR_PLACE_WAIT_MS = 20_000;

/**
 * What a far place's press and its visit's Leave are read by: the scopes the lab's Herald served (its record), whether
 * the place's chip is there to press, and the map's selection.
 */
const farPlaceReading = (kind) => `JSON.stringify({
  chip: Boolean(document.querySelector(${JSON.stringify(farPlaceChip(kind))})),
  scopes: window.__labChain?.scopes ?? [],
  selection: {
    structure: window.__eternumMapSelection?.structure ?? null,
    army: window.__eternumMapSelection?.army ?? null,
    hex: window.__eternumMapSelection?.hex ?? null,
    camera: window.__eternumMapSelection?.camera ?? null,
  },
})`;

/** Where the selected place stands: a structure's selected tile, an army's own tile. */
const placeHex = (kind, selection) => (kind === "army" ? selection.army?.hex : selection.hex) ?? null;
const placeSelected = (kind, selection) =>
  selection[kind]?.id === FAR_PLACES[kind] && placeHex(kind, selection) !== null;

/**
 * Chat opened as a player opens it where its message is not shown (the desktop's strip, a phone's Chat place), then the
 * shared place's chip pressed, until the map has it selected.
 */
function openTheFarPlace(kind) {
  return async ({ browser }) => {
    if (!browser.read(farPlaceReading(kind)).chip) await openPlace(browser, HUD_WORDS.chat);
    const before = await readUntil(
      () => browser.read(farPlaceReading(kind)),
      (shown) => shown.chip,
      SHEET_WAIT_MS,
    );
    if (!before.chip) return { before, after: null };
    browser.run(["click", farPlaceChip(kind)]);
    const after = await readUntil(
      () => browser.read(farPlaceReading(kind)),
      (shown) => placeSelected(kind, shown.selection),
      FAR_PLACE_WAIT_MS,
    );
    return { before, after };
  };
}

/**
 * The far place opened as the stream brings it: out of the player's scope before the press, a visit of its owner's
 * served after it carrying it, and the map with it selected where it stands, the camera on it.
 */
export function openedTheFarPlace(kind) {
  return ({ seen, played }) => {
    // A visit's banner stands in a phone's place bar, so no place is lit: the route and the drawn scene are the map.
    if (seen.scene !== "map" || seen.rendered !== "map")
      return failed(
        `expected the map, saw the route on ${seen.scene ?? "no scene"}, ${seen.rendered ?? "no scene"} drawn`,
      );
    if (!played.after) return failed("the message's place was not there to press", played);
    const carried = (scope) => (kind === "army" ? scope.armies : scope.structures).includes(FAR_PLACES[kind]);
    // The scope the stream followed as the chip was pressed, then the ones served after the press.
    const atPress = played.before.scopes.at(-1);
    if (!atPress || atPress.visit !== null || carried(atPress))
      return blocked("the place was in view before the press: nothing out of view to open", played);
    const served = played.after.scopes.slice(played.before.scopes.length);
    if (!served.some((scope) => scope.visit !== null && carried(scope)))
      return failed("no visit brought the place into the stream", played);
    const { selection } = played.after;
    if (selection[kind]?.id !== FAR_PLACES[kind]) return failed(`the ${kind} was not selected`, played);
    const hex = placeHex(kind, selection);
    if (!hex) return failed(`the selected ${kind} stands nowhere on the map`, played);
    if (selection.camera?.col !== hex.col || selection.camera?.row !== hex.row)
      return failed(`the camera is not on the ${kind}`, played);
    return completed(played);
  };
}

/** The visit's Leave pressed as the visit steps press it, then the scopes the stream was served once it left. */
async function leaveTheFarVisit(input) {
  const played = await leaveTheVisit(input);
  const scopes = await readUntil(
    () => input.browser.read(farPlaceReading("structure")).scopes,
    (shown) => shown.at(-1)?.visit === null,
    FAR_PLACE_WAIT_MS,
  );
  return { ...played, scopes };
}

/**
 * Left for home: the stream served the player's own scope again, without the visited realm and its army, and the
 * player's realm, its board and HUD back as the season board's visit leaves (homeAgain).
 */
export function leftForHome({ seen, played }) {
  const last = played.scopes.at(-1);
  if (!last || last.visit !== null) return failed("the stream still follows the visit", played);
  if (last.structures.includes(FAR_PLACES.structure) || last.armies.includes(FAR_PLACES.army))
    return failed("the visited realm or its army stayed in the stream", played);
  return homeAgain({ seen, played });
}

async function reloadUntilPlayable(browser) {
  const before = browser.observe().timeOrigin;
  browser.run(["reload"]);
  await waitFor(browser, (seen) => seen.timeOrigin !== before && seen.playable, PLAYABLE_WAIT_MS);
}

async function waitFor(browser, predicate, timeoutMs) {
  return predicate(await readUntil(() => browser.observe(), predicate, timeoutMs));
}
