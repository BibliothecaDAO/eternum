import {
  BuildingType,
  formatAmount,
  formatHeldAgainst,
  frontierBuildingForms,
  RealmLevels,
  REALM_LEVELS,
  resourceName,
  ResourcesIds,
} from "@bibliothecadao/types";
import { nativeResearchConstants as research } from "../../../../../contracts/l3/world-native/schema/balance.gen.ts";
import release from "../../../../../contracts/l3/world-native/schema/release-definition.json" with { type: "json" };
import { completed, failed } from "../evidence.mjs";
import { readUntil } from "../wait.mjs";
import { wordAt, wordTemplateAt } from "../../words-table.mjs";
import {
  HUD_WORDS,
  PLAYABLE_WAIT_MS,
  SHEET_NAME,
  SHEET_WAIT_MS,
  TAP_PASSES,
  buildOnAnOpenPlot,
  goTo,
  inScene,
  labSpireGame,
  onADesktop,
  returnToCastle,
  sheetButton,
} from "./shared.mjs";

const { board, upgrades } = release.definition.structures;
const { city_resource_cap: CITY, kingdom_resource_cap: KINGDOM, storage_step_bps: STEP } = board.Some;
const withOneStable = (base) => (base * (10_000 + research.STABLE_STALLS * STEP)) / 10_000;
const KINGDOM_PRICE = Number(upgrades[RealmLevels.Kingdom - 1].costs[0].amount) / 1e9;
const DONKEY_STABLE = frontierBuildingForms(BuildingType.DonkeyStable).one;
const TROOP_KINDS = ["troops", "archers", "scouts"];
const HOURS_TO_FILL = 200;

const REALM_CARD = `section[data-hud-part][aria-label="${wordAt("realm")}"]`;
const CARD_CLOSE = `${REALM_CARD} button[aria-label="${HUD_WORDS.close}"]`;
const CARD_CLOSE_SHOWN = `Boolean(document.querySelector(${JSON.stringify(CARD_CLOSE)}))`;
const cardText = (kind) =>
  `JSON.stringify(document.querySelector('[data-store-card="${kind}"]')?.closest("section")?.textContent ?? null)`;
const SHEET_TEXT = `JSON.stringify(document.querySelector("[data-kit-sheet]")?.textContent ?? null)`;

async function closeEverything(browser) {
  if (browser.read(CARD_CLOSE_SHOWN)) browser.run(["click", CARD_CLOSE]);
  for (let presses = 0; presses < 3; presses += 1) browser.press("Escape");
  await readUntil(
    () => browser.read(SHEET_NAME),
    (name) => name === null,
    SHEET_WAIT_MS,
    TAP_PASSES,
  );
}

async function openTheStore(browser, kind, says = "") {
  const cell = `${REALM_CARD} button[data-store="${kind}"]`;
  browser.openRealmCard();
  await readUntil(
    () => browser.read(`Boolean(document.querySelector(${JSON.stringify(cell)}))`),
    Boolean,
    PLAYABLE_WAIT_MS,
  );
  if (browser.read(cardText(kind)) === null) browser.run(["click", cell]);
  return readUntil(
    () => browser.read(cardText(kind)),
    (text) => Boolean(text?.includes(says)),
    PLAYABLE_WAIT_MS,
  );
}

const readStores =
  (kinds, tag) =>
  async ({ browser, extraScreenshot }) => {
    await closeEverything(browser);
    const cards = {};
    const shots = [];
    for (const kind of kinds) {
      cards[kind] = await openTheStore(browser, kind);
      shots.push(extraScreenshot(`${tag}-${kind}`));
    }
    return { cards, shots };
  };

const cardsSay = (played, wanted) => {
  const wrong = Object.entries(wanted).filter(([kind, parts]) =>
    parts.some((part) => !played.cards[kind]?.includes(part)),
  );
  return wrong.length === 0
    ? completed(played)
    : failed(`the store cards do not say ${JSON.stringify(Object.fromEntries(wrong))}`, played);
};

const outOf = (limit) => `/ ${formatAmount(limit)}`;

const letTheStoresFill = (browser) => browser.run(["eval", `window.__labChain.passHours(${HOURS_TO_FILL})`]);

async function faceBoard(browser) {
  await closeEverything(browser);
  if (!onADesktop()) await returnToCastle(browser);
}

const openTheCastle = async (browser) => {
  for (let taps = 0; taps < TAP_PASSES; taps += 1) {
    await faceBoard(browser);
    browser.tap([0, 0]);
    const sheet = await readUntil(
      () => browser.read(SHEET_NAME),
      (name) => name === wordAt("castle"),
      SHEET_WAIT_MS,
      TAP_PASSES,
    );
    if (sheet === wordAt("castle")) break;
  }
  return browser.read(SHEET_TEXT);
};

const STORE_PLOTS = [
  ...[-230, -210, -190, -170, -150, -130].flatMap((dy) => [
    [0, -dy],
    [0, dy],
  ]),
  [-60, -90],
  [60, -90],
];

const buildTheDonkeyStable = async ({ browser, extraScreenshot }) => {
  await faceBoard(browser);
  const built = await buildOnAnOpenPlot({ browser }, DONKEY_STABLE, STORE_PLOTS);
  await readUntil(() => browser.read(`Boolean(window.__labChain.sent.length)`), Boolean, PLAYABLE_WAIT_MS);
  await closeEverything(browser);
  const limit = outOf(withOneStable(CITY));
  const cards = {
    wheat: await openTheStore(browser, "wheat", limit),
    labor: await openTheStore(browser, "labor", limit),
  };
  return { built, cards, shots: [extraScreenshot("donkey-stable-built")] };
};

const raiseTheCity = async ({ browser, extraScreenshot }) => {
  const offered = await openTheCastle(browser);
  const shots = [extraScreenshot("offered")];
  const upgrade = browser.read(sheetButton(`^${wordAt("upgrade")}$`));
  if (!upgrade) return { offered, shots };
  browser.tap(upgrade.offset);
  const raised = await readUntil(
    () => browser.read(SHEET_TEXT),
    (text) => text?.includes(REALM_LEVELS[RealmLevels.Empire]),
    PLAYABLE_WAIT_MS,
  );
  shots.push(extraScreenshot("raised"));
  await closeEverything(browser);
  const cards = { labor: await openTheStore(browser, "labor", outOf(withOneStable(KINGDOM))) };
  return { offered, raised, cards, shots: [...shots, extraScreenshot("paid")] };
};

const demolishTheDonkeyStable = async ({ browser, extraScreenshot }) => {
  letTheStoresFill(browser);
  await closeEverything(browser);
  const before = await openTheStore(browser, "labor");
  const shots = [extraScreenshot("before")];
  await faceBoard(browser);
  const tapped = [];
  for (const offset of [...STORE_PLOTS, ...STORE_PLOTS.map(([dx, dy]) => [dx, Math.round(dy * 0.7)])]) {
    browser.tap(offset);
    const name = await readUntil(() => browser.read(SHEET_NAME), Boolean, SHEET_WAIT_MS);
    tapped.push({ offset, name });
    if (name === DONKEY_STABLE) break;
    if (name !== null) browser.press("Escape");
  }
  if (tapped.at(-1)?.name !== DONKEY_STABLE) return { before, tapped, shots };
  shots.push(extraScreenshot("card"));
  for (const word of [wordAt("buildingPanel.delete"), wordAt("buildingPanel.confirmDelete")]) {
    const button = await readUntil(() => browser.read(sheetButton(`^${word}$`)), Boolean, SHEET_WAIT_MS);
    if (!button) return { before, tapped, missing: word, shots };
    browser.tap(button.offset);
  }
  await readUntil(
    () => browser.read(`window.__labChain.sent.at(-1).command.kind === "DestroyBuilding"`),
    Boolean,
    PLAYABLE_WAIT_MS,
  );
  await closeEverything(browser);
  const cards = { labor: await openTheStore(browser, "labor", outOf(KINGDOM)) };
  return { before, tapped, cards, shots: [...shots, extraScreenshot("after")] };
};

const LABOR_WORD = resourceName(ResourcesIds.Labor);

const STORES_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  { name: "open-realm", play: goTo("Realm", "hex"), watchMs: 3_000, verify: inScene("hex") },
  {
    name: "three-kinds-fill-one-store",
    play: readStores(TROOP_KINDS, "filling"),
    watchMs: 0,
    verify: ({ played }) =>
      cardsSay(played, Object.fromEntries(TROOP_KINDS.map((kind) => [kind, [wordAt("fullIn"), outOf(CITY)]]))),
  },
  {
    name: "kingdom-refused",
    play: async ({ browser, extraScreenshot }) => {
      const held = await openTheStore(browser, "labor");
      const heldShot = extraScreenshot("labor");
      const sheet = await openTheCastle(browser);
      return { held, sheet, shots: [heldShot, extraScreenshot("castle")] };
    },
    watchMs: 0,
    verify: ({ played }) => {
      const pair = formatHeldAgainst(CITY, KINGDOM_PRICE);
      const line = wordTemplateAt("needsOverLimit", [pair.need, LABOR_WORD, pair.held]);
      return played.sheet?.includes(line)
        ? completed(played)
        : failed(`the castle does not say "${line}": its store can never hold the price`, played);
    },
  },
  {
    name: "donkey-stable-raises-the-limit",
    play: buildTheDonkeyStable,
    watchMs: 0,
    verify: ({ played }) =>
      cardsSay(played, { wheat: [outOf(withOneStable(CITY))], labor: [wordAt("fullIn"), outOf(withOneStable(CITY))] }),
  },
  {
    name: "stores-fill",
    play: async (context) => {
      letTheStoresFill(context.browser);
      return readStores(["labor", ...TROOP_KINDS], "full")(context);
    },
    watchMs: 0,
    verify: ({ played }) =>
      cardsSay(played, {
        labor: [wordAt("full"), formatAmount(withOneStable(CITY))],
        ...Object.fromEntries(TROOP_KINDS.map((kind) => [kind, [wordAt("full"), outOf(CITY)]])),
      }),
  },
  {
    name: "kingdom-paid",
    play: raiseTheCity,
    watchMs: 0,
    verify: ({ played }) => {
      if (!played.raised?.includes(REALM_LEVELS[RealmLevels.Empire]))
        return failed("the City was not raised to a Kingdom", played);
      return cardsSay(played, { labor: [outOf(withOneStable(KINGDOM))] });
    },
  },
  {
    name: "donkey-stable-demolished",
    play: demolishTheDonkeyStable,
    watchMs: 0,
    verify: ({ played }) =>
      played.cards
        ? cardsSay(played, { labor: [`${formatAmount(withOneStable(KINGDOM))} ${outOf(KINGDOM)}`] })
        : failed("the Donkey Stable was not found or not demolished", played),
  },
];

export const STORES_GAME = { game: labSpireGame("stores"), steps: STORES_STEPS };
