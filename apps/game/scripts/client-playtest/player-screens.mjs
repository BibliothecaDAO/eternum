import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { wordAt, wordTemplateAt } from "../words-table.mjs";
import { blocked, completed, failed } from "./evidence.mjs";
import { readUntil, watchFor } from "./wait.mjs";
import { readHoldings } from "./wallet-holdings.mjs";

const WALLET_PAGE = "/profile#wallet";
const COSMETICS_PAGE = "/cosmetics";
const OTHER_WALLET = "0x1";
const WAIT_MS = 90_000;
const POLL_MS = 500;
const COSMETICS_WATCH_MS = 12_000;
const COSMETICS_SAMPLE_MS = 100;
const BOUGHT_ITEM = "OathReroll";

export const walletScreensStep = {
  name: "wallet-own-address-chip-and-fee",
  opensPage: true,
  watchMs: 0,
  play: readTheWalletScreens,
  verify: ({ played }) => {
    if (played.failed) return failed(played.failed, played);
    if (played.ownAddressError !== wordAt("wallet.ownAddress"))
      return failed("the wallet's own address was not refused as its own", played);
    if (played.lordsHeld !== "0" && played.chip === "0") return failed("the top bar shows 0 LORDS held", played);
    if (played.fee === null) return failed("the review shows no network fee line", played);
    return completed(played);
  },
};

async function readTheWalletScreens({ browser, devTools, extraScreenshot }) {
  const reads = watchBalanceReads(devTools);
  browser.run(["open", pageAt(browser, WALLET_PAGE)]);
  const holdings = await until(() => readHoldings(browser));
  if (!holdings) return { failed: "the wallet showed no holdings" };
  const wallet = walletOf(reads);
  if (!wallet) return { holdings, failed: "the wallet page read balances of more than one account" };
  const lordsHeld = holdings.find(({ token }) => token === "lords")?.shown ?? null;
  const chip = await until(() => browser.read(textAt("[data-lords-balance]")));
  extraScreenshot("holdings");
  if (!pressButton(browser, wordAt("wallet.send"))) return { holdings, chip, failed: "the wallet offered no Send" };
  await until(() => browser.read(`JSON.stringify(Boolean(document.querySelector('input[placeholder="0x…"]')))`));
  browser.run(["fill", 'input[placeholder="0x…"]', wallet]);
  const ownAddressError = await until(() => fieldError(browser));
  extraScreenshot("own-address");
  browser.run(["fill", 'input[placeholder="0x…"]', OTHER_WALLET]);
  pressButton(browser, wordAt("wallet.sendMax"));
  if (!pressButton(browser, wordAt("wallet.review")))
    return { holdings, chip, ownAddressError, failed: "Review stayed disabled" };
  const fee = await until(() => browser.read(textAt("[data-network-fee]")));
  extraScreenshot("review");
  pressButton(browser, wordAt("cancel"));
  return { wallet, holdings, lordsHeld: lordsHeld?.replace(/^LORDS/, "") ?? null, chip, ownAddressError, fee };
}

function watchBalanceReads(devTools) {
  const accounts = new Set();
  devTools.onEvent(({ method, params }) => {
    if (method !== "Network.requestWillBeSent" || params.request.method !== "POST") return;
    const body = parsed(params.request.postData);
    if (body?.method === "starknet_call" && body.params?.request?.calldata?.length === 1)
      accounts.add(BigInt(body.params.request.calldata[0]).toString(16));
  });
  return accounts;
}

const walletOf = (accounts) => (accounts.size === 1 ? `0x${[...accounts][0]}` : null);

const fieldError = (browser) =>
  browser.read(`JSON.stringify((() => {
    const field = document.querySelector('input[placeholder="0x…"][aria-invalid="true"]')?.closest("label[data-invalid]");
    return field?.querySelector(":scope > span:last-child")?.textContent.trim() ?? null;
  })())`);

export const cosmeticsLoadStep = {
  name: "cosmetics-fresh-load",
  opensPage: true,
  watchMs: 0,
  play: watchTheWardrobeLoad,
  verify: ({ played }) => {
    if (played.failed) return failed(played.failed, played);
    if (played.flipped.length > 0) return failed("a skin's standing changed after the wardrobe was drawn", played);
    return completed(played);
  },
};

async function watchTheWardrobeLoad({ browser, extraScreenshot }) {
  browser.run(["open", pageAt(browser, COSMETICS_PAGE)]);
  const samples = [];
  const started = Date.now();
  let shotLoading = false;
  while (Date.now() - started < COSMETICS_WATCH_MS) {
    const sample = browser.read(WARDROBE_STATE);
    samples.push({ at: Date.now() - started, ...sample });
    if (sample.loading && !shotLoading) {
      extraScreenshot("loading");
      shotLoading = true;
    }
    await watchFor(COSMETICS_SAMPLE_MS);
  }
  extraScreenshot("settled");
  const last = samples.at(-1);
  if (!last?.standings) return { samples, failed: "the wardrobe never drew its skins" };
  const flipped = samples.filter(
    ({ standings }) => standings && JSON.stringify(standings) !== JSON.stringify(last.standings),
  );
  return { final: last.standings, firstDrawnAt: samples.find(({ standings }) => standings)?.at, flipped, samples };
}

const WARDROBE_STATE = `JSON.stringify((() => {
  const cards = [...document.querySelectorAll("[data-cosmetics] [data-skin]")];
  return {
    loading: Boolean(document.querySelector('[aria-busy="true"][data-state="unknown"]')),
    standings: cards.length > 0 ? Object.fromEntries(cards.map((card) => [card.dataset.skin, card.dataset.standing])) : null,
  };
})())`;

export const realmCardStep = {
  name: "realm-card-aspect",
  watchMs: 0,
  play: readTheRealmCard,
  verify: ({ played }) => {
    if (played.failed) return failed(played.failed, played);
    if (played.aspect === null) return failed("the realm card names no Aspect", played);
    if (played.tip && played.line.includes(played.tip)) return failed("the realm card writes its Order", played);
    if (played.hovered?.line !== played.tip || !played.hovered?.crest)
      return failed("the hover does not show the Order's crest and name", played);
    return completed(played);
  },
};

async function readTheRealmCard({ browser, extraScreenshot }) {
  const card = await until(() => browser.read(REALM_CARD_LINE));
  extraScreenshot("card");
  if (!card) return { failed: "no realm card on the HUD" };
  if (card.aspect === null) return card;
  browser.run(["hover", REALM_IDENTITY]);
  browser.run(["hover", `${REALM_IDENTITY} [data-realm-aspect]`]);
  const hovered = await until(() => browser.read(TIP_SHOWN));
  extraScreenshot("hover");
  return { ...card, hovered };
}

const REALM_IDENTITY = `section[aria-label="${wordAt("realm")}"] button`;

const TIP_SHOWN = `JSON.stringify((() => {
  const line = document.querySelector('[role="tooltip"]');
  return line ? { line: line.textContent.trim(), crest: line.querySelector("img")?.getAttribute("src") ?? null } : null;
})())`;

const REALM_CARD_LINE = `JSON.stringify((() => {
  const identity = document.querySelector(${JSON.stringify(REALM_IDENTITY)});
  if (!identity) return null;
  const aspect = identity.querySelector("[data-realm-aspect]");
  return {
    line: identity.textContent.trim(),
    aspect: aspect?.dataset.realmAspect ?? null,
    tip: aspect?.dataset.tip ?? null,
  };
})())`;

export const aspectPreselectedStep = {
  name: "aspect-preselected",
  opensPage: true,
  watchMs: 0,
  play: openTheAspectStep,
  verify: ({ played }) => {
    if (played.failed) return failed(played.failed, played);
    if (!played.open) return failed("the account's Aspect is fixed by a realm it holds in this game", played);
    if (played.pressed.length !== 1) return failed("the Aspect step preselects no single Aspect", played);
    return completed(played);
  },
};

async function openTheAspectStep({ browser, extraScreenshot }) {
  const entered = await until(() => clickSelector(browser, 'main button[data-kind="primary"]'));
  if (!entered) return { failed: "the home page offers no way into the game" };
  const drawn = await until(
    () => browser.read(ASPECT_STEP) ?? (browser.read(HOLDS_A_REALM) ? { holdsRealm: true } : null),
  );
  if (!drawn) return { failed: "the game's entry asked for no Aspect" };
  if (drawn.holdsRealm) return { failed: "the account already holds a realm in this game" };
  const settled = (await until(() => preselectedOf(browser.read(ASPECT_STEP)))) ?? browser.read(ASPECT_STEP);
  extraScreenshot("aspect-step");
  return { ...settled, preselectedAfterMs: settled.pressed.length > 0 ? settled.t - drawn.t : null };
}

const HOLDS_A_REALM = `JSON.stringify(Boolean(document.querySelector(${JSON.stringify(REALM_IDENTITY)})))`;

const preselectedOf = (step) => (step?.pressed.length > 0 ? step : null);

const ASPECT_STEP = `JSON.stringify((() => {
  const cards = [...document.querySelectorAll('[aria-label] button[data-aspect]')];
  if (cards.length !== 4) return null;
  return {
    t: performance.now(),
    shown: cards.map((card) => card.dataset.aspect),
    open: cards.every((card) => !card.disabled),
    pressed: cards.filter((card) => card.getAttribute("aria-pressed") === "true").map((card) => card.dataset.aspect),
    orders: document.querySelectorAll("button[data-order]").length,
  };
})())`;

const sourceOf = (path) => readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), path), "utf8");
const gameOpens = () =>
  JSON.parse(`[${sourceOf("../../../../packages/identity/src/client.ts").match(/GAME_OPENS = \[([^\]]*)\]/)[1]}]`);
const inviteAsk = () => sourceOf("../../src/shell/referrals/invite-ask.ts");
export const openedAtKey = () => inviteAsk().match(/OPENED_AT_KEY = "([^"]+)"/)[1];
export const openGapMinutes = () => Number(inviteAsk().match(/OPEN_GAP_MS = (\d+) \* 60_000/)[1]);
const INVITE_PROMPT = '[role="dialog"][data-standing-popup="invite-popup"]';
const ALERTS_PROMPT = '[role="dialog"][data-standing-popup="alerts-popup"]';
const POPUP_WAIT_MS = 20_000;

export const invitePopupStep = {
  name: "invite-popup",
  opensPage: true,
  watchMs: 0,
  play: openTheGameOnce,
  verify: ({ played }) => {
    if (played.failed) return failed(played.failed, played);
    if (played.blocked) return blocked(played.blocked, played);
    if (played.opens.length === 0) return failed("this open of the game was not counted", played);
    const last = played.opens.length === gameOpens().length;
    if (!last && played.shown) return failed("the invite popup opened before the last counted open", played);
    if (last && !played.shown) return failed("the last counted open showed no invite popup", played);
    if (played.shown && played.after !== "/referrals") return failed("Invite friends did not open Referrals", played);
    return completed(played);
  },
};

async function openTheGameOnce({ browser, extraScreenshot }) {
  if (browser.read(`Boolean(document.querySelector(${JSON.stringify(ALERTS_PROMPT)}))`)) browser.press("Escape");
  const arrived = readAccountOpening(browser);
  if (arrived && arrived.countedAt < arrived.pageAt && arrived.pageAt - arrived.countedAt < openGapMinutes() * 60_000)
    return {
      opens: arrived.opens,
      blocked: `this visit came under ${openGapMinutes()} minutes after the last counted open`,
    };
  const counted = await until(() => {
    const now = readAccountOpening(browser);
    return now && now.countedAt >= now.pageAt && now.unsent === 0 && now;
  });
  if (!counted) return { failed: "this open was never counted and sent" };
  const shown = await until(
    () => browser.read(`Boolean(document.querySelector(${JSON.stringify(INVITE_PROMPT)}))`),
    counted.opens.length === gameOpens().length ? POPUP_WAIT_MS : POLL_MS * 4,
  );
  extraScreenshot(shown ? "popup" : "map");
  const opening = { opens: readAccountOpening(browser).opens };
  if (!shown) return { ...opening, shown: false };
  if (!pressButton(browser, wordAt("referrals.invite"))) return { ...opening, shown, failed: "no Invite friends" };
  const after = await until(() =>
    browser.read('JSON.stringify(location.pathname === "/referrals" && location.pathname)'),
  );
  extraScreenshot("referrals");
  return { ...opening, shown, after };
}

const readAccountOpening = (browser) =>
  browser.read(`JSON.stringify((() => {
      const opens = ${JSON.stringify(gameOpens())};
      const kept = Object.keys(localStorage)
        .filter((key) => key.startsWith("eternum:opening:") && !key.startsWith("eternum:opening:guest:"))
        .map((key) => JSON.parse(localStorage.getItem(key)));
      const reached = new Set(kept.flatMap((sets) => sets.reached ?? []));
      return {
        opens: opens.filter((open) => reached.has(open)),
        countedAt: Math.max(0, ...Object.keys(localStorage)
          .filter((key) => key.startsWith(${JSON.stringify(openedAtKey())}))
          .map((key) => Number(localStorage.getItem(key)))),
        pageAt: performance.timeOrigin,
        unsent: kept.reduce((count, sets) => count + (sets.unsent?.reached?.length ?? 0), 0),
      };
    })())`);

export const supplyBuyStep = {
  name: "supply-bought-and-held",
  watchMs: 0,
  play: buyASupply,
  verify: ({ played }) => {
    if (played.blocked) return blocked(played.blocked, played);
    if (played.failed) return failed(played.failed, played);
    if (played.bought !== wordTemplateAt("shop.itemBought", [wordAt(`shop.items.${BOUGHT_ITEM}.name`)]))
      return failed("the shop never said the item was bought", played);
    if (played.after.held !== played.before.held + 1) return failed("the held count did not rise by one", played);
    if (played.after.text.includes("×")) return failed("the held count is written with ×", played);
    return completed(played);
  },
};

async function buyASupply({ browser, extraScreenshot }) {
  const opened = await openTheShop(browser);
  if (!opened) return { failed: "no Shop control on the map" };
  if (!clickSelector(browser, '[data-shop-tabs] [data-tab="packs"]')) return { failed: "the shop has no Packs tab" };
  const before = await until(() => browser.read(supplyCard(BOUGHT_ITEM)));
  if (!before) return { failed: `the shop shows no ${BOUGHT_ITEM} card` };
  extraScreenshot("supplies-before");
  if (!clickSelector(browser, `[data-offer-buy="item:${BOUGHT_ITEM}"]`))
    return { before, blocked: `the ${BOUGHT_ITEM} card offers no buy` };
  const pay = `^${wordTemplateAt("shop.payFragments", ["[0-9,]+ \\S+"])}$`;
  const paid = await until(() => pressMatching(browser, "[data-shop-confirm] button", pay));
  if (!paid) return { before, blocked: "the confirm offers no Fragments payment" };
  const bought = await until(() => browser.read(textAt("[data-shop-bought]")));
  const after = await until(() => {
    const card = browser.read(supplyCard(BOUGHT_ITEM));
    return card && card.held !== before.held ? card : null;
  });
  extraScreenshot("bought");
  return { before, bought, after: after ?? browser.read(supplyCard(BOUGHT_ITEM)) };
}

const GLORY_ITEM = "StaminaRefill";

export const gloryPayStep = {
  name: "supply-paid-with-glory",
  watchMs: 0,
  play: buyASupplyWithGlory,
  verify: ({ played }) => {
    if (played.blocked) return blocked(played.blocked, played);
    if (played.failed) return failed(played.failed, played);
    if (played.bought !== wordTemplateAt("shop.itemBought", [wordAt(`shop.items.${GLORY_ITEM}.name`)]))
      return failed("the shop never said the item was bought", played);
    if (played.after.held !== played.before.held + 1) return failed("the held count did not rise by one", played);
    if (played.sent.join(",") !== "SpendGlory,BuyItem")
      return failed("the Glory was not turned into Fragments before the buy", played);
    return completed(played);
  },
};

async function buyASupplyWithGlory({ browser, extraScreenshot }) {
  const opened = await openTheShop(browser);
  if (!opened) return { failed: "no Shop control on the map" };
  if (!clickSelector(browser, '[data-shop-tabs] [data-tab="packs"]')) return { failed: "the shop has no Packs tab" };
  const before = await until(() => browser.read(supplyCard(GLORY_ITEM)));
  if (!before) return { failed: `the shop shows no ${GLORY_ITEM} card` };
  if (!clickSelector(browser, `[data-offer-buy="item:${GLORY_ITEM}"]`))
    return { before, blocked: `the ${GLORY_ITEM} card offers no buy` };
  extraScreenshot("confirm-with-glory");
  const pay = `^${wordTemplateAt("shop.payWithGlory", ["[0-9,]+ \\S+", "[0-9,]+", "\\S+"])}$`;
  const paid = await until(() => pressMatching(browser, "[data-shop-confirm] button", pay));
  if (!paid) return { before, failed: "the confirm offers no payment with Glory" };
  const bought = await until(() => browser.read(textAt("[data-shop-bought]")));
  const after = await until(() => {
    const card = browser.read(supplyCard(GLORY_ITEM));
    return card && card.held !== before.held ? card : null;
  });
  extraScreenshot("bought-with-glory");
  const sent = browser.read(
    "JSON.stringify((window.__labChain?.sent ?? []).filter(({ answered }) => answered.length > 0).map(({ command }) => command.kind))",
  );
  return { before, bought, after: after ?? browser.read(supplyCard(GLORY_ITEM)), sent };
}

async function openTheShop(browser) {
  const shop = await until(() => pressMatching(browser, "button", `^(Fragments [0-9,]+|${wordAt("shop.title")})$`));
  return shop && until(() => browser.read(`JSON.stringify(Boolean(document.querySelector("[data-shop-items]")))`));
}

const supplyCard = (kind) => `JSON.stringify((() => {
  const card = document.querySelector('[data-shop-item="${kind}"]');
  if (!card) return null;
  card.scrollIntoView({ block: "center" });
  const held = card.querySelector("[data-held-count]");
  return { text: card.textContent.trim(), held: held ? Number(held.dataset.heldCount) : 0, heldText: held?.textContent ?? null };
})())`;

const pageAt = (browser, path) => new URL(path, browser.read("JSON.stringify(location.origin)")).href;

const textAt = (selector) =>
  `JSON.stringify(document.querySelector(${JSON.stringify(selector)})?.textContent.trim() || null)`;

const pressButton = (browser, label) =>
  browser.read(`JSON.stringify((() => {
    const found = [...document.querySelectorAll("button")].filter((button) => button.textContent.trim() === ${JSON.stringify(label)});
    if (found.length < 1 || found[0].disabled) return false;
    found[0].click();
    return true;
  })())`);

const pressMatching = (browser, selector, pattern) =>
  browser.read(`JSON.stringify((() => {
    const found = [...document.querySelectorAll(${JSON.stringify(selector)})].find(
      (element) => !element.disabled && new RegExp(${JSON.stringify(pattern)}).test(element.getAttribute("aria-label") ?? element.textContent.trim()),
    );
    found?.click();
    return Boolean(found);
  })())`);

const clickSelector = (browser, selector) =>
  browser.read(`JSON.stringify((() => {
    const found = document.querySelector(${JSON.stringify(selector)});
    if (!found || found.disabled) return false;
    found.click();
    return true;
  })())`);

async function until(read, timeoutMs = WAIT_MS) {
  return (await readUntil(read, Boolean, timeoutMs, { everyMs: POLL_MS })) || null;
}

function parsed(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
