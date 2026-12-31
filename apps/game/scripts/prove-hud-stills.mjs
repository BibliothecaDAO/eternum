import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { SHOP_PACKS } from "@bibliothecadao/eternum/game-client";
import { formatDollars, sharedWords, LANGUAGE_NAMES, languages } from "@bibliothecadao/types";

import { hudLayoutExpression, judgeHudLayout } from "./client-playtest/hud-layout.mjs";
import { openPageDevTools } from "./client-playtest/browser-session.mjs";
import { startClient } from "./client-playtest/client-server.mjs";
import { createRunOwner } from "./client-playtest/run-owner.mjs";
import { PAGE_AT_REST, settle, waitFor, GAME_PLAYABLE } from "./proof-wait.mjs";
import { holdSize, PROOF_SIZES, shootPage } from "./proof-sizes.mjs";
import { runProof } from "./prove-run.mjs";
import { shopButton } from "./shop-button.mjs";
import { CHOOSE_WALLET, enabledNamed, PICKER, walletRow } from "./client-playtest/wallet-sheet.mjs";
import { wordAt, wordTemplateAt } from "./words-table.mjs";

const SCENARIOS = ["spire", "hud-crowded", "hud-deploy"];
const KEYBOARD_SCENARIO = "hud-deploy";
const SIZES = [PROOF_SIZES.s22, PROOF_SIZES.s22Chrome, PROOF_SIZES.narrow, PROOF_SIZES.desktop];
const FLOW_SIZES = SIZES.filter((size) => size.name !== "s22-chrome");
const SHOP = wordAt("shop.title");
const ENTRY_MS = 90_000;
const PRESS_WAIT_MS = 10_000;
const SKIP_PRESSES = 2;
const tutorial = "[data-tutorial-dock] button";
const DEPLOY_BUTTON = `button[aria-label=${JSON.stringify(wordAt("deployWord"))}]`;
const AMOUNT_FIELD = "[data-kit-sheet] [data-size-row] input:not([type=range])";
const KEYBOARD_PX = 336;
const DAY_CLOCK = `[aria-label=${JSON.stringify(wordAt("todayWord"))}]`;
const KEYBOARD_MIN_MAP = Number(
  readFileSync(new URL("../src/tokens.ts", import.meta.url), "utf8").match(/"keyboard-min-map": "(\d+)px"/)[1],
);

const TOP_BAR = `(() => {
  const day = document.querySelector(${JSON.stringify(DAY_CLOCK)});
  return { day: day?.textContent, clipped: !!day?.querySelector("[data-cut-words]"), stores: document.querySelectorAll("[data-frame-realm]").length };
})()`;

const BROKEN_IMAGES = `[...document.images].filter((image) => image.currentSrc && image.complete && image.naturalWidth === 0).map((image) => image.currentSrc)`;

const imagesCheck = (broken) => ({ check: "every image on the page loads", ok: broken.length === 0, broken });

const topBarChecks = ({ day, clipped, stores }) => [
  { check: "the day stands whole at rest", ok: Boolean(day) && !clipped, day },
  { check: "the Realm plate stands once at rest", ok: stores === 1, stores },
];

const SETTINGS = wordAt("settingsWord");

const press = (selector) => `(() => {
  const target = document.querySelector(${JSON.stringify(selector)});
  target?.click();
  return Boolean(target);
})()`;

const pressNamed = (selector, name) => `(() => {
  const target = [...document.querySelectorAll(${JSON.stringify(selector)})]
    .find((node) => node.textContent.trim() === ${JSON.stringify(name)} || node.getAttribute("aria-label") === ${JSON.stringify(name)});
  target?.click();
  return Boolean(target);
})()`;

const pressable = (selector, name) => `[...document.querySelectorAll(${JSON.stringify(selector)})]
  .some((node) => !node.disabled && (node.textContent.trim() === ${JSON.stringify(name)} || node.getAttribute("aria-label") === ${JSON.stringify(name)}))`;

const fieldHolds = (selector, words) =>
  `document.querySelector(${JSON.stringify(selector)})?.value === ${JSON.stringify(words)}`;

const tab = (name) => pressNamed('[role="tab"]', name);

const OPEN_MENU = press('[data-place-key="menu"]');
const MENU = `section[aria-label=${JSON.stringify(wordAt("menu"))}]`;
const inMenu = (word) => pressNamed(`${MENU} button`, word);

const OPEN_SHOP = [
  {
    name: "store",
    act: pressNamed("[data-place-key]", SHOP),
    or: [OPEN_MENU, inMenu(SHOP)],
  },
];

const OPEN_TODAY = press(`button${DAY_CLOCK}`);
const CHAT_PANE = "[data-chat-pane]";
const CHAT_FIELD = `${CHAT_PANE} input:not([type=range])`;
const LONG_MESSAGE = `${CHAT_PANE} [data-message-id="match-chat-long"]`;
const inWindow = (name) => pressNamed('[role="dialog"] button', name);
const windowNamed = (name) =>
  `[...document.querySelectorAll('[role="dialog"]')].at(-1)?.getAttribute("aria-label") === ${JSON.stringify(name)}`;
const present = (selector) => `document.querySelector(${JSON.stringify(selector)}) !== null`;

const ABOUT_REALMS = wordAt("settings.aboutRealms");
const aboutFold = (expanded) => enabledNamed(`[role="dialog"] button[aria-expanded="${expanded}"]`, ABOUT_REALMS);
const toggleAbout = (expanded) => ({
  act: `(() => {
    const fold = ${aboutFold(!expanded)};
    fold?.click();
    return Boolean(fold);
  })()`,
  shows: `Boolean(${aboutFold(expanded)})`,
});
const PAY_WELCOME = wordTemplateAt("fragmentsPage.pay", [formatDollars(SHOP_PACKS.Welcome.cents)]);
const ETHEREUM = walletRow("ethereum");
const QUEST_CHIP = "[data-daily-quest-chip]";
const QUEST_CARD = {
  name: "quest-card",
  act: press(QUEST_CHIP),
  or: [OPEN_TODAY],
  shows: present("[data-daily-quest]"),
};

const MENU_STEP = {
  name: "menu",
  phoneOnly: true,
  act: OPEN_MENU,
  shows: [pressable(`${MENU} button`, SETTINGS), `!(${present(`${MENU} button${DAY_CLOCK}`)})`].join(" && "),
  whole: true,
};

const PANELS = [
  { name: "today", act: OPEN_TODAY, shows: present("[data-today]"), whole: true },
  { name: "today-closed", act: OPEN_TODAY, shows: `!(${present("[data-today]")})`, whole: true },
  {
    name: "shop",
    act: pressNamed("[data-place-key]", SHOP),
    or: [OPEN_MENU, inMenu(SHOP)],
  },
  MENU_STEP,
  { name: "menu-closed", phoneOnly: true, act: OPEN_MENU },
  QUEST_CARD,
  {
    name: "army",
    act: press('[aria-label="Armies"] button'),
  },
].map((step) => ({ ...step, laidOut: true }));

const SHOP_ENTRY = `(() => {
  const menu = document.querySelector('[data-place-key="menu"]') !== null;
  const place = [...document.querySelectorAll("[data-place-key]")].some((tab) => tab.getAttribute("aria-label") === ${JSON.stringify(SHOP)});
  return { menu, place };
})()`;

const shopEntryCheck = (entry, phone) => ({
  check: phone ? "the Menu leads to the shop, and no place is the shop" : "the shop is a place",
  ok: phone ? entry.menu && !entry.place : entry.place && !entry.menu,
  entry,
});

const STANDING = `document.querySelector("[data-quest-standing]")?.dataset.questStanding ?? null`;
const collect = (word, standing) => ({
  name: "collected",
  act: pressNamed("[data-quest-layout] button", wordAt(`dayBanner.${word}`)),
  standing,
});

const OPEN_OATH = {
  name: "oath-pick",
  act: press("[data-oath-waiting]"),
  shows: present("[data-oath-card]"),
  centered: "[data-oath-pick]",
  whole: true,
};
const CONFIRM_OATH = {
  name: "confirmed",
  act: press('[data-oath-pick] [role="alertdialog"] button:last-child'),
};

const pressPlace = (word) => `(() => {
  const slot = [...document.querySelectorAll('[aria-label="Places"] button')].find(
    (button) => button.getAttribute("aria-label") === ${JSON.stringify(word)} || button.lastElementChild?.textContent.trim() === ${JSON.stringify(word)},
  );
  slot?.click();
  return Boolean(slot);
})()`;

const TOGGLE_CHAT = `(() => {
  const bar = document.querySelector('[data-chat-strip], [data-place-key="chat"]');
  if (!bar) return false;
  const rect = bar.getBoundingClientRect();
  if (!bar.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))) return false;
  bar.click();
  return true;
})()`;

const SEASON_BOARD_WORDS = `(() => {
  const board = document.querySelector("[data-season-board]");
  return board ? board.textContent.split(/\\s+/).filter((word) => /[\\p{L}\\p{N}]/u.test(word)).length : null;
})()`;
const DAY_END_PASSED = `(() => {
  document.querySelector("[data-day-continue]")?.click();
  return document.querySelector("[data-day-end]") === null;
})()`;
const OPEN_SEASON = {
  name: "season",
  act: pressPlace(wordAt("seasonWord")),
  or: [OPEN_MENU, inMenu(wordAt("seasonWord"))],
  read: SEASON_BOARD_WORDS,
  shows: present('[data-season-board="race"] [data-aspect-id]'),
  whole: true,
};

const MATCH_WINDOWS = [
  {
    name: "settings",
    act: pressNamed("[data-place-key]", SETTINGS),
    or: [OPEN_MENU, inMenu(SETTINGS)],
    shows: [
      windowNamed(SETTINGS),
      present('[role="dialog"] a[href][target="_blank"][rel~="noopener"][rel~="noreferrer"]'),
      pressable('[role="dialog"] button', wordAt("settings.leaveGame")),
    ].join(" && "),
    side: `[role="dialog"][aria-label=${JSON.stringify(SETTINGS)}]`,
    above: "[data-chat-strip]",
  },
  { name: "about", ...toggleAbout(true) },
  { name: "about-folded", ...toggleAbout(false) },
  {
    name: "graphics-changed",
    act: press('[role="dialog"] [role="tab"][aria-selected="false"]'),
    shows: pressable('[role="dialog"] button', wordAt("settings.reload")),
  },
  { name: "settings-closed", dismiss: true, shows: `!(${present('[role="dialog"]')})` },
  {
    name: "chat",
    until: TOGGLE_CHAT,
    shows: `${present(LONG_MESSAGE)} && !(${pressable('[role="tab"]', wordAt("events.feed"))})`,
  },
  { name: "chat-closed", until: TOGGLE_CHAT, shows: `!(${present(CHAT_PANE)})` },
  { name: "chat-return", until: TOGGLE_CHAT, shows: present(LONG_MESSAGE) },
  {
    name: "message-pressed",
    act: press(`${LONG_MESSAGE} button`),
    shows: pressable(`${LONG_MESSAGE} button`, wordAt("chat.reply")),
  },
  { name: "mention", types: "@", field: CHAT_FIELD, shows: present(`${CHAT_PANE} [role="option"]`) },
  { name: "typing", types: "Dagny on my way", field: CHAT_FIELD, shows: fieldHolds(CHAT_FIELD, "@Dagny on my way") },
  { name: "messages", act: tab(wordAt("chat.messages")), shows: present(CHAT_PANE) },
].map((step) => ({ ...step, whole: true }));

const FLOWS = {
  "match-chat": MATCH_WINDOWS,
  "oath-pick": [OPEN_OATH, { name: "reroll", act: press('[data-reroll-oath="0"] button') }, CONFIRM_OATH],
  "oath-replace-rerolls": [
    OPEN_OATH,
    { name: "reroll", act: press('[data-reroll-oath="1"] button') },
    CONFIRM_OATH,
    { name: "swear", act: press("[data-oath-swear] button"), centered: "[data-replacing]" },
    { name: "replace", act: press("[data-replace-oath]") },
    CONFIRM_OATH,
  ],
  race: [OPEN_SEASON],
  "race-crowded": [{ name: "day-end-passed", until: DAY_END_PASSED }, OPEN_SEASON],
  "hud-crowded": PANELS,
  "bane-warrior": [{ ...QUEST_CARD, standing: "running" }],
  "bane-worker": [{ ...QUEST_CARD, standing: "completed" }],
  quest: [{ ...QUEST_CARD, standing: "completed" }, collect("claim", "collected")],
  shop: [
    ...OPEN_SHOP,
    { name: "fragments", act: tab(sharedWords.fragments.other) },
    { name: "items", act: tab(wordAt("shop.tabs.items")) },
    { name: "packs", act: tab(wordAt("shop.tabs.packs")) },
    {
      name: "checkout",
      act: press(shopButton(wordAt("shop.packs.Welcome"))),
      shows: pressable('[role="dialog"] button', PAY_WELCOME),
      whole: true,
    },
    { name: "wallets", act: inWindow(PAY_WELCOME), shows: present(ETHEREUM), whole: true },
    {
      name: "another-wallet",
      act: press(ETHEREUM),
      shows: `${present(PICKER)} || ${pressable('[role="dialog"] button', CHOOSE_WALLET)}`,
      whole: true,
    },
  ],
  bag: [
    ...OPEN_SHOP,
    { name: "items", act: tab(wordAt("shop.tabs.items")) },
    { name: "packs", act: tab(wordAt("shop.tabs.packs")) },
    { name: "gift-seal", act: press(shopButton(sharedWords.ancientSeal.one)) },
  ],
};

const DAY_END_MS = 30_000;
const layoutCheck = (b, check) => {
  const { status, reason } = judgeHudLayout(
    JSON.parse(b.evaluate(hudLayoutExpression(catalogOf(b.evaluate("document.documentElement.lang"))))),
  );
  return { check, ok: status === "completed", reason };
};

const MATCH_HOLDS_THE_SCREEN = `document.documentElement.dataset.screenHolder === "match"`;
const CUT_WORDS = `[...document.querySelectorAll("[data-cut-words]")].map((node) => node.textContent.trim())`;

const typeInto = async (b, devTools, { field, types }, size) => {
  b.evaluate(size.phone ? keyboardUp(size.height - KEYBOARD_PX, field) : focusOn(field));
  await devTools.send("Input.insertText", { text: types });
  return b.evaluate(`document.activeElement === document.querySelector(${JSON.stringify(field)})`);
};

const typingChecks = (b, { field }, size) => {
  if (!size.phone) return [];
  const foot = b.evaluate(`document.querySelector(${JSON.stringify(field)})?.getBoundingClientRect().bottom ?? null`);
  return [
    { check: "the field stands above the keyboard", ok: foot !== null && foot <= size.height - KEYBOARD_PX, foot },
  ];
};

const sideCheck = (b, step) => {
  const bounds = (selector) =>
    b.evaluate(`document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect().toJSON() ?? null`);
  const box = bounds(step.side);
  const below = step.above && bounds(step.above);
  const width = b.evaluate("innerWidth");
  return {
    check: `${step.name} leaves the map centre${step.above ? " and chat strip" : ""} clear`,
    ok: !!box && box.left > width / 2 && box.right <= width && (!step.above || (!!below && box.bottom <= below.top)),
    box,
    below,
  };
};

const wholeChecks = (b, step, shown) => {
  const cut = b.evaluate(CUT_WORDS);
  return [
    { check: `${step.name} shows what it opens`, ok: shown },
    { check: `no word is cut short at ${step.name}`, ok: cut.length === 0, cut },
    { check: `the match holds the screen at ${step.name}`, ok: b.evaluate(MATCH_HOLDS_THE_SCREEN) },
  ];
};

const actOn = async (b, devTools, step, size) => {
  if (step.dismiss) {
    if (size.phone) return b.evaluate(inWindow(wordAt("close")));
    b.run("press", "Escape");
    return true;
  }
  if (step.until) return waitFor(b, step.until, DAY_END_MS);
  if (step.types) return typeInto(b, devTools, step, size);
  return b.evaluate(step.act);
};

const playFlow = async (b, devTools, out, record, size) => {
  for (const [index, step] of FLOWS[record.scenario].entries()) {
    if (step.phoneOnly && !size.phone) continue;
    let pressed = await actOn(b, devTools, step, size);
    for (const fallback of pressed ? [] : (step.or ?? [])) {
      pressed = b.evaluate(fallback);
      await settle(b, PAGE_AT_REST, 10_000);
    }
    const shown = !step.shows || (await waitFor(b, step.shows, PRESS_WAIT_MS));
    await settle(b, PAGE_AT_REST, 10_000);
    const name = `${record.scenario}-${record.size}-${String(index + 1).padStart(2, "0")}-${step.name}`;
    record.checks.push({
      check: `the ${step.name} step is pressed`,
      ok: pressed,
      still: await shootPage(devTools, out, name),
    });
    record.checks.push(imagesCheck(b.evaluate(BROKEN_IMAGES)));
    if (step.read) {
      const words = b.evaluate(step.read);
      record.checks.push({
        check: `the ${step.name} step's surface is drawn, its words counted`,
        ok: words !== null,
        words,
      });
    }
    if (step.centered) {
      const box = b.evaluate(
        `document.querySelector(${JSON.stringify(step.centered)})?.getBoundingClientRect().toJSON() ?? null`,
      );
      const width = b.evaluate("innerWidth");
      record.checks.push({
        check: `${step.name} is centered over the map`,
        ok: !!box && box.width > 0 && box.left >= 0 && Math.abs(box.left + box.right - width) <= 2,
        box,
      });
    }
    if (step.side && !size.phone) record.checks.push(sideCheck(b, step));
    if (step.whole) record.checks.push(...wholeChecks(b, step, shown));
    if (step.types) record.checks.push(...typingChecks(b, step, size));
    if (step.laidOut) record.checks.push(layoutCheck(b, `the HUD's layout holds after ${step.name}`));
    if (step.standing) {
      const standing = b.evaluate(STANDING);
      record.checks.push({ check: `the quest stands ${step.standing}`, ok: standing === step.standing, standing });
    }
  }
};

const focusOn = (field) => `document.querySelector(${JSON.stringify(field)})?.focus() ?? null`;

const keyboardUp = (height, field) => `(() => {
  ${focusOn(field)};
  Object.defineProperty(visualViewport, "height", { configurable: true, get: () => ${height} });
  visualViewport.dispatchEvent(new Event("resize"));
  return document.documentElement.dataset.keyboard ?? null;
})()`;

const KEYBOARD_DOWN = `(() => {
  document.activeElement?.blur();
  delete visualViewport.height;
  visualViewport.dispatchEvent(new Event("resize"));
  return document.documentElement.dataset.keyboard ?? null;
})()`;

const DEPLOY_SHEET = `(() => {
  const sheet = document.querySelector("[data-kit-sheet]")?.getBoundingClientRect();
  const field = document.querySelector(${JSON.stringify(AMOUNT_FIELD)});
  const row = field?.closest("[data-size-row]");
  return {
    top: sheet ? Math.round(sheet.top) : null,
    bottom: sheet ? Math.round(sheet.bottom) : null,
    amount: field?.value ?? null,
    amountWhole: field ? field.scrollWidth <= field.clientWidth : false,
    rowWhole: row ? row.scrollWidth <= row.clientWidth : false,
  };
})()`;

const keyboardChecks = (sheet, keyboardTop) => [
  { check: "the deploy sheet sits on the keyboard", ok: Math.abs(sheet.bottom - keyboardTop) <= 1, sheet, keyboardTop },
  { check: "the map keeps its least band over the sheet", ok: sheet.top >= KEYBOARD_MIN_MAP, sheet },
  { check: "the amount stands whole", ok: sheet.amountWhole && sheet.rowWhole, sheet },
];

const proveDeployOnKeyboard = async (b, devTools, out, record, size) => {
  const name = `${record.scenario}-${record.size}`;
  b.evaluate(press(DEPLOY_BUTTON));
  await settle(b, PAGE_AT_REST, 10_000);
  const opened = b.evaluate(keyboardUp(size.height - KEYBOARD_PX, AMOUNT_FIELD)) === "open";
  await settle(b, PAGE_AT_REST, 10_000);
  const still = await shootPage(devTools, out, `${name}-keyboard`);
  record.checks.push({ check: "the keyboard opens on the amount", ok: opened, still });
  record.checks.push(...keyboardChecks(b.evaluate(DEPLOY_SHEET), size.height - KEYBOARD_PX));
  b.evaluate(KEYBOARD_DOWN);
};

const enterScenario = async (b, baseUrl, scenario) => {
  b.run("open", `${baseUrl}/lab/game?scenario=${scenario}`, "--ignore-https-errors");
  const entered = await waitFor(b, GAME_PLAYABLE, ENTRY_MS);
  if (!entered) return false;
  const phrases = catalogOf(b.evaluate("document.documentElement.lang"));
  b.evaluate(pressNamed(tutorial, phrases["kit.OPENING.showLesson"]));
  const pressSkipTutorial = pressNamed(tutorial, phrases["kit.OPENING.skipTutorial"]);
  for (let presses = 0; presses < SKIP_PRESSES && b.evaluate(pressSkipTutorial); presses += 1)
    await settle(b, PAGE_AT_REST, 10_000);
  return entered;
};

const checkDayHovers = async (b, devTools, out, record) => {
  const selector = `[data-store], button${DAY_CLOCK}, [data-day-effect], ${QUEST_CHIP}`;
  const targets = b.evaluate(`[...document.querySelectorAll(${JSON.stringify(selector)})].map(node => {
    const { left, top, width, height } = node.getBoundingClientRect();
    return { x: left + width / 2, y: top + height / 2, label: node.getAttribute("aria-label") };
  })`);
  record.checks.push({
    check: "the stock strip, clock, effects and quest are present",
    ok:
      targets.length > 0 &&
      ["[data-store]", DAY_CLOCK, "[data-day-effect]", QUEST_CHIP].every((part) => b.evaluate(present(part))),
  });
  for (const [index, { x, y, label }] of targets.entries()) {
    await devTools.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    const ok = await waitFor(
      b,
      `document.querySelectorAll(${JSON.stringify(selector)})[${index}]?.hasAttribute("data-tip-shown")`,
      1000,
    );
    const still = await shootPage(devTools, out, `day-hover-${index}`);
    record.checks.push({ check: `hover shows ${label}`, ok, still });
  }
  await devTools.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 });
};

const proveStill = async (b, devTools, baseUrl, out, scenario, size) => {
  b.run("open", "about:blank");
  await holdSize(devTools, size);
  const record = { scenario, size: size.name, ready: false, presses: [], checks: [] };
  record.ready = await enterScenario(b, baseUrl, scenario);
  if (!record.ready) return record;
  await settle(b, PAGE_AT_REST, 15_000);
  record.still = await shootPage(devTools, out, `${scenario}-${size.name}`);
  record.checks.push(layoutCheck(b, "the HUD's layout holds"));
  record.checks.push(imagesCheck(b.evaluate(BROKEN_IMAGES)));
  if (size.phone) record.checks.push(...topBarChecks(b.evaluate(TOP_BAR)));
  record.checks.push(shopEntryCheck(b.evaluate(SHOP_ENTRY), size.phone && size !== tablet));
  if (!size.phone && scenario === "hud-crowded") await checkDayHovers(b, devTools, out, record);
  if (FLOWS[scenario]) await playFlow(b, devTools, out, record, size);
  if (size.phone && scenario === KEYBOARD_SCENARIO) await proveDeployOnKeyboard(b, devTools, out, record, size);
  return record;
};

const tablet = { name: "tablet", width: 820, height: 1180, scale: 1, phone: true };
const deviceSizes = [{ name: "phone", width: 390, height: 844, scale: 1, phone: true }, tablet, PROOF_SIZES.desktop];

const catalogOf = (language) =>
  JSON.parse(
    readFileSync(new URL(`../../../packages/types/src/words/locales/${language}.json`, import.meta.url), "utf8"),
  );
const languageFold = (label) =>
  `[...document.querySelectorAll('[role="dialog"] button[aria-expanded]')].find(button=>button.textContent.includes(${JSON.stringify(label)}))`;

async function pressLanguage(b, language) {
  if (!(await waitFor(b, present('[role="dialog"] button[aria-expanded]'), PRESS_WAIT_MS))) return false;
  const before = b.evaluate("document.documentElement.lang");
  const fold = languageFold(catalogOf(before)["kit.SETTINGS.language"]);
  if (!(await waitFor(b, fold, PRESS_WAIT_MS))) return false;
  b.evaluate(
    `(() => {const button=${fold}; if(button.getAttribute('aria-expanded')==='false')button.click(); return true;})()`,
  );
  const name = LANGUAGE_NAMES[language];
  if (!(await waitFor(b, pressable('[role="dialog"] button', name), PRESS_WAIT_MS))) return false;
  const start = b.evaluate("performance.timeOrigin");
  if (!b.evaluate(inWindow(name))) return false;
  const changed = `document.documentElement.lang === ${JSON.stringify(language)} && performance.timeOrigin === ${start} && (${languageFold(catalogOf(language)["kit.SETTINGS.language"])})`;
  return settle(b, changed, PRESS_WAIT_MS);
}

async function recordLanguage(b, devTools, out, record, view) {
  const cut = b.evaluate(CUT_WORDS);
  const overflow = b.evaluate(
    `document.documentElement.scrollWidth > innerWidth || [...document.querySelectorAll('[role="dialog"] button')].some(button=>{const box=button.getBoundingClientRect();return box.left < -1 || box.right>innerWidth+1;})`,
  );
  record.checks.push({
    check: view,
    ok: !overflow && !cut.length,
    cut,
    overflow,
    still: await shootPage(devTools, out, `${record.scenario}-${record.size}-${view}`),
  });
}

async function proveLanguages(b, devTools, baseUrl, out, records, size) {
  b.run("open", "about:blank");
  await holdSize(devTools, size);
  const targets = size.name === "tablet" ? ["en", "de", "ja", "ru"] : languages;
  for (const language of targets) {
    const record = { scenario: language, size: size.name, checks: [], presses: [], ready: false };
    records.push(record);
    b.run("open", `${baseUrl}/lab/app/first-visit/window/settings`, "--ignore-https-errors");
    const visible = await waitFor(
      b,
      `!document.documentElement.dataset.bootCover && getComputedStyle(document.getElementById("boot-shell")).visibility === "hidden" && document.documentElement.dataset.bootState === "app-ready"`,
      ENTRY_MS,
    );
    record.ready = visible && (await pressLanguage(b, language));
    await recordLanguage(b, devTools, out, record, "picker");
    if (!record.ready) continue;
    const phrases = catalogOf(language);
    if (size.phone) b.evaluate(inWindow(phrases["kit.CLOSE"]));
    else b.run("press", "Escape");
    const closed = await settle(
      b,
      `!(${present('[role="dialog"]')}) && document.querySelector("canvas")`,
      PRESS_WAIT_MS,
    );
    record.checks.push({ check: "launcher", ok: closed });
    await recordLanguage(b, devTools, out, record, "home");
    const entered = await enterScenario(b, baseUrl, "match-chat");
    record.checks.push({
      check: "match keeps the selected language",
      ok: entered && b.evaluate("document.documentElement.lang") === language,
    });
    if (!entered) continue;
    await settle(b, PAGE_AT_REST, 15000);
    record.checks.push(layoutCheck(b, "match layout"));
    await recordLanguage(b, devTools, out, record, "match");
    const lesson = `document.querySelector("[data-tutorial-dock]")?.textContent ?? ""`;
    const initialLesson = b.evaluate(lesson);
    if (!b.evaluate(pressNamed("[data-place-key]", phrases["kit.SETTINGS"]))) {
      b.evaluate(OPEN_MENU);
      await settle(b, PAGE_AT_REST);
      b.evaluate(pressNamed("button", phrases["kit.SETTINGS"]));
    }
    const opened = (await pressLanguage(b, language === "en" ? "ja" : "en")) && (await pressLanguage(b, language));
    record.checks.push({ check: "in-match Settings", ok: opened });
    if (!size.phone && initialLesson)
      record.checks.push({ check: "tutorial returns to selected language", ok: b.evaluate(lesson) === initialLesson });
    await recordLanguage(b, devTools, out, record, "settings");
    b.run("open", "about:blank");
  }
}

const [givenUrl, outDir, only] = process.argv.slice(2);
if (!givenUrl || !outDir) {
  console.error("usage: prove:hud <base-url|build> <out-dir> [scenario,...]");
  process.exit(2);
}
const scenarios = only ? only.split(",") : SCENARIOS;

const proveHud = (baseUrl) =>
  runProof(
    { parent: resolve(outDir), name: "hud-stills", baseUrl, where: ({ scenario, size }) => ({ scenario, size }) },
    async (b, out, records) => {
      b.run("open", `${baseUrl}/lab`, "--ignore-https-errors");
      const devTools = await openPageDevTools({ run: (args) => b.run(...args) });
      try {
        if (only === "languages") {
          for (const size of deviceSizes) await proveLanguages(b, devTools, baseUrl, out, records, size);
          return;
        }
        for (const scenario of scenarios) {
          const chat = scenario === "match-chat";
          const sizes = SCENARIOS.includes(scenario) ? SIZES : chat ? [...FLOW_SIZES, tablet] : FLOW_SIZES;
          for (const size of sizes) records.push(await proveStill(b, devTools, baseUrl, out, scenario, size));
        }
      } finally {
        devTools.close();
      }
    },
  );

const owner = createRunOwner();
try {
  const served =
    givenUrl === "build" ? await startClient({ owner, runDir: mkdtempSync(join(tmpdir(), "prove-hud-")) }) : null;
  await proveHud(served?.baseUrl ?? givenUrl);
} finally {
  await owner.releaseAll();
}
