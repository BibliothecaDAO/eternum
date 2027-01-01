import { deepGateTiles, deepLayout, deepSiteCount } from "@bibliothecadao/eternum/game-client";
import { balanceChange } from "../lab-answers.mjs";
import {
  ASPECT_KNIGHT_SKINS,
  aspects,
  aspectName,
  GIFT_ARCHER_SKIN,
  sharedWords,
  formatExact,
  formatShort,
  ResourcesIds,
  RESOURCE_PRECISION,
} from "@bibliothecadao/types";
import release from "../../../../../contracts/l3/world-native/schema/release-definition.json" with { type: "json" };
import { isDeepStrictEqual } from "node:util";
import { completed, failed } from "../evidence.mjs";
import { mouseDrag, touchDrag } from "../browser-session.mjs";
import { boxOfFace, KEY_OF_FACE, labelCount, labelFace, labelFaces, tileOfFace } from "../map-labels.mjs";
import { FIGHT_OFFERED, visibleFightCounts } from "../offered-fight.mjs";
import { readUntil, readUntilStill } from "../wait.mjs";
import { wordAt, wordTemplateAt } from "../../words-table.mjs";
import {
  nativeResearchConstants as researchRules,
  nativeRuleConstants as rules,
} from "../../../../../contracts/l3/world-native/schema/balance.gen.ts";
import {
  ACROSS_THE_PHONE_PX,
  ARMY_BAR,
  CONTROL_ROLES,
  DEEP_LAYER,
  DEEP_SITE_NAMES,
  HUD_WORDS,
  LAB_SPIRE,
  MERGE_WAIT_MS,
  ORDER_OUTCOME_WAIT_MS,
  PAN_BURSTS,
  PAN_TAP_MS,
  PICKED_ARMY,
  PLAYABLE_WAIT_MS,
  RACE_BOARD_STATE,
  READ_GATES,
  SHEET_WAIT_MS,
  SITE_MODEL_BELOW_PLATE,
  ZOOM_IN_NOTCHES,
  armyDeployed,
  armySelected,
  armyOnScreen,
  attackFromTheSiteCard,
  battleTargetSteps,
  buttonNamed,
  cameraAtRest,
  chooseLayer,
  chooseLayerUnlessShown,
  closeDailyQuest,
  clickToResultStep,
  letThePickedArmyGo,
  deployFromTheDock,
  drawn,
  elementAt,
  enterOnMap,
  findTheAttack,
  inScene,
  oathPickSteps,
  onADesktop,
  openDailyQuest,
  openPlace,
  openTheArmyPanel,
  panInto,
  panWithKeys,
  parkThePointer,
  pickArmy,
  pickTheSpireArmy,
  readArmyStep,
  pressOnceDrawn,
  putAwayTheWalletStep,
  reloadOn,
  reportTheFirstFrame,
  selectTheReadiestArmy,
  skipTheTutorial,
  spireArmyPicked,
  wheelIntoView,
  zoomAllTheWayIn,
  zoomAllTheWayOut,
  zoomCloser,
  zoomTheMap,
  zoomedAllTheWayIn,
  zoomedAllTheWayOut,
} from "./shared.mjs";

const OATH_SLOTS_NODE = `[data-node="row-${researchRules.OATH_SLOTS_RESEARCH}"]`;
const SECOND_OATH_SLOT_ESSENCE = release.definition.structures.research_rules.Some.first_essence[1];

export const mapSignsSteps = (place) => [
  enterOnMap(place, place === "Map" ? null : diveToOwnArmy(place)),
  { name: "zoom-in", play: zoomAllTheWayIn, watchMs: 2_000, verify: zoomedAllTheWayIn(inScene("map", place)) },
  { name: "map-zoom", play: zoomAllTheWayOut, watchMs: 2_000, verify: zoomedAllTheWayOut(inScene("map", place)) },
];

const DRAWN_ARMY_SKINS = `(() => {
  const drawn = window.__eternumMapSelection?.drawnArmySkins;
  const info = window.__gameRenderer?.renderer.info;
  if (!drawn || !info) return null;
  return JSON.stringify({
    skins: drawn(),
    draws: info.render.drawCalls,
    triangles: info.render.triangles,
    textureBytes: info.memory.texturesSize,
    gpuBytes: info.memory.total,
  });
})()`;

const [PROWESS, LUMINARY, HAVOC, INSIGHT] = [1, 2, 3, 4].map((aspect) => ASPECT_KNIGHT_SKINS[aspect].paint);
const GIFT = GIFT_ARCHER_SKIN.paint;
const LAB_ARMY_PAINTS = {
  Deep: { 201: PROWESS, 420: LUMINARY, 421: HAVOC, 422: INSIGHT, 430: GIFT, 440: GIFT },
  Map: { 201: LUMINARY, 202: GIFT, 203: LUMINARY, 204: GIFT, 205: LUMINARY },
};

const wrongPaints = (skins, paints, worn) =>
  Object.entries(skins)
    .map(([army, drawn]) => ({ army, drawn, held: (worn && paints[army]) || null }))
    .filter(({ drawn, held }) => drawn !== held);

const wearsWhatItHolds =
  ({ paints, worn, armies, onStop }) =>
  (context) => {
    const stop = onStop(context);
    if (stop.status !== "completed") return stop;
    const { drawn } = context.played;
    const skins = drawn?.skins ?? {};
    const wrong = wrongPaints(skins, paints, worn);
    if (wrong.length > 0) return failed("an army is not drawn in the skin its owner holds", { wrong, drawn });
    const missing = armies.filter((army) => !(army in skins));
    if (missing.length > 0) return failed(`armies ${missing.join(", ")} are not drawn`, { drawn });
    return Object.keys(skins).some((army) => army in paints)
      ? completed({ ...drawn, distance: context.played.distance })
      : failed("none of the scene's armies is drawn", { drawn });
  };

export const armySkinSteps = (place, worn) => {
  const paints = LAB_ARMY_PAINTS[place];
  const onMap = inScene("map", place);
  const readTheSkins = async ({ browser }) => ({
    drawn: await readUntil(
      () => browser.read(DRAWN_ARMY_SKINS),
      (state) => state !== null && wrongPaints(state.skins, paints, worn).length === 0,
      SHEET_WAIT_MS,
    ),
  });
  const zoomThenRead = (zoom) => async (context) => ({ ...(await zoom(context)), ...(await readTheSkins(context)) });
  const stop = (name, play, onStop, armies = []) => ({
    name,
    play,
    watchMs: 2_000,
    verify: wearsWhatItHolds({ paints, worn, armies, onStop }),
  });
  return [
    enterOnMap(place, place === "Map" ? null : diveToOwnArmy(place)),
    stop("in-their-skins", readTheSkins, onMap),
    stop("near", zoomThenRead(zoomAllTheWayIn), zoomedAllTheWayIn(onMap)),
    stop("far", zoomThenRead(zoomAllTheWayOut), zoomedAllTheWayOut(onMap), Object.keys(paints)),
  ];
};

function diveToOwnArmy(place) {
  return async (context) => {
    const dive = await chooseLayerUnlessShown(place)(context);
    const [army] = context.browser.armies();
    await pickArmy(context.browser, army.label);
    await letThePickedArmyGo(context.browser);
    return dive;
  };
}

export const DEEP_BATTLE_TARGET_STEPS = battleTargetSteps(attackFromTheDeepCard, "Deep");

const TAKE = wordAt("deep.take");

const DEEP_TAKE_STATE = `JSON.stringify({
  sheet: document.querySelector("[data-kit-sheet]")?.getAttribute("aria-label") ?? null,
  take: [...(document.querySelector("[data-kit-sheet]")?.querySelectorAll("button") ?? [])].some((button) => (button.getAttribute("aria-label") || button.textContent.trim()) === ${JSON.stringify(TAKE)}),
  survivors: document.querySelector("[data-kit-sheet] [data-guard-survivors]")?.textContent.match(/[\\d,]+$/)?.[0] ?? null,
  ticked: document.querySelector('[data-kit-sheet] [data-guard-survivors] [role="checkbox"]')?.getAttribute("aria-checked") ?? null,
  tick: (() => {
    const box = document.querySelector('[data-kit-sheet] [data-guard-survivors] [role="checkbox"]')?.getBoundingClientRect();
    return box ? [Math.round(box.left + box.width / 2 - innerWidth / 2), Math.round(box.top + box.height / 2 - innerHeight / 2)] : null;
  })(),
  entering: document.querySelector('[data-kit-sheet] [data-take-guard-loadout] [data-transfer-loadout="enters"]')?.textContent ?? null,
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

export const DEEP_TAKE_STEPS = [
  enterOnMap("Deep"),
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

const FOE_FORECAST = elementAt('[data-fight-side="theirs"]');
const VISIBLE_FIGHT_COUNTS = visibleFightCounts(
  labelFace(`army:${PICKED_ARMY}`),
  '[data-map-label^="army:"][data-relation="enemy"]',
);
const MAP_DRAG = { from: [-120, -40], by: [90, -70] };

async function dragTheMapWithAFoePicked({ browser, devTools, extraScreenshot }) {
  const { army } = await selectTheReadiestArmy({ browser });
  const picked = browser.observe().selection?.army?.id;
  const target = await findTheAttack(browser, armyOnScreen(browser, picked));
  if (onADesktop() && target.offset) browser.tap(target.offset);
  const read = () => ({
    tile: armyOnScreen(browser, picked),
    forecast: browser.read(FOE_FORECAST)?.offset,
    counts: browser.read(VISIBLE_FIGHT_COUNTS),
  });
  const before = await readUntil(read, (view) => view.tile && view.forecast && view.counts.length === 2, SHEET_WAIT_MS);
  extraScreenshot("foe-picked");
  if (onADesktop()) mouseDrag(browser, MAP_DRAG.from, MAP_DRAG.by);
  else await touchDrag(devTools, MAP_DRAG.from, MAP_DRAG.by);
  const after = await readUntil(read, (forecast) => mapMovedUnderForecast(before, forecast), SHEET_WAIT_MS);
  extraScreenshot("dragged");
  browser.press("Escape");
  await letThePickedArmyGo(browser);
  return { army, target, before, after };
}

const mapMovedUnderForecast = (before, after) =>
  Boolean(before?.tile && after?.tile && before.forecast && after.forecast) &&
  MAP_DRAG.by.every(
    (by, axis) => (after.tile[axis] - before.tile[axis]) / by >= 0.5 && after.forecast[axis] === before.forecast[axis],
  );

const DEEP_ARMY_FIGHT = battleTargetSteps(
  (context) => attackFromTheSiteCard(context, "Battle"),
  "Deep",
  false,
  "Battle",
  0,
);

export const DEEP_ARMY_BATTLE_STEPS = [
  DEEP_ARMY_FIGHT[0],
  {
    name: "drag-with-a-foe-picked",
    play: dragTheMapWithAFoePicked,
    watchMs: 500,
    verify: ({ played }) =>
      played.before.counts.length === 2 && mapMovedUnderForecast(played.before, played.after)
        ? completed(played)
        : failed("Both counts must clear the forecast and the map must pan under it", played),
  },
  ...DEEP_ARMY_FIGHT.slice(1),
];

export function oathDiscardSteps() {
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
        const slot = answer.answered.find(({ model }) => model === "RealmSlot")?.value;
        return { declined, answer, slot };
      },
      verify: ({ played }) =>
        played.declined && played.slot === undefined
          ? completed(played)
          : failed("Discard must retain the held Oath, clear the offer and grant no stamina", played),
    },
  ];
}

export const OATH_SLOTS_STEPS = [
  { name: "enter-on-map", watchMs: 3000, verify: inScene("map") },
  clickToResultStep(
    "research-oath-slot",
    "Research",
    async ({ browser }) => {
      await openPlace(browser, HUD_WORDS.research);
      const node = await wheelIntoView(browser, OATH_SLOTS_NODE);
      if (!node || node.state !== "ready") return { node };
      browser.tap(node.offset);
      const action = await readUntil(
        () => browser.read(buttonNamed(`${wordAt("researchTree.upgrade")} ${wordAt("researchTree.names.oathSlots")}`)),
        Boolean,
        SHEET_WAIT_MS,
      );
      if (!action) return { action };
      reportTheFirstFrame(
        browser,
        "oath-researched",
        `(() => {
      const sent = (window.__labChain?.sent ?? []).filter(({ command }) => command.kind === "Research").at(-1);
      return sent?.answered.some(({ model, value }) => model === "RealmResearch" && value.level === 1) &&
        document.querySelector("[data-choice-summary]")?.textContent.includes(" · 2 ") === true;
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
      if (paid.essence !== -BigInt(SECOND_OATH_SLOT_ESSENCE) || paid.labor)
        return failed("Oath research charged the wrong price", {
          paid: { essence: String(paid.essence), labor: String(paid.labor) },
        });
      return played.watching && { watch: "oath-researched" };
    },
  ),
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
      if (Number(progress?.oath_slots) !== 2)
        return failed("The new army did not take the realm's two Oath slots", { progress });
      return armyDeployed(context);
    },
  ),
  readArmyStep(1, { slots: 1, stamina: ARMY_BAR }),
  readArmyStep(2, { slots: 2, stamina: ARMY_BAR + 6 * rules.RESEARCH_STEP_STAMINA }),
];

export const DEEP_LOOK_STEPS = [
  enterOnMap(DEEP_LAYER, chooseLayerUnlessShown(DEEP_LAYER)),
  { name: "deep-edge", play: zoomCloser(-2), watchMs: 2_000, verify: inScene("map") },
  { name: "deep-close", play: zoomCloser(3), watchMs: 1_500, verify: inScene("map") },
];

const FIELD_ALLY_ARMY = 399;

const HELD_SITE = DEEP_SITE_NAMES.find(({ key }) => key === "deep:travellerAltar");

export const deepSiteKindsVisible = ({ drawn, rings }, size) => {
  const count = deepSiteCount(size);
  if (Object.values(drawn).reduce((total, value) => total + value, 0) !== count || rings.length !== count) return false;
  return release.definition.economy.deep_rings[size - 1].every(({ sites }, ring) =>
    isDeepStrictEqual(
      rings
        .filter((entry) => entry.ring === ring)
        .map(({ kind }) => kind)
        .toSorted((a, b) => a - b),
      sites.toSorted((a, b) => a - b),
    ),
  );
};

const siteState = ({ key }) => `JSON.stringify((() => {
  const sheet = document.querySelector("[data-kit-sheet]")?.getAttribute("aria-label") ?? null;
  const guard = document.querySelector('[data-kit-sheet] [data-deep-guard="beast"]');
  const found = guard?.querySelector("[data-deep-beast], [data-fight-side='theirs']");
  const beast = found ? found.getAttribute("aria-label") ?? found.textContent : null;
  const box = ${boxOfFace(sitePlate(JSON.stringify(key)))};
  if (!box) return { sheet, beast, token: null, inView: false };
  return {
    sheet,
    beast,
    token: ${tileOfFace(sitePlate(JSON.stringify(key)), SITE_MODEL_BELOW_PLATE)},
    inView: box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight,
  };
})())`;

const sitePlate = (key) =>
  `document.querySelector('${labelFace(`deep-site:' + window.__eternumMapSelection?.siteHexes?.[${key}]?.entity + '`)}')`;

const namesItsBeast = (line, beast) =>
  beast === null ? line === null : typeof line === "string" && line.startsWith(beast);

const DEEP_HELD_SITE_STATE = `JSON.stringify({
  sheet: document.querySelector("[data-kit-sheet]")?.getAttribute("aria-label") ?? null,
  site: ${tileOfFace(sitePlate(JSON.stringify(HELD_SITE.key)), SITE_MODEL_BELOW_PLATE)},
})`;

const OPENING_STATE = `JSON.stringify({
  alertOffer: Boolean(document.querySelector("[data-site-alert-offer]")),
  lessons: [...document.querySelectorAll("[data-tutorial-dock]")].map((node) => node.dataset.tutorialDock),
  places: [...(document.querySelector('[aria-label="Places"]')?.querySelectorAll("button") ?? [])].map((node) => node.getAttribute("aria-label") ?? node.textContent),
  banner: document.querySelector("[data-daily-quest]")?.textContent ?? "",
  stores: [...document.querySelectorAll("[data-store]")].map((node) => node.getAttribute("data-store")),
})`;

const RANK_REQUESTS = `JSON.stringify(performance.getEntriesByType("resource").map((entry) => entry.name).filter((name) => /\\/leaderboard|\\/days\\/\\d+\\/ranks/.test(name)))`;

const VICTORY_STATE = `JSON.stringify((() => {
  const screen = document.querySelector("[data-game-interface]");
  const outcome = screen?.querySelector('[role="status"]')?.textContent.trim();
  const buttons = [...(screen?.querySelectorAll(${JSON.stringify(CONTROL_ROLES.button)}) ?? [])]
    .filter(button => !button.disabled && button.getClientRects().length)
    .map(button => button.getAttribute("aria-label") ?? button.textContent.trim());
  return {
    path: location.pathname + location.search,
    outcome,
    buttons,
  };
})())`;

const SEASON_ENDING_STATE = `JSON.stringify({
  line: document.querySelector("[data-season-ending]")?.textContent ?? null,
  left: !location.pathname.startsWith("/lab/game") && !location.pathname.startsWith("/g/"),
  markers: [...document.querySelectorAll("[data-label-face]")].filter((face) => face.getClientRects().length > 0).length,
})`;

const RACE_FINISH_WAIT_MS = 60_000;

const mistBreaksStep = (ending) => ({
  name: "season-mist-breaks",
  play: async ({ browser, extraScreenshot }) => {
    const opening = await readUntil(
      () => browser.read(SEASON_ENDING_STATE),
      (state) => state.line?.includes(wordAt("seasonEndings.lifted")) || state.left,
      RACE_FINISH_WAIT_MS,
    );
    extraScreenshot("winner-line");
    return opening;
  },
  verify: ({ played }) =>
    played.line?.toLowerCase() === `${ending}${wordAt("seasonEndings.lifted")}`.toLowerCase() &&
    !played.left &&
    played.markers === 0
      ? completed(played)
      : failed(
          "A race won in front of the player must name its winner and say the mist lifted, over the map without its markers, before the victory place",
          played,
        ),
});

const LEADING_HEIGHT = 64_000;

export function raceEndSteps(result) {
  const winner = 2;
  const expectedWinners = result === "expired" ? [] : [winner];
  const winnersIn = (outcome) => aspects.filter(({ name }) => outcome.includes(name)).map(({ id }) => id);
  const victory = (state) =>
    state.path === `/results/${LAB_SPIRE.chainId}-${LAB_SPIRE.gameId}?end` &&
    state.outcome &&
    isDeepStrictEqual(winnersIn(state.outcome), expectedWinners) &&
    [wordAt("launcherVictory.playAgain"), wordAt("app.results")].every((name) => state.buttons.includes(name));
  return [
    ...(result === "finishing"
      ? [enterOnMap("Surface"), mistBreaksStep(`${aspectName(winner)}${wordAt("recap.tookTheSeason")}`)]
      : []),
    {
      name: "season-ends-at-victory",
      play: async ({ browser }) => readUntil(() => browser.read(VICTORY_STATE), victory, PLAYABLE_WAIT_MS),
      verify: ({ played }) =>
        victory(played)
          ? completed(played)
          : failed(
              "A finished season must leave the match for the victory place, with its Results behind a button",
              played,
            ),
    },
  ];
}

export function raceBoardSteps() {
  return [
    enterOnMap("Deep"),
    {
      name: "opening-at-launch",
      watchMs: 0,
      play: async ({ browser, extraScreenshot }) => {
        const opening = () => browser.read(OPENING_STATE);
        const first = await readUntil(opening, (state) => state.alertOffer || state.lessons.length, PLAYABLE_WAIT_MS);
        if (first.alertOffer) {
          extraScreenshot("alert-offer");
          await pressOnceDrawn(browser, "button", wordAt("opening.alertDecline"));
        }
        const state = await readUntil(opening, (read) => !read.alertOffer && read.lessons.length, PLAYABLE_WAIT_MS);
        extraScreenshot("opening-line");
        return state;
      },
      verify: ({ played }) =>
        !played.alertOffer &&
        played.lessons.length === 1 &&
        played.lessons[0] !== "deep" &&
        !played.places.includes(HUD_WORDS.research)
          ? completed(played)
          : failed("The Deep must leave the next lesson visible while Research waits on Essence", played),
    },
    {
      name: "each-line-once-then-none-after-reload",
      watchMs: 0,
      play: async (context) => {
        const { browser } = context;
        const told = [];
        let state = browser.read(OPENING_STATE);
        for (let attempt = 0; attempt < 16 && state.lessons.length > 0; attempt += 1) {
          const lesson = state.lessons[0];
          told.push(lesson);
          browser.click(wordAt("ok"));
          state = await readUntil(
            () => browser.read(OPENING_STATE),
            (shown) => shown.lessons[0] !== lesson,
            SHEET_WAIT_MS,
          );
        }
        const back = await reloadOn("Deep", "map", "race")(context);
        await putAwayTheWalletStep(browser);
        const after = browser.read(OPENING_STATE);
        context.extraScreenshot("opening-after-reload");
        return { told, after, back: back.reloaded };
      },
      verify: ({ played }) =>
        played.back &&
        played.told.length > 0 &&
        new Set(played.told).size === played.told.length &&
        !played.after.alertOffer &&
        played.after.lessons.length === 0
          ? completed(played)
          : failed("Each line must be told once, and none again after the page loads again", played),
    },
    {
      name: "skipped-tutorial-shows-the-banner",
      watchMs: 0,
      play: async (context) => {
        await skipTheTutorial(context.browser);
        const back = await reloadOn("Deep", "map", "race")(context);
        await putAwayTheWalletStep(context.browser);
        await openDailyQuest(context.browser);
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
    {
      name: "read-aspect-race",
      play: async ({ browser, extraScreenshot }) => {
        closeDailyQuest(browser);
        await openPlace(browser, HUD_WORDS.season);
        const race = await readUntil(
          () => browser.read(RACE_BOARD_STATE),
          (state) => state.race.visible,
          PLAYABLE_WAIT_MS,
        );
        extraScreenshot("aspect-standings");
        const ownRow = await wheelIntoView(browser, "[data-season-board] [data-roster] li[data-own]");
        extraScreenshot("aspect-members");
        return { race, ownRow };
      },
      verify: ({ played }) => {
        const race = played.race?.race;
        const members = played.race?.members;
        const scoped = played.race?.scopes?.at(-1)?.structures ?? [];
        return race?.visible &&
          played.ownRow &&
          aspects.every(({ name }) => race.text.includes(name)) &&
          race.text.includes(formatExact(LEADING_HEIGHT)) &&
          members.text.includes(formatExact(1_250)) &&
          members.text.includes(formatExact(3_750)) &&
          scoped.includes(7) &&
          scoped.includes(9)
          ? completed(played)
          : failed("The scoped native race must show four heights, and both members' Glory", played);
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

const ARMY_SIDES = `JSON.stringify(Object.fromEntries([...document.querySelectorAll('${labelFaces("army")}')].map((face) => [
  ${KEY_OF_FACE}(face),
  face.dataset.tint,
])))`;

const DRAWN_SITES = `JSON.stringify({
  drawn: window.__eternumMapSelection?.drawnSites ?? {},
  rings: window.__eternumMapSelection?.drawnDeepRings ?? [],
  plates: ${JSON.stringify(DEEP_SITE_NAMES.map((site) => site.key))}.flatMap((key) => {
    const box = ${boxOfFace(sitePlate("key"))};
    if (!box) return [];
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
    () => browser.read(FIGHT_OFFERED),
    ({ attacks }) => attacks,
    SHEET_WAIT_MS,
  );
  if (!opened.attacks) return { before, opened };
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
    return ours && theirs && document.querySelector('${labelCount(`army:${armyId}`)}')?.dataset.strength === count(ours)
      && BigInt(theirs.value.troops.count) === 0n
      && document.querySelector("[data-deep-guards-head]")?.textContent.includes(${JSON.stringify(wordAt("undefended"))});
  })()`,
  );
  browser.click("Attack");
  await readUntil(
    () =>
      browser.read(
        `(window.__labChain?.sent ?? []).slice(${after}).some(({ command, answered }) => command.kind === "BattleGuard" && answered.length > 0)`,
      ),
    Boolean,
    MERGE_WAIT_MS,
  );
  await readUntil(
    () => browser.read(DEEP_HELD_SITE_STATE),
    (state) => state.sheet !== HELD_SITE.name,
    SHEET_WAIT_MS,
  );
  if (onADesktop()) browser.rightClick(before.site);
  else browser.tap(before.site);
  await readUntil(
    () => browser.read(DEEP_HELD_SITE_STATE),
    (state) => state.sheet === HELD_SITE.name,
    SHEET_WAIT_MS,
  );
  return { forecast: opened.sides, watching: true };
}

const HELD_RING = 1;

export const HELD_SITE_POISON = Number(release.definition.economy.deep_rings[0][HELD_RING].poison) / RESOURCE_PRECISION;

const BOARD_KINDS = new Set(release.definition.economy.deep_rings[0].flatMap(({ sites }) => sites));

const BOARD_SITES = DEEP_SITE_NAMES.filter(({ id }) => BOARD_KINDS.has(id));

export const EVERY_DEEP_SITE = [...BOARD_SITES.filter((each) => each !== HELD_SITE), HELD_SITE];

const HEART_KEY = "deep:foundation";

const platesFramed = ({ plates }) =>
  onADesktop()
    ? plates.length >= BOARD_SITES.length && plates.every(({ inView }) => inView)
    : [HEART_KEY, HELD_SITE.key].every((key) => plates.some((plate) => plate.key === key && plate.inView));

export const deepSitesSteps = (lossPerTick = HELD_SITE_POISON, sites = EVERY_DEEP_SITE) => [
  enterOnMap("Deep"),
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
      const visits = [];
      for (const site of sites) {
        const { name, key } = site;
        await panToHex(browser, browser.read(`window.__eternumMapSelection?.siteHexes?.["${key}"] ?? null`));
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
      const heart = sites?.[HEART_KEY];
      const inner = sites?.[HELD_SITE.key];
      const center =
        !onADesktop() && heart && inner ? { col: Math.floor((heart.col + inner.col) / 2), row: heart.row } : heart;
      await panToHex(browser, center, onADesktop() ? HEX_CLOSE : 0);
      await zoomTheMap(browser, 100, ZOOM_IN_NOTCHES);
      const framed = await readUntil(
        () => browser.read(DRAWN_SITES),
        (state) => deepSiteKindsVisible(state, 1) && platesFramed(state),
        PLAYABLE_WAIT_MS,
      );
      extraScreenshot("deep-sites");
      return { framed };
    },
    verify: ({ played }) =>
      deepSiteKindsVisible(played.framed, 1) && platesFramed(played.framed)
        ? completed(played)
        : failed(
            "The Heart and both rings must draw all thirteen sites, a desktop must frame every plate, and a phone the Heart's and the held site's",
            played,
          ),
  },
];

export const deepBoardSteps = (label, assertBoard, frame) => [
  enterOnMap(DEEP_LAYER, chooseLayerUnlessShown(DEEP_LAYER)),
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

export const deepProgressStep = {
  name: "deep-progress",
  watchMs: 0,
  play: async ({ browser, extraScreenshot }) => {
    const sites = browser.read("window.__eternumMapSelection.siteHexes");
    const heart = sites[HEART_KEY];
    const layout = deepLayout(release.definition.settlement.spacing, seasonDeep, 2);
    const inner = layout.findIndex(({ ring }) => ring === 1);
    const archive = { ...layout[inner], entity: heart.entity + inner };
    const altar = DEEP_SITE_NAMES.find(({ id }) => id === rules.DEEP_ALTAR_WARRIOR);
    const visits = [];
    for (const [name, site, kind, rate] of [
      ["heart", heart, "height", seasonDeep.building_pay.center],
      ["altar", sites[altar.key], "personal", Number(seasonDeep.altar_progress) / RESOURCE_PRECISION],
      ["archive", archive, "height", seasonDeep.building_pay.ring],
    ]) {
      await panToHex(browser, site);
      const face = `document.querySelector('${labelFace("deep-site:" + site.entity)}')`;
      const token = () => browser.read(tileOfFace(face, SITE_MODEL_BELOW_PLATE));
      if (!onADesktop()) {
        await panInto(browser, 0, ACROSS_THE_PHONE_PX, ["KeyA", "KeyD"], token);
        await panInto(browser, 1, ABOVE_THE_CARD_PX, ["KeyW", "KeyS"], token);
      }
      const target = await readUntilStill(token, SHEET_WAIT_MS);
      if (target) browser.tap(target);
      const expected = `+${rate}${wordTemplateAt("deep.perTick", ["min"])}${wordAt(`deep.kinds.${kind}`)}`;
      const read = () =>
        browser.read(`JSON.stringify(document.querySelector('[data-rate="${kind}"]')?.textContent ?? null)`);
      const shown = await readUntil(read, (value) => value === expected, SHEET_WAIT_MS);
      extraScreenshot("progress-" + name);
      visits.push({ name, expected, shown });
    }
    return visits;
  },
  verify: ({ played }) =>
    played.every(({ expected, shown }) => expected === shown)
      ? completed(played)
      : failed("A Deep site showed the wrong Progress per minute", played),
};

export const grownGatesMatch = ({ day, gates, spacing }) =>
  day?.size === 2 &&
  deepGateTiles(seasonDeep, { size: 2, points: [2, 0, 3, 1] }, spacing).every(
    ({ aspect, col, row }) => gates[aspect]?.col === col && gates[aspect]?.row === row,
  );

export const showDeepBoard = async (browser) => {
  await panToHex(browser, browser.read("window.__eternumMapSelection?.siteHexes?.['deep:foundation'] ?? null"));
  await zoomTheMap(browser, 100, ZOOM_IN_NOTCHES);
};

export const showUnrolledSite = (browser, { day, spacing }) => {
  const site = deepLayout(spacing, seasonDeep, day.size)[11];
  return panToHex(browser, { col: site.col, row: site.row });
};

const ABOVE_THE_CARD_PX = [-300, -110];

const PAN_MS = 400;

const HEX_CLOSE = 1;

export async function panToHex(browser, target, tolerance = HEX_CLOSE) {
  if (!target) throw new Error("The map has not published the hex to walk to");
  const camera = () => browser.read(`window.__eternumMapSelection?.camera ?? null`);
  const burst = async (key, ticks) => {
    const from = camera();
    await panWithKeys(browser, [key], ticks);
    const to = await cameraAtRest(browser);
    return [to.col - from.col, to.row - from.row];
  };
  const right = await burst("KeyD", PAN_MS);
  const up = await burst("KeyW", PAN_MS);
  const determinant = right[0] * up[1] - right[1] * up[0];
  if (determinant === 0)
    throw new Error(`The camera's keys move it along one line only: ${JSON.stringify([right, up])}`);
  const axes = [
    { key: "KeyD", opposite: "KeyA", share: 1, heading: 0 },
    { key: "KeyW", opposite: "KeyS", share: 1, heading: 0 },
  ];
  for (let attempt = 0; attempt < PAN_BURSTS; attempt += 1) {
    const at = camera();
    const miss = [target.col - at.col, target.row - at.row];
    const distance = Math.hypot(...miss);
    if (distance <= tolerance) return;
    const maxHold = distance <= HEX_CLOSE ? PAN_TAP_MS : PAN_MS;
    const amounts = [
      (miss[0] * up[1] - miss[1] * up[0]) / determinant,
      (right[0] * miss[1] - right[1] * miss[0]) / determinant,
    ];
    for (const [index, axis] of axes.entries()) {
      const heading = Math.sign(amounts[index]);
      if (heading !== 0 && axis.heading !== 0 && heading !== axis.heading) axis.share /= 2;
      if (heading !== 0) axis.heading = heading;
      const ticks = Math.round(Math.min(Math.abs(amounts[index]) * PAN_MS, maxHold) * axis.share);
      if (ticks > 0) await burst(heading > 0 ? axis.key : axis.opposite, ticks);
    }
  }
  const at = camera();
  throw new Error(
    `The camera did not come within ${tolerance} of hex ${target.col},${target.row} in ${PAN_BURSTS} bursts: it stands at ${at.col},${at.row}`,
  );
}
