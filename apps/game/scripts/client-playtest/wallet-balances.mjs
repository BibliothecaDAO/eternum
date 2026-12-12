import { wordAt } from "../words-table.mjs";
import { blocked, completed, failed } from "./evidence.mjs";
import { MARKS_READ, markFirst, recordRequests, spreadOf } from "./request-timeline.mjs";
import { readUntil } from "./wait.mjs";

const OPENS = 10;
const WAIT_MS = 60_000;
const POLL_MS = 250;
const SOURCES_PATH = "/api/shop/external/sources";
const TEST_WALLET = { name: "MetaMask", rdns: "io.metamask", address: "0x000000000000000000000000000000000000dEaD" };
const DRAWER = "[data-shop-checkout-drawer]";
const PANEL = "[data-wallet-pay]";

const PANEL_READ = `document.querySelector('${PANEL}') && document.querySelector('${PANEL}').dataset.walletPay !== "reading"`;
const OWN_WALLET = "[data-pay-with]";
const OWN_TOKENS = "[data-pay-tokens] button";
const OTHER_WALLET_MARKS = {
  balance: PANEL_READ,
  allBalances: PANEL_READ,
  payable: `document.querySelector("[data-wallet-pay-key]:not(:disabled)") !== null`,
};
const OWN_WALLET_MARKS = {
  balance: `document.querySelector("${OWN_TOKENS} [data-choice-detail]") !== null`,
  allBalances: `document.querySelector("${OWN_TOKENS}") !== null && [...document.querySelectorAll("${OWN_TOKENS}")].every((token) => token.querySelector("[data-choice-detail]"))`,
  payable: `document.querySelector("${OWN_WALLET}")?.dataset.payWith === "payable"`,
};

export const walletBalancesStep = balancesStep("wallet-balances-first-try", openOtherWallet, ({ panel, status }) =>
  Boolean(panel === "pick" && status === 200),
);

export const ownWalletBalancesStep = balancesStep("own-wallet-balances-first-try", openOwnWallet, ({ held }) =>
  Boolean(held?.length && held.every(Boolean)),
);

function balancesStep(name, openOnce, isListed) {
  return {
    name,
    opensPage: true,
    watchMs: 0,
    play: (context) => openAgainAndAgain(context, openOnce),
    verify: ({ played }) => {
      if (played.failed) return failed(played.failed, played);
      if (played.opens.length !== OPENS) return failed(`the panel was opened ${played.opens.length} times`, played);
      const unread = played.opens.filter((open) => !isListed(open));
      return unread.length > 0
        ? failed(`${unread.length} of ${OPENS} opens listed no balance on the first try`, played)
        : played.opens.some(({ short }) => short)
          ? blocked("the wallet holds too little to pay in any token", played)
          : completed(played);
    },
  };
}

async function openAgainAndAgain({ browser, devTools, extraScreenshot }, openOnce) {
  const recorded = recordRequests(devTools);
  const shop = new URL("/shop", browser.read("JSON.stringify(location.origin)")).href;
  const opens = [];
  try {
    while (opens.length < OPENS) {
      recorded.clear();
      browser.run(["open", shop]);
      const open = await openOnce(browser);
      extraScreenshot(`open-${opens.length + 1}`);
      if (open.failed) return { opens, failed: open.failed };
      if (!(await until(recorded.areAnswered))) return { opens, failed: "a request on the way was never answered" };
      const measured = await until(() => marksOf(browser, open));
      if (!measured) return { opens, failed: "no token became payable" };
      const { pressedAt, marks } = measured;
      const requests = recorded.since(pressedAt);
      const asked = requests.filter(({ name }) => name === `POST ${SOURCES_PATH}`);
      opens.push({ ...open, marks, status: asked[0]?.status ?? null, requests });
    }
  } finally {
    recorded.stop();
  }
  return { msFromPress: spreadsOf(opens), opens };
}

const marksOf = (browser, { short }) => {
  const measured = browser.read(MARKS_READ);
  return (short || measured?.marks.payable !== undefined) && measured;
};

const spreadsOf = (opens) =>
  Object.fromEntries(
    ["balance", "allBalances", "payable"].map((mark) => [mark, spreadOf(opens.map(({ marks }) => marks[mark]))]),
  );

async function openTheCheckout(browser, rail) {
  if (!(await untilClicked(browser, '[data-offer-buy^="fragments:"]'))) return "the shop offers no Fragments";
  if (!(await untilClicked(browser, `${DRAWER} [data-rail="${rail}"]`))) return `the checkout offers no ${rail} rail`;
  return null;
}

async function openOtherWallet(browser) {
  const refused = await openTheCheckout(browser, "wallet");
  if (refused) return { failed: refused };
  browser.eval(announceTestWallet(TEST_WALLET));
  if (!(await untilClicked(browser, `${DRAWER} button[data-kind="primary"]`)))
    return { failed: "the checkout offers no Pay" };
  if (!(await untilPressed(browser, "button", TEST_WALLET.name, OTHER_WALLET_MARKS)))
    return { failed: "the wallet picker does not list the test wallet" };
  const shown = await until(() => browser.read(PANEL_SHOWN));
  return shown || { failed: "the panel never finished reading balances" };
}

async function openOwnWallet(browser) {
  const refused = await openTheCheckout(browser, "starknet");
  if (refused) return { failed: refused };
  if (!(await until(() => browser.read(`JSON.stringify(document.querySelector("[data-payers]") !== null)`))))
    return { failed: "the checkout names no wallet of the player's" };
  if (!(await untilPressed(browser, `${DRAWER} button[data-kind="primary"]`, "", OWN_WALLET_MARKS)))
    return { failed: "the checkout offers no Pay" };
  const shown = await until(() => browser.read(OWN_TOKENS_SHOWN));
  return shown || { failed: "the checkout never listed the wallet's tokens" };
}

const OWN_TOKENS_SHOWN = `JSON.stringify((() => {
  const tokens = [...document.querySelectorAll("${OWN_TOKENS}")];
  const held = tokens.map((token) => token.querySelector("[data-choice-detail]")?.textContent ?? null);
  const standing = document.querySelector("${OWN_WALLET}")?.dataset.payWith;
  const settled = held.length > 0 && held.every(Boolean) && (standing === "payable" || standing === "short");
  return settled ? { held, short: standing === "short" } : null;
})())`;

const PANEL_SHOWN = `JSON.stringify((() => {
  const panel = document.querySelector(${JSON.stringify(PANEL)});
  const kind = panel?.dataset.walletPay;
  if (!kind || kind === "reading") return null;
  return {
    panel: kind,
    unread: panel.textContent.includes(${JSON.stringify(wordAt("fragmentsPage.walletPay.readFailed"))}),
    sources: [...panel.querySelectorAll("[data-wallet-pay-option]")].map((option) => option.dataset.walletPayOption),
  };
})())`;

const announceTestWallet = ({ name, rdns, address }) => `(() => {
  const answers = { wallet_requestPermissions: [{ parentCapability: "eth_accounts" }], eth_requestAccounts: [${JSON.stringify(address)}], eth_accounts: [${JSON.stringify(address)}], eth_chainId: "0x1" };
  const provider = {
    isMetaMask: true,
    on() {},
    removeListener() {},
    request: async ({ method }) => {
      if (method in answers) return answers[method];
      throw Object.assign(new Error(method + " refused by the test wallet"), { code: 4200 });
    },
  };
  window.ethereum = provider;
  const info = { uuid: crypto.randomUUID(), name: ${JSON.stringify(name)}, rdns: ${JSON.stringify(rdns)}, icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>" };
  const announce = () => dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info, provider }) }));
  addEventListener("eip6963:requestProvider", announce);
  announce();
  return true;
})()`;

const enabledNamed = (selector, text) =>
  `[...document.querySelectorAll(${JSON.stringify(selector)})].find(
    (element) => !element.disabled && element.textContent.includes(${JSON.stringify(text)}),
  )`;

const untilClicked = (browser, selector) =>
  until(() =>
    browser.read(`JSON.stringify((() => {
      const found = ${enabledNamed(selector, "")};
      found?.click();
      return Boolean(found);
    })())`),
  );

const untilPressed = (browser, selector, text, marks) =>
  until(() => browser.read(`JSON.stringify(${markFirst(enabledNamed(selector, text), marks)})`));

const until = (read) => readUntil(read, Boolean, WAIT_MS, { everyMs: POLL_MS });
