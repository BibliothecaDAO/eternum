import { deepGateTiles, deepLayout, deepSiteCount } from "@bibliothecadao/eternum/game-client";
import { balanceChange } from "../lab-answers.mjs";
import {
  sharedWords,
  deepSites,
  formatExact,
  formatShort,
  ResourcesIds,
  RESOURCE_PRECISION,
} from "@bibliothecadao/types";
import release from "../../../../../contracts/l3/world-native/schema/release-definition.json" with { type: "json" };
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { completed, failed } from "../evidence.mjs";
import { readUntil, readUntilStill, watchFor } from "../wait.mjs";
import { wordAt, wordTemplateAt } from "../../words-table.mjs";
import {
  nativeResearchConstants as researchRules,
  nativeRuleConstants as rules,
} from "../../../../../contracts/l3/world-native/schema/balance.gen.ts";
import {
  ACROSS_THE_PHONE_PX,
  DEEP_LAYER,
  DEEP_SITE_NAMES,
  HUD_WORDS,
  MERGE_STATE,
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
  attackFromTheSiteCard,
  battleTargetSteps,
  buttonLabelled,
  buttonNamed,
  cameraAtRest,
  chooseLayer,
  chooseLayerUnlessShown,
  clickToResultStep,
  closePickedArmy,
  deployFromTheDock,
  dockArmyName,
  drawn,
  elementAt,
  exactly,
  enterOnMap,
  inScene,
  oathPickSteps,
  onADesktop,
  openDailyQuestIfChip,
  openPlace,
  openTheArmyPanel,
  panInto,
  panWithKeys,
  parkThePointer,
  pickArmy,
  pickTheSpireArmy,
  putAwayTheWalletStep,
  reloadOn,
  reportTheFirstFrame,
  selectTheReadiestArmy,
  skipTheTutorial,
  spireArmyPicked,
  zoomAllTheWayIn,
  zoomAllTheWayOut,
  zoomCloser,
  zoomTheMap,
  zoomedAllTheWayIn,
  zoomedAllTheWayOut,
} from "./shared.mjs";

const KNIGHT_OATH_TIER_ONE_PRICE = release.definition.structures.research.find(
  ({ row, tier }) => row === researchRules.ROW_KNIGHT_OATHS && tier === 1,
)?.price;

if (!KNIGHT_OATH_TIER_ONE_PRICE) throw new Error("Release definition missing Knight Oath tier-1 price");

export const mapSignsSteps = (place) => [
  enterOnMap(place, place === "Map" ? null : diveToOwnArmy(place)),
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

export const baneLiftSteps = (place) => [
  enterOnMap(place, place === "Map" ? null : diveToOwnArmy(place)),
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

export const DEEP_BATTLE_TARGET_STEPS = battleTargetSteps(attackFromTheDeepCard, "Deep");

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

export const DEEP_ARMY_BATTLE_STEPS = battleTargetSteps(
  (context) => attackFromTheSiteCard(context, "Battle"),
  "Deep",
  false,
  "Battle",
  0,
);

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

export const DEEP_LOOK_STEPS = [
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

const FIELD_ALLY_ARMY = 399;

const HELD_SITE = DEEP_SITE_NAMES.find(({ key }) => key === "deep:altar");

export const deepSiteKindsVisible = ({ drawn, rings }, size) => {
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

const OPENING_STATE = `JSON.stringify({
  moment: document.querySelector("[data-tutorial-dock]")?.getAttribute("data-tutorial-dock") ?? null,
  lines: [...document.querySelectorAll("[data-tutorial-dock]")].map((node) => node.textContent),
  places: [...(document.querySelector('nav[aria-label="Places"]')?.querySelectorAll("button") ?? [])].map((node) => node.getAttribute("aria-label") ?? node.textContent),
  banner: document.querySelector("[data-daily-quest]")?.textContent ?? "",
  stores: [...document.querySelectorAll("[data-store-kind], [data-kind]")].map((node) => node.getAttribute("data-store-kind") ?? node.getAttribute("data-kind")),
})`;

const RANK_REQUESTS = `JSON.stringify(performance.getEntriesByType("resource").map((entry) => entry.name).filter((name) => /\\/leaderboard|\\/days\\/\\d+\\/ranks/.test(name)))`;

const RACE_END_STATE = `JSON.stringify((() => {
  const recap = document.querySelector("[data-cover]");
  return {
    text: recap?.textContent ?? "",
    cards: [...(recap?.querySelectorAll("[data-card]") ?? [])].map((card) => card.dataset.card),
    heights: [...(recap?.querySelectorAll("[data-race-aspect]") ?? [])].map((row) => row.textContent),
  };
})())`;

const SEASON_ENDING_STATE = `JSON.stringify({
  line: document.querySelector("[data-season-ending]")?.textContent ?? null,
  covered: document.querySelector("[data-cover]") !== null,
  markers: getComputedStyle(document.getElementById("labelrenderer")).opacity,
})`;

const RACE_FINISH_WAIT_MS = 60_000;

const mistBreaksStep = (ending) => ({
  name: "season-mist-breaks",
  play: async ({ browser, extraScreenshot }) => {
    const opening = await readUntil(
      () => browser.read(SEASON_ENDING_STATE),
      (state) => state.line?.includes(wordAt("seasonEndings.lifted")) || state.covered,
      RACE_FINISH_WAIT_MS,
    );
    extraScreenshot("winner-line");
    return opening;
  },
  verify: ({ played }) =>
    played.line === `${ending}${wordAt("seasonEndings.lifted")}` && !played.covered && played.markers === "0"
      ? completed(played)
      : failed(
          "A race won in front of the player must name its winner and say the mist lifted, over the map without its markers, before the cards",
          played,
        ),
});

export function raceEndSteps(result) {
  const ending = result === "expired" ? wordAt("aspectPage.noFinisher") : `Luminary ${wordAt("recap.tookTheSeason")}`;
  return [
    ...(result === "expired" ? [enterOnMap("Deep")] : []),
    ...(result === "finishing" ? [enterOnMap("Surface"), mistBreaksStep(ending)] : []),
    {
      name: "season-end-cards",
      play: async ({ browser }) =>
        readUntil(
          () => browser.read(RACE_END_STATE),
          (state) => state.heights.length > 0,
          PLAYABLE_WAIT_MS,
        ),
      verify: ({ played }) =>
        played.text.includes(ending) &&
        ["place", "podium", "sites", "haul"].every((card) => played.cards.includes(card)) &&
        played.heights.length === 4 &&
        played.heights[0].includes("Luminary") &&
        played.heights[0].includes(formatExact(result === "expired" ? 6_400 : 10_000))
          ? completed(played)
          : failed("A finished race must cover the map with the player's four cards and the four Aspects", played),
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
        const back = await reloadOn("Deep", "map", "race")(context);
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
        const back = await reloadOn("Deep", "map", "race")(context);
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
    {
      name: "read-aspect-race",
      play: async ({ browser, extraScreenshot }) => {
        browser.read(
          `(() => { document.querySelector('[data-daily-quest] button[aria-label=${JSON.stringify(HUD_WORDS.close)}]')?.click(); return true; })()`,
        );
        await openPlace(browser, HUD_WORDS.season);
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
          race.text.includes(boardFigure(played.race.layout, 6_400)) &&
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
  return { forecast, watching: true };
}

export const deepLossVectors = readFileSync(
  resolve(
    dirname(fileURLToPath(import.meta.url)),
    "../../../../../contracts/l3/world-native/tests/fixtures/oath-deep-loss.txt",
  ),
  "utf8",
)
  .trim()
  .split(/\s+/)
  .map(Number);

export const EVERY_DEEP_SITE = [...DEEP_SITE_NAMES.filter((each) => each !== HELD_SITE), HELD_SITE];

export const deepSitesSteps = (lossPerTick = deepLossVectors[1] / RESOURCE_PRECISION, sites = EVERY_DEEP_SITE) => [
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
      (!onADesktop() || played.framed.plates.length >= DEEP_SITE_NAMES.length) &&
      played.framed.plates.every((plate) => plate.inView)
        ? completed(played)
        : failed(
            "The Heart and both rings must draw all thirteen sites, and the desktop must frame their plates",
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

export const grownGatesMatch = ({ day, gates, spacing }) =>
  day?.size === 3 &&
  deepGateTiles(seasonDeep, { size: 3, points: [2, 0, 3, 1] }, spacing).every(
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

const ABOVE_THE_CARD_PX = [-300, -60];

const PAN_MS = 400;

const HEX_CLOSE = 1;

async function panToHex(browser, target, tolerance = HEX_CLOSE) {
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

const BOARD_FIGURES = { lanes: formatExact, towers: formatShort };

function boardFigure(layout, figure) {
  return BOARD_FIGURES[layout]?.(figure) ?? null;
}
