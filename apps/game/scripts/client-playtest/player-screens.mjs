import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { aspects, orders, sharedWords } from "@bibliothecadao/types";

import { shopButton } from "../shop-button.mjs";
import { wordAt, wordTemplateAt } from "../words-table.mjs";
import { blocked, completed, failed } from "./evidence.mjs";
import { PLAY_LINK } from "./player-entry.mjs";
import { readUntil, watchFor } from "./wait.mjs";
import { chooseHolding, openTheHoldings, SEND_TO, windowLines } from "./wallet-holdings.mjs";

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
    if (played.chip === null) return failed("the top bar shows no LORDS", played);
    if (played.lordsHeld !== "0" && played.chip === "0") return failed("the top bar shows 0 LORDS held", played);
    if (played.fee === null) return failed("the review shows no network fee line", played);
    return completed(played);
  },
};

async function readTheWalletScreens({ browser, devTools, extraScreenshot }) {
  const reads = watchBalanceReads(devTools);
  browser.run(["open", pageAt(browser, WALLET_PAGE)]);
  const chip = await until(() => browser.read(LORDS_CHIP));
  const { holdings, failed: unread } = await openTheHoldings(browser, until);
  if (unread) return { chip, failed: unread };
  const wallet = walletOf(reads);
  if (!wallet) return { holdings, failed: "the wallet page read balances of more than one account" };
  const lordsHeld = holdings.find(({ token }) => token === "lords")?.shown ?? null;
  extraScreenshot("holdings");
  if (!holdings.some(({ token }) => chooseHolding(browser, token)))
    return { holdings, chip, failed: "the wallet holds nothing to send" };
  await until(() => browser.read(`JSON.stringify(Boolean(document.querySelector(${JSON.stringify(SEND_TO)})))`));
  browser.run(["fill", SEND_TO, wallet]);
  const ownAddressError = await until(() => fieldError(browser));
  extraScreenshot("own-address");
  browser.run(["fill", SEND_TO, OTHER_WALLET]);
  pressButton(browser, wordAt("wallet.sendMax"));
  if (!pressButton(browser, wordAt("wallet.review")))
    return { holdings, chip, ownAddressError, failed: "Review stayed disabled" };
  const fee = await until(() => windowLines(browser).find((line) => FEE_LINES.some((said) => line.startsWith(said))));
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

const FEE_LINES = [wordAt("wallet.feeSponsored"), wordTemplateAt("wallet.networkFee", ["", ""]).split("  ")[0]];

const LORDS_CHIP = `JSON.stringify(
  document.querySelector('a[href="${WALLET_PAGE}"][aria-label$=" ${sharedWords.lords}"]')?.textContent.trim() ?? null,
)`;

const fieldError = (browser) =>
  browser.read(
    `JSON.stringify(document.querySelector(${JSON.stringify(`${SEND_TO}[aria-invalid="true"]`)})?.getAttribute("aria-description") ?? null)`,
  );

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
  const cards = [...document.querySelectorAll("[data-skins] [data-skin]")];
  return {
    loading: [...document.querySelectorAll('[role="status"]')].some(
      (status) => status.getAttribute("aria-label") === ${JSON.stringify(wordAt("homeStep.loading"))},
    ),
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
    if (!played.order) return failed("the hover does not name the Order", played);
    if (played.line.includes(played.order)) return failed("the realm card writes its Order", played);
    return completed(played);
  },
};

async function readTheRealmCard({ browser, extraScreenshot }) {
  const card = await until(() => browser.read(REALM_CARD_LINE));
  extraScreenshot("card");
  if (!card) return { failed: "no realm card on the HUD" };
  const aspect = aspects.find(({ name }) => card.line.includes(name))?.name ?? null;
  if (aspect === null) return { ...card, aspect };
  browser.run(["hover", REALM_IDENTITY]);
  const tip = await until(() => browser.read(TIP_SHOWN));
  extraScreenshot("hover");
  return {
    ...card,
    aspect,
    tip,
    order: orders.find(({ fullOrderName }) => fullOrderName === tip)?.fullOrderName ?? null,
  };
}

const REALM_IDENTITY = `section[aria-label="${wordAt("realm")}"] button`;

const TIP_SHOWN = `JSON.stringify(document.querySelector('[role="tooltip"]')?.textContent.trim() ?? null)`;

const REALM_CARD_LINE = `JSON.stringify((() => {
  const identity = document.querySelector(${JSON.stringify(REALM_IDENTITY)});
  return identity && { line: identity.textContent.trim() };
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
  const entered =
    (await until(() => clickSelector(browser, PLAY_LINK))) &&
    (await until(() => clickSelector(browser, 'a[href^="/g/"]')));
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

const ASPECT_MARKS = `section[aria-label=${JSON.stringify(wordAt("aspectStep.title"))}] button`;

const ASPECT_STEP = `JSON.stringify((() => {
  const marks = [...document.querySelectorAll(${JSON.stringify(ASPECT_MARKS)})];
  if (marks.length !== 4) return null;
  const nameOf = (mark) => mark.getAttribute("aria-label").split(",")[0];
  return {
    t: performance.now(),
    shown: marks.map(nameOf),
    open: marks.every((mark) => !mark.disabled),
    pressed: marks.filter((mark) => mark.getAttribute("aria-pressed") === "true").map(nameOf),
  };
})())`;

export const islandGamesStep = {
  name: "islands-enter-each-game",
  opensPage: true,
  watchMs: 0,
  play: enterEachGame,
  verify: ({ played }) => {
    if (played.failed) return failed(played.failed, played);
    const wrong = played.entered.find(({ offered, opened, read }) => opened !== offered || !read.includes(offered));
    return wrong ? failed(`${wrong.said} opened ${wrong.opened}, reading ${wrong.read}`, played) : completed(played);
  },
};

async function enterEachGame({ browser, extraScreenshot }) {
  const offers = (await until(() => clickSelector(browser, PLAY_LINK))) && (await until(() => gamesOffered(browser)));
  if (!offers) return { failed: "the islands offer no game to enter" };
  extraScreenshot("islands");
  const entered = [];
  for (const { offered, said } of offers) {
    if (!(await until(() => gamesOffered(browser)))) return { entered, failed: "Back did not lead to the islands" };
    const pressedAt = browser.read("performance.now()");
    browser.run(["click", `a[href="${offered}"]`]);
    const arrived = await until(() => {
      const now = browser.read(gameOpenSince(pressedAt));
      return now.read.length > 0 && now.stands && now;
    });
    extraScreenshot(`game-${offered.split("/").at(-1)}`);
    if (!arrived) return { entered, failed: `${said} opened no game` };
    entered.push({ offered, said, opened: arrived.opened, read: arrived.read });
    browser.run(["back"]);
  }
  return { entered };
}

const gamesOffered = (browser) =>
  browser.read(`JSON.stringify((() => {
    const links = [...document.querySelectorAll('a[href^="/g/"]')];
    if (location.pathname !== "/islands" || links.length === 0) return null;
    return links.map((link) => ({
      offered: link.getAttribute("href"),
      said: link.getAttribute("aria-label") ?? link.textContent.trim(),
    }));
  })())`);

const GAME_STANDS = `html[data-screen-holder="match"], ${ASPECT_MARKS}`;

const gameOpenSince = (pressedAt) => `JSON.stringify((() => {
  const [, , chainId] = location.pathname.split("/");
  const reads = performance.getEntriesByType("resource").filter(({ startTime }) => startTime >= ${pressedAt});
  const games = reads.map(({ name }) => /\\/games\\/(\\d+)\\//.exec(name)?.[1]).filter(Boolean);
  return {
    opened: location.pathname,
    read: [...new Set(games)].map((gameId) => "/g/" + chainId + "/" + gameId),
    stands: Boolean(document.querySelector(${JSON.stringify(GAME_STANDS)})),
  };
})())`;

const sourceOf = (path) => readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), path), "utf8");
const gameOpens = () =>
  JSON.parse(`[${sourceOf("../../../../packages/identity/src/client.ts").match(/GAME_OPENS = \[([^\]]*)\]/)[1]}]`);
const inviteAsk = () => sourceOf("../../src/shell/referrals/invite-ask.ts");
export const openedAtKey = () => inviteAsk().match(/OPENED_AT_KEY = "([^"]+)"/)[1];
export const openGapMinutes = () => Number(inviteAsk().match(/OPEN_GAP_MS = (\d+) \* 60_000/)[1]);
const INVITE_PROMPT = '[role="dialog"][data-message="invite-popup"]';
const ALERTS_PROMPT = '[role="dialog"][data-message="alerts-popup"]';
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
    if (played.bought !== BOUGHT_WORDS) return failed("the shop never said the item was bought", played);
    if (played.after.held !== played.before.held + 1) return failed("the held count did not rise by one", played);
    if (played.after.text.includes("×")) return failed("the held count is written with ×", played);
    return completed(played);
  },
};

async function buyASupply({ browser, extraScreenshot }) {
  const opened = await openTheShop(browser);
  if (!opened) return { failed: "no Shop control on the map" };
  if (!pressMatching(browser, '[data-shop-page] [role="tab"]', `^${wordAt("shop.tabs.items")}$`))
    return { failed: "the shop has no Items tab" };
  const before = await until(() => browser.read(supplyCard(BOUGHT_ITEM)));
  if (!before) return { failed: `the shop shows no ${BOUGHT_ITEM} card` };
  extraScreenshot("supplies-before");
  if (!clickSelector(browser, shopButton(wordAt(`shop.items.${BOUGHT_ITEM}.name`))))
    return { before, blocked: `the ${BOUGHT_ITEM} card offers no buy` };
  const pay = `^${wordTemplateAt("shop.payFragments", ["[0-9,]+ \\S+"])}$`;
  const paid = await until(() => pressMatching(browser, "[data-kit-sheet] button", pay));
  if (!paid) return { before, blocked: "the confirm offers no Fragments payment" };
  const bought = await until(() => (browser.read(TOP_WINDOW) === BOUGHT_WORDS ? BOUGHT_WORDS : null));
  const after = await until(() => {
    const card = browser.read(supplyCard(BOUGHT_ITEM));
    return card && card.held !== before.held ? card : null;
  });
  extraScreenshot("bought");
  return { before, bought, after: after ?? browser.read(supplyCard(BOUGHT_ITEM)) };
}

async function openTheShop(browser) {
  const shop = await until(() => pressMatching(browser, "button", `^(Fragments [0-9,]+|${wordAt("shop.title")})$`));
  return shop && until(() => browser.read(`JSON.stringify(Boolean(document.querySelector("[data-shop-page]")))`));
}

const HELD_COUNT = wordTemplateAt("shop.heldCount", ["([0-9,]+)"]);

const TOP_WINDOW = `JSON.stringify([...document.querySelectorAll("[data-kit-sheet]")].at(-1)?.getAttribute("aria-label") ?? null)`;

const BOUGHT_WORDS = wordTemplateAt("shop.itemBought", [wordAt(`shop.items.${BOUGHT_ITEM}.name`)]);

const supplyCard = (kind) => `JSON.stringify((() => {
  const card = document.querySelector('[data-shop-supply="${kind}"]');
  if (!card) return null;
  card.scrollIntoView({ block: "center" });
  const text = card.textContent.trim();
  const held = text.match(new RegExp(${JSON.stringify(HELD_COUNT)}));
  return { text, held: held ? Number(held[1].replaceAll(",", "")) : 0, heldText: held?.[0] ?? null };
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
