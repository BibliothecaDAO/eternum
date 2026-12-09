import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { HUD_LAYOUT_EXPRESSION, judgeHudLayout } from "./client-playtest/hud-layout.mjs";
import { openPageDevTools } from "./client-playtest/browser-session.mjs";
import { PAGE_AT_REST, settle, waitFor, WORLD_INTERACTIVE } from "./proof-wait.mjs";
import { runProof } from "./prove-run.mjs";
import { wordAt } from "./words-table.mjs";

const SCENARIOS = ["spire", "hud-crowded", "hud-deploy"];
const KEYBOARD_SCENARIO = "hud-deploy";
const SIZES = [
  { name: "s22", width: 384, height: 832, scale: 2.8125, phone: true },
  { name: "s22-chrome", width: 384, height: 740, scale: 2.8125, phone: true },
  { name: "narrow", width: 360, height: 740, scale: 3, phone: true },
  { name: "desktop", width: 1440, height: 900, scale: 1, phone: false },
];
const FLOW_SIZES = SIZES.filter((size) => size.name !== "s22-chrome");
const SHOP = wordAt("shop.title");
const PAY = "[data-shop-checkout-drawer] .shop-checkout button";
const ENTRY_MS = 90_000;
const NOTICE_MS = 15_000;
const PASSING_NOTICES_GONE = `document.querySelector("[data-triumph-banner]") === null`;
const SKIP_PRESSES = 2;
const SKIP_TUTORIAL = wordAt("opening.skipTutorial");
const DEPLOY_BUTTON = `button[aria-label=${JSON.stringify(wordAt("deployWord"))}]`;
const AMOUNT_FIELD = "[data-kit-sheet] .size-row input:not([type=range])";
const KEYBOARD_PX = 336;
const KEYBOARD_MIN_MAP = Number(
  readFileSync(new URL("../src/tokens.ts", import.meta.url), "utf8").match(/"keyboard-min-map": "(\d+)px"/)[1],
);

const pressSkipTutorial = `(() => {
  const skip = [...document.querySelectorAll("[data-tutorial-dock] button")]
    .find((button) => button.textContent.trim() === ${JSON.stringify(SKIP_TUTORIAL)});
  skip?.click();
  return Boolean(skip);
})()`;

const TOP_BAR = `(() => {
  const box = (node) => node?.getBoundingClientRect();
  const day = box(document.querySelector(".frontier-bar__day"));
  return [...document.querySelectorAll(".frontier-stock-chip")].map((chip) => {
    const value = chip.querySelector(".frontier-stock-chip__value");
    return {
      store: chip.dataset.store,
      text: chip.textContent.trim(),
      right: Math.round(box(chip).right),
      dayLeft: day ? Math.round(day.left) : null,
      clipped: value ? value.scrollWidth > value.clientWidth : false,
    };
  });
})()`;

const BROKEN_IMAGES = `[...document.images].filter((image) => image.currentSrc && image.complete && image.naturalWidth === 0).map((image) => image.currentSrc)`;

const imagesCheck = (broken) => ({ check: "every image on the page loads", ok: broken.length === 0, broken });

const topBarChecks = (chips) => [
  { check: "the top bar draws its stores", ok: chips.length > 0, chips },
  {
    check: "every store stands whole before the day clock",
    ok: chips.every((chip) => chip.dayLeft !== null && chip.right <= chip.dayLeft && !chip.clipped),
    chips,
  },
];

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

const tab = (key) => pressNamed('[role="tab"]', wordAt(`shop.tabs.${key}`));

const OPEN_SHOP = [
  {
    name: "store",
    act: press('[data-store="fragments"] button'),
    or: [press("[data-hud-menu]"), pressNamed(".menu-tile", SHOP)],
  },
];

const SETTINGS = wordAt("settingsWord");
const OPEN_TODAY = press(".frontier-day-wrap button");
const PANELS = [
  { name: "today", act: OPEN_TODAY },
  { name: "today-closed", act: OPEN_TODAY },
  {
    name: "shop",
    act: press('.frontier-bar button[data-store="fragments"]'),
    or: [pressNamed(".frontier-place", SHOP)],
  },
  { name: "menu", act: press("[data-hud-menu]"), or: [pressNamed(".frontier-place", SETTINGS)] },
  { name: "menu-closed", act: press("[data-hud-menu]"), or: [pressNamed(".frontier-place", SETTINGS)] },
  { name: "quest-card", act: press("[data-daily-quest-chip]") },
  {
    name: "army",
    act: press('nav[aria-label="Armies"] button'),
    or: [press('.frontier-slot[data-slot-state="army"]')],
  },
].map((step) => ({ ...step, laidOut: true }));

const SHOP_ENTRY = `(() => {
  const fragments = document.querySelector('.frontier-bar button[data-store="fragments"]') !== null;
  const place = [...document.querySelectorAll(".frontier-place")].some((tab) => tab.getAttribute("aria-label") === ${JSON.stringify(SHOP)});
  const tab = [...document.querySelectorAll(".frontier-tab")].some((tab) => tab.getAttribute("aria-label") === ${JSON.stringify(SHOP)});
  return { fragments, place, tab };
})()`;

const MEDALLIONS = `[...document.querySelectorAll("[data-medallion]")].map((medallion) => medallion.dataset.tone)`;

const shopEntryCheck = (entry, phone) => ({
  check: phone ? "the top bar opens the shop from Fragments, and no tab is the shop" : "the shop is a place",
  ok: phone ? entry.fragments && !entry.tab : entry.place && !entry.fragments,
  entry,
});

const signsCheck = (tones) => ({
  check: "the bane and the Triumph stand as medallions",
  ok: tones.includes("bane") && tones.includes("good"),
  tones,
});

const STANDING = `document.querySelector("[data-daily-quest-chip]")?.dataset.standing ?? null`;
const QUEST_CARD = { name: "quest-card", act: press("[data-daily-quest-chip]") };
const collect = (word, standing) => ({
  name: "collected",
  act: pressNamed("[data-quest-layout] button", wordAt(`dayBanner.${word}`)),
  standing,
});

const OPEN_OATH = { name: "oath-pick", act: press("[data-oath-waiting]") };
const CONFIRM_OATH = {
  name: "confirmed",
  act: press('[data-oath-pick] [role="alertdialog"] footer button:last-child'),
};

const pressPlace = (word) => `(() => {
  const slot = [...document.querySelectorAll('nav[aria-label="Places"] button')].find(
    (button) => button.getAttribute("aria-label") === ${JSON.stringify(word)} || button.lastElementChild?.textContent.trim() === ${JSON.stringify(word)},
  );
  slot?.click();
  return Boolean(slot);
})()`;

const SEASON_BOARD_WORDS = `(() => {
  const board = document.querySelector("[data-season-board]")?.closest(".ui-panel");
  return board ? board.innerText.split(/\\s+/).filter((word) => /[\\p{L}\\p{N}]/u.test(word)).length : null;
})()`;
const DAY_END_PASSED = `(() => {
  document.querySelector("[data-day-continue]")?.click();
  return document.querySelector("[data-day-end]") === null;
})()`;
const OPEN_SEASON = { name: "season", act: pressPlace(wordAt("seasonWord")), read: SEASON_BOARD_WORDS };

const NEWS = {
  name: "news",
  act: press(".whats-new-button button"),
  or: [`Boolean(document.querySelector(".season-news [data-note-title]"))`],
};
const OLDER_UPDATE = { name: "older-update", act: press(`[aria-label="${wordAt("news.olderUpdate")}"]`) };

const FLOWS = {
  "oath-pick": [OPEN_OATH, { name: "reroll", act: press('[data-reroll-oath="0"]') }, CONFIRM_OATH],
  "oath-replace-rerolls": [
    OPEN_OATH,
    { name: "reroll", act: press('[data-reroll-oath="1"]') },
    CONFIRM_OATH,
    { name: "swear", act: press("[data-oath-swear]") },
    { name: "replace", act: press("[data-replace-oath]") },
    CONFIRM_OATH,
  ],
  race: [OPEN_SEASON, NEWS, OLDER_UPDATE, OLDER_UPDATE],
  "race-crowded": [{ name: "day-end-passed", until: DAY_END_PASSED }, OPEN_SEASON],
  "hud-crowded": PANELS,
  "bane-blood-moon": [{ ...QUEST_CARD, standing: "bane" }],
  quest: [{ ...QUEST_CARD, standing: "completed" }, collect("claim", "collected")],
  "bane-world": [{ ...QUEST_CARD, standing: "bane-held" }],
  "bane-again": [{ ...QUEST_CARD, standing: "bane-broken" }, collect("claimTwice", "bane-collected")],
  "bane-team": [{ ...QUEST_CARD, standing: "bane-held" }],
  shop: [
    ...OPEN_SHOP,
    { name: "packs", act: tab("packs") },
    { name: "featured", act: tab("featured") },
    { name: "checkout", act: press('[data-offer-buy="pack:Welcome"]') },
    { name: "starknet-wallet", act: press('[data-rail="starknet"]') },
    { name: "another-wallet", act: press('[data-rail="wallet"]') },
    { name: "connect-a-wallet", act: press(PAY) },
    { name: "back", act: pressNamed("[data-other-wallet-connect] button", wordAt("fragmentsPage.goBack")) },
    { name: "card", act: press('[data-rail="stripe"]') },
    { name: "card-form", act: press(PAY) },
  ],
  bag: [
    ...OPEN_SHOP,
    { name: "gifts", act: tab("gifts") },
    { name: "gift-checkout", act: press('[data-offer-buy^="gift:"]') },
  ],
};

const shoot = async (devTools, out, name) => {
  const shot = join(out, `${name}.png`);
  const { data } = await devTools.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(shot, Buffer.from(data, "base64"));
  return shot;
};

const DAY_END_MS = 30_000;
const layoutCheck = (b, check) => {
  const { status, reason } = judgeHudLayout(JSON.parse(b.evaluate(HUD_LAYOUT_EXPRESSION)));
  return { check, ok: status === "completed", reason };
};

const playFlow = async (b, devTools, out, record) => {
  for (const [index, step] of FLOWS[record.scenario].entries()) {
    let pressed = step.until ? await waitFor(b, step.until, DAY_END_MS) : b.evaluate(step.act);
    for (const fallback of pressed ? [] : (step.or ?? [])) {
      pressed = b.evaluate(fallback);
      await settle(b, PAGE_AT_REST, 10_000);
    }
    await settle(b, PAGE_AT_REST, 10_000);
    const name = `${record.scenario}-${record.size}-${String(index + 1).padStart(2, "0")}-${step.name}`;
    record.checks.push({
      check: `the ${step.name} step is pressed`,
      ok: pressed,
      still: await shoot(devTools, out, name),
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
    if (step.laidOut) record.checks.push(layoutCheck(b, `the HUD's layout holds after ${step.name}`));
    if (step.standing) {
      const standing = b.evaluate(STANDING);
      record.checks.push({ check: `the quest stands ${step.standing}`, ok: standing === step.standing, standing });
    }
  }
};

const keyboardUp = (height) => `(() => {
  document.querySelector(${JSON.stringify(AMOUNT_FIELD)})?.focus();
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
  const row = field?.closest(".size-row");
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
  const opened = b.evaluate(keyboardUp(size.height - KEYBOARD_PX)) === "open";
  await settle(b, PAGE_AT_REST, 10_000);
  const still = await shoot(devTools, out, `${name}-keyboard`);
  record.checks.push({ check: "the keyboard opens on the amount", ok: opened, still });
  record.checks.push(...keyboardChecks(b.evaluate(DEPLOY_SHEET), size.height - KEYBOARD_PX));
  b.evaluate(KEYBOARD_DOWN);
};

const holdSize = (devTools, size) =>
  Promise.all([
    devTools.send("Emulation.setDeviceMetricsOverride", {
      width: size.width,
      height: size.height,
      deviceScaleFactor: size.scale,
      mobile: size.phone,
    }),
    devTools.send("Emulation.setTouchEmulationEnabled", { enabled: size.phone, maxTouchPoints: 5 }),
  ]);

const enterScenario = async (b, baseUrl, scenario) => {
  b.run("open", `${baseUrl}/lab/game?scenario=${scenario}`, "--ignore-https-errors");
  const entered = await waitFor(b, WORLD_INTERACTIVE, ENTRY_MS);
  for (let press = 0; entered && press < SKIP_PRESSES && b.evaluate(pressSkipTutorial); press += 1)
    await settle(b, PAGE_AT_REST, 10_000);
  return entered;
};

const proveStill = async (b, devTools, baseUrl, out, scenario, size) => {
  await holdSize(devTools, size);
  const record = { scenario, size: size.name, ready: false, presses: [], checks: [] };
  record.ready = await enterScenario(b, baseUrl, scenario);
  if (!record.ready) return record;
  await waitFor(b, PASSING_NOTICES_GONE, NOTICE_MS);
  await settle(b, PAGE_AT_REST, 15_000);
  record.still = await shoot(devTools, out, `${scenario}-${size.name}`);
  record.checks.push(layoutCheck(b, "the HUD's layout holds"));
  record.checks.push(imagesCheck(b.evaluate(BROKEN_IMAGES)));
  if (size.phone) record.checks.push(...topBarChecks(b.evaluate(TOP_BAR)));
  record.checks.push(shopEntryCheck(b.evaluate(SHOP_ENTRY), size.phone));
  if (scenario === "hud-crowded") record.checks.push(signsCheck(b.evaluate(MEDALLIONS)));
  if (FLOWS[scenario]) await playFlow(b, devTools, out, record);
  if (size.phone && scenario === KEYBOARD_SCENARIO) await proveDeployOnKeyboard(b, devTools, out, record, size);
  return record;
};

const [baseUrl, outDir, only] = process.argv.slice(2);
if (!baseUrl || !outDir) {
  console.error("usage: prove:hud <base-url> <out-dir> [scenario,...]");
  process.exit(2);
}
const scenarios = only ? only.split(",") : SCENARIOS;

await runProof(
  { parent: resolve(outDir), name: "hud-stills", baseUrl, where: ({ scenario, size }) => ({ scenario, size }) },
  async (b, out, records) => {
    b.run("open", `${baseUrl}/lab`, "--ignore-https-errors");
    const devTools = await openPageDevTools({ run: (args) => b.run(...args) });
    try {
      for (const scenario of scenarios)
        for (const size of SCENARIOS.includes(scenario) ? SIZES : FLOW_SIZES)
          records.push(await proveStill(b, devTools, baseUrl, out, scenario, size));
    } finally {
      devTools.close();
    }
  },
);
