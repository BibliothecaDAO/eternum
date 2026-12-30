import { BuildingType, formatGain, RESOURCE_PRECISION, structureName, StructureType } from "@bibliothecadao/types";
import {
  BARRACKS,
  HUD_WORDS,
  LAB_CHAIN_LENGTH,
  SHEET_NAME,
  VEIL,
  armyEntered,
  armyOffers,
  armyOnScreen,
  attackFromTheSiteCard,
  buildOnAnOpenPlot,
  cameraAtRest,
  claimTheDailyQuest,
  closeDailyQuest,
  deployFromTheDock,
  enterLayer,
  focusTheArmyFromItsDock,
  goTo,
  inScene,
  labSpireGame,
  onADesktop,
  onTheOpenMap,
  panWithKeys,
  readTheArmysWayDown,
} from "./shared.mjs";
import { completed, failed } from "../evidence.mjs";
import { VIEWPORT } from "../browser-session.mjs";
import { boxOfFace, labelCount, labelFace } from "../map-labels.mjs";
import { FIGHT_OFFERED } from "../offered-fight.mjs";
import { readUntil } from "../wait.mjs";
import { wordAt } from "../../words-table.mjs";

const MOST_TILES = 8;
const MOST_ATTACKS = 6;
const LESSON_WAIT_MS = 12_000;
const ANSWER_WAIT_MS = 15_000;
const QUIET_MS = 3_000;
const FIRST_LESSONS = ["barracks", "deploy", "explore", "attack"];
const TWO_TILES_AWAY = [
  [270, 0],
  [-270, 0],
  [140, 200],
  [-150, 200],
  [135, -190],
  [-135, -190],
];

const LESSON = `JSON.stringify((() => {
  const dock = document.querySelector("[data-tutorial-dock]");
  return dock && { moment: dock.dataset.tutorialDock, status: dock.dataset.tutorialStatus, form: dock.dataset.tutorialForm, text: dock.textContent };
})())`;
const LESSONS_SEEN = `JSON.stringify(Object.keys(localStorage).filter((key) => key.startsWith("eternum:opening:")).flatMap((key) => JSON.parse(localStorage.getItem(key)).seen))`;
const reachesTheMap = (x, y) => `document.elementFromPoint(${x}, ${y})?.id === "main-canvas"`;
const LIT_EXPLORES = `JSON.stringify((window.__eternumMapSelection?.litExplores?.() ?? []).filter(({ x, y }) => ${reachesTheMap("x", "y")}).map(({ x, y }) => [Math.round(x - innerWidth / 2), Math.round(y - innerHeight / 2)]))`;
const isOnTheMap = (browser, [dx, dy]) =>
  browser.read(reachesTheMap(VIEWPORT.width / 2 + dx, VIEWPORT.height / 2 + dy));
const BUILT_CATEGORIES = `JSON.stringify((window.__labChain?.sent ?? [])
  .filter(({ command }) => command.kind === "CreateBuilding")
  .flatMap(({ answered }) => answered.filter(({ model }) => model === "Building").map(({ value }) => value.category)))`;

const FIRST_SITE = `JSON.stringify((() => {
  const rows = (window.__labChain?.sent ?? []).flatMap(({ answered }) => answered).filter(({ model, value }) => model === "ExpeditionSite" && value);
  return rows.at(-1)?.value ?? null;
})())`;

const TILES_REVEALED = `JSON.stringify((window.__labChain?.sent ?? []).filter(({ command }) => command.kind === "Explore").length)`;

const REFUSAL_SAID = `[document.querySelector("[data-order-line]")?.dataset.orderLine, document.body.innerText].some((text) => text?.includes(${JSON.stringify(wordAt("orderRefusal.too-far"))}))`;

const lessonIs = (browser, moment, status = "showing") =>
  readUntil(
    () => browser.read(LESSON),
    (lesson) => lesson?.moment === moment && lesson.status === status,
    LESSON_WAIT_MS,
  );

const answered = (browser, before) =>
  readUntil(
    () => browser.read(LAB_CHAIN_LENGTH),
    (length) => length > before,
    ANSWER_WAIT_MS,
  );

const selectedArmy = (browser) => browser.observe().selection?.army ?? null;

async function tapADarkTileTooFar({ browser, extraScreenshot }) {
  await focusTheArmyFromItsDock(browser);
  await cameraAtRest(browser);
  const army = selectedArmy(browser);
  const at = army && armyOnScreen(browser, army.id);
  if (!at) return { army };
  const offset = TWO_TILES_AWAY.map(([dx, dy]) => [at[0] + dx, at[1] + dy]).find((point) => isOnTheMap(browser, point));
  if (!offset) return { army };
  const before = browser.read(LAB_CHAIN_LENGTH);
  if (onADesktop()) browser.rightClick(offset);
  else browser.tap(offset);
  const selected = await readUntil(
    () => selectedArmy(browser),
    (army) => army === null,
    QUIET_MS,
  );
  const line = browser.read(REFUSAL_SAID);
  return {
    army,
    offset,
    selected,
    line,
    sent: browser.read(LAB_CHAIN_LENGTH) - before,
    shown: extraScreenshot("too-far"),
  };
}

const armyReleased = ({ played }) =>
  played.army && played.selected === null && !played.line && played.sent === 0
    ? completed(played)
    : failed("a distant tile must deselect the army silently without issuing an order", played);

async function litExplores(browser) {
  if (!selectedArmy(browser)) await focusTheArmyFromItsDock(browser);
  await readUntil(
    () => selectedArmy(browser),
    (army) => army?.orders > 0,
    ANSWER_WAIT_MS,
  );
  await cameraAtRest(browser);
  return browser.read(LIT_EXPLORES);
}

async function exploreAt(browser, target) {
  const before = browser.read(LAB_CHAIN_LENGTH);
  if (onADesktop()) browser.rightClick(target);
  else {
    browser.tap(target);
    browser.tap(target);
  }
  const sent = await answered(browser, before);
  return sent - before;
}

async function exploreTheLitTiles({ browser, extraScreenshot }) {
  const startedAt = Date.now();
  const lesson = await lessonIs(browser, "explore");
  if (lesson?.moment !== "explore") return { lesson, reveals: [], tiles: 0 };
  const reveals = [];
  for (let tiles = 1; tiles <= MOST_TILES; tiles += 1) {
    const lit = await litExplores(browser);
    const target = lit[0];
    if (tiles === 1 || !target) extraScreenshot(`lit-${tiles}`);
    if (!target) return { lesson, reveals, lit, stuck: true };
    const sent = await exploreAt(browser, target);
    reveals.push({ target, lit: lit.length, sent });
    if (!sent) return { lesson, reveals, stuck: true };
    if (browser.read(FIRST_SITE)) break;
  }
  const found = await lessonIs(browser, "explore", "completed");
  extraScreenshot("enemy-found");
  return {
    lesson,
    found,
    reveals,
    tiles: browser.read(TILES_REVEALED),
    site: browser.read(FIRST_SITE),
    tookMs: Date.now() - startedAt,
  };
}

const enemyFoundNearHome = ({ played }) =>
  played.site && played.found?.status === "completed" && played.tiles <= MOST_TILES
    ? completed(played)
    : failed(`the lit tiles must lead to an enemy within ${MOST_TILES} tiles`, played);

const PAN_AWAY_MS = 3_000;
const enemyInView = (browser) => {
  const at = browser.read(`JSON.stringify((() => {
    const face = ${boxOfFace(`document.querySelector('${labelFace(`structure:${browser.read(FIRST_SITE).entity_id}`)}')`)};
    return face && [face.x + face.width / 2 - innerWidth / 2, face.y + face.height / 2 - innerHeight / 2];
  })())`);
  return at !== null && onTheOpenMap(at);
};

const whatThePlayerSees = (browser) => ({ army: selectedArmy(browser), enemy: enemyInView(browser) });

const letTheArmyGo = (browser) =>
  readUntil(
    () => {
      browser.press("Escape");
      return selectedArmy(browser);
    },
    (army) => army === null,
    ANSWER_WAIT_MS,
  );

async function showTheEnemy({ browser, extraScreenshot }) {
  await letTheArmyGo(browser);
  await panWithKeys(browser, ["KeyD"], PAN_AWAY_MS);
  await cameraAtRest(browser);
  const before = whatThePlayerSees(browser);
  extraScreenshot("enemy-away");
  browser.click(HUD_WORDS.showEnemy);
  await readUntil(() => selectedArmy(browser), Boolean, ANSWER_WAIT_MS);
  await cameraAtRest(browser);
  extraScreenshot("enemy-shown");
  return { before, after: whatThePlayerSees(browser) };
}

const isEnemyShown = ({ before, after }) => before.army === null && !before.enemy && after.army !== null && after.enemy;

const WATCH_THE_WIN = `(() => {
  const told = (window.__firstWinTold = { word: false, reward: "" });
  const read = () => {
    told.word ||= document.querySelector("[data-victory-word]") !== null;
    told.reward = document.querySelector("[data-victory-burst]")?.textContent || told.reward;
  };
  new MutationObserver(read).observe(document.body, { childList: true, subtree: true, characterData: true });
  return true;
})()`;
const WIN_TOLD = `JSON.stringify(window.__firstWinTold)`;

const FIGHT_TOLD = `(() => {
  const answered = (window.__labChain?.sent ?? []).filter(({ command }) => command.kind === "BattleGuard").at(-1)?.answered ?? [];
  const standing = answered.flatMap(({ model, value }) => {
    if (!value?.troops || BigInt(value.troops.count) === 0n) return [];
    if (model === "ExplorerTroops") return [["army:" + value.explorer_id, value.troops.count]];
    return model === "Guard" ? [["structure:" + value.structure_id, value.troops.count]] : [];
  });
  return standing.length > 0 && standing.every(([key, count]) =>
    document.querySelector('${labelCount("' + key + '")}')?.dataset.strength ===
      (BigInt(count) / ${RESOURCE_PRECISION}n).toLocaleString("en-US"));
})()`;

async function attackUntilWon({ browser, extraScreenshot }) {
  const startedAt = Date.now();
  browser.eval(WATCH_THE_WIN);
  const lesson = await lessonIs(browser, "attack");
  extraScreenshot("attack-lesson");
  const enemyShown = await showTheEnemy({ browser, extraScreenshot });
  const fights = [];
  while (fights.length < MOST_ATTACKS && browser.read(FIRST_SITE)?.clear === null) {
    const before = browser.read(LAB_CHAIN_LENGTH);
    const attackStands = browser.read(FIGHT_OFFERED).attacks;
    if (attackStands) browser.click("Attack");
    else {
      if (!selectedArmy(browser)) await focusTheArmyFromItsDock(browser);
      await attackFromTheSiteCard({ browser });
    }
    const sent = await answered(browser, before);
    fights.push({ attackStands, sent: sent - before, lesson: browser.read(LESSON)?.text });
    if (sent === before) break;
    extraScreenshot(`after-attack-${fights.length}`);
    await readUntil(() => browser.read(FIGHT_TOLD), Boolean, ANSWER_WAIT_MS);
    await cameraAtRest(browser);
  }
  const won = await readUntil(
    () => browser.read(WIN_TOLD),
    ({ word, reward }) => word && reward !== "",
    LESSON_WAIT_MS,
  );
  extraScreenshot("won");
  return {
    lesson,
    enemyShown,
    won,
    fights,
    attacks: fights.length,
    clear: browser.read(FIRST_SITE)?.clear,
    tookMs: Date.now() - startedAt,
  };
}

const gainOf = ({ amount }) => formatGain(Number(amount) / RESOURCE_PRECISION);

const wonWithItsReward = ({ played }) =>
  played.clear?.reward &&
  played.won?.word &&
  played.won.reward.includes(gainOf(played.clear.reward)) &&
  isEnemyShown(played.enemyShown)
    ? completed(played)
    : failed(
        "Show must pick the army and bring the enemy back in view, the first enemy must fall, and the map must say Victory with its reward",
        played,
      );

async function whatComesNext({ browser, extraScreenshot }) {
  const victory = await lessonIs(browser, "attack", "completed");
  extraScreenshot("first-victory");
  const next = await readUntil(
    () => browser.read(LESSON),
    (lesson) => lesson === null,
    LESSON_WAIT_MS,
  );
  const later = await readUntil(() => browser.read(LESSON), Boolean, QUIET_MS);
  extraScreenshot("next-lesson");
  return { victory, next, later, seen: browser.read(LESSONS_SEEN), army: selectedArmy(browser), viewport: VIEWPORT };
}

const tutorialRestsAfterTheWin = ({ played }) =>
  played.victory?.moment === "attack" &&
  played.victory.status === "completed" &&
  played.next === null &&
  played.later === null &&
  FIRST_LESSONS.every((moment) => played.seen.includes(moment)) &&
  !played.seen.includes("tutorial-skipped") &&
  played.army?.orders > 0
    ? completed(played)
    : failed(
        "after the win the first lessons must be recorded, none left on screen, and the army free to go on",
        played,
      );

const FIRST_WIN_STEPS = [
  { name: "to-the-realm", play: goTo("Realm", "hex"), watchMs: 3_000, verify: inScene("hex") },
  { name: "build-barracks", play: buildAndWatchTheSheet, watchMs: 0, verify: barracksClosedItsSheet },
  { name: "to-the-map", play: goTo("Map", "map"), watchMs: 1_000, verify: inScene("map") },
  {
    name: "deploy",
    play: async (context) => {
      const lesson = await lessonIs(context.browser, "deploy");
      context.extraScreenshot("deploy-lesson");
      const { locate: _, ...deployed } = await deployFromTheDock(context);
      return {
        lesson,
        ...deployed,
        armies: await readUntil(
          () => context.browser.armies(),
          (armies) => armies.length > 0,
          ANSWER_WAIT_MS,
        ),
      };
    },
    watchMs: 1_000,
    verify: ({ played }) =>
      played.armies?.length === 1 ? completed(played) : failed("the first army must be deployed", played),
  },
  { name: "too-far", play: tapADarkTileTooFar, watchMs: 0, verify: armyReleased },
  { name: "explore", play: exploreTheLitTiles, watchMs: 0, verify: enemyFoundNearHome },
  { name: "attack", play: attackUntilWon, watchMs: 0, verify: wonWithItsReward },
  { name: "next", play: whatComesNext, watchMs: 0, verify: tutorialRestsAfterTheWin },
];

const SPIRE_FOUND = `JSON.stringify((window.__labChain?.sent ?? []).some(({ answered }) => answered.some(({ model }) => model === "ExpeditionSpire")))`;
const LESSON_SENTENCE = `JSON.stringify(document.querySelector("[data-tutorial-dock] [data-tutorial-sight]")?.textContent ?? null)`;

async function buildAndWatchTheSheet({ browser, extraScreenshot }) {
  browser.run(["click", "[data-tracker-tutorial]"]);
  await readUntil(() => browser.read('!!document.querySelector("[data-opening-overview]")'), Boolean, LESSON_WAIT_MS);
  extraScreenshot("briefing");
  browser.click(wordAt("opening.start"));
  await readUntil(() => browser.read('!!document.querySelector("[data-tutorial-action]")'), Boolean, LESSON_WAIT_MS);
  extraScreenshot("instruction");
  const { offers: _, ...built } = await buildOnAnOpenPlot({ browser }, BARRACKS);
  const lesson = await lessonIs(browser, "barracks", "completed");
  const buildings = browser.read(BUILT_CATEGORIES);
  const sheetAfter = await readUntil(() => browser.read(SHEET_NAME), Boolean, QUIET_MS);
  extraScreenshot("after-barracks");
  return { ...built, buildings, lesson, sheetAfter };
}

function barracksClosedItsSheet({ played }) {
  return played.buildings?.length === 1 &&
    played.buildings[0] === BuildingType.ResourceKnightT1 &&
    played.lesson?.status === "completed" &&
    played.sheetAfter === null
    ? completed(played)
    : failed("the lesson must end with the Barracks built and no sheet left open", played);
}

async function readTheLesson({ browser, extraScreenshot }, moment, status) {
  const lesson = await lessonIs(browser, moment, status);
  extraScreenshot(`${moment}-lesson`);
  return { lesson };
}

async function claimTheQuestOfItsLesson(context) {
  const { lesson } = await readTheLesson(context, "daily-quest");
  const claim = await claimTheDailyQuest(context);
  closeDailyQuest(context.browser);
  const done = await readTheLesson(context, "daily-quest", "completed");
  return { lesson, claim, done: done.lesson };
}

const questClaimed = ({ played }) =>
  played.lesson?.moment === "daily-quest" && played.claim.collected && played.done?.status === "completed"
    ? completed(played)
    : failed("the quest's lesson must show, and close once the quest is claimed", played);

async function exploreToTheSpire(context) {
  const { browser } = context;
  browser.press("Escape");
  const lit = await litExplores(browser);
  const target = lit[0];
  const sent = target ? await exploreAt(browser, target) : 0;
  return { target, lit, sent, found: browser.read(SPIRE_FOUND), lesson: browser.read(LESSON) };
}

const spireOnTheMap = ({ played }) =>
  played.found && played.lesson?.moment !== "spire"
    ? completed(played)
    : failed("the Spire must be discovered without a second instruction above the map", played);

async function readTheBossLesson({ browser, extraScreenshot }) {
  const folded = await readUntil(
    () =>
      browser.read(
        `JSON.stringify(document.querySelector('[data-tracker-tutorial][aria-expanded="false"]')?.textContent ?? null)`,
      ),
    (title) => title?.includes(structureName(StructureType.VeilBoss)),
    LESSON_WAIT_MS,
  );
  const before = browser.read(LESSON);
  extraScreenshot("boss-folded");
  browser.run(["click", "[data-tracker-tutorial]"]);
  const said = await readUntil(() => browser.read(LESSON_SENTENCE), Boolean, LESSON_WAIT_MS);
  extraScreenshot("boss-lesson");
  return { folded, before, said, lesson: browser.read(LESSON) };
}

const sendsNobodyToTheBoss = ({ played }) =>
  played.folded?.includes(structureName(StructureType.VeilBoss)) &&
  !played.before &&
  played.lesson?.moment === "spire" &&
  played.said === wordAt("opening.veilNeeds.castle")
    ? completed(played)
    : failed("the Veil lesson must stay folded until opened and explain how to grow the army", played);

const FIRST_TEN_STEPS = [
  ...FIRST_WIN_STEPS.filter(({ name }) => name !== "next"),
  { name: "claim-the-quest", play: claimTheQuestOfItsLesson, watchMs: 0, verify: questClaimed },
  { name: "find-the-spire", play: exploreToTheSpire, watchMs: 0, verify: spireOnTheMap },
  { name: "way-down", play: readTheArmysWayDown, watchMs: 0, verify: armyOffers(VEIL) },
  { name: "enter-the-veil", play: enterLayer(VEIL), watchMs: 0, verify: armyEntered(1) },
  { name: "boss-lesson", play: readTheBossLesson, watchMs: 0, verify: sendsNobodyToTheBoss },
];

export const FIRST_TEN_SETS = { "lab-first-ten": { game: labSpireGame("first-ten"), steps: FIRST_TEN_STEPS } };

const NEW_REALMS = [1, 2, 3, 4, 5];

export const FIRST_WIN_SETS = Object.fromEntries(
  NEW_REALMS.map((seed) => [
    `lab-first-win-${seed}`,
    { game: labSpireGame(`first-win-${seed}`), steps: FIRST_WIN_STEPS },
  ]),
);
