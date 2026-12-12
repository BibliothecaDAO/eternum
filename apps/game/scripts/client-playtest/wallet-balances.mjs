import { wordAt } from "../words-table.mjs";
import { blocked, completed, failed, spread } from "./evidence.mjs";
import { MARKS_READ, markFirst, recordRequests } from "./request-timeline.mjs";
import { DRAWER, enabledNamed, openTheCheckout, PICKER, until, untilClicked } from "./wallet-sheet.mjs";

const OPENS = 10;
const SOURCES_PATH = "/api/shop/external/sources";
const TEST_WALLET = { name: "MetaMask", rdns: "io.metamask", address: "0x000000000000000000000000000000000000dEaD" };
const PANEL = "[data-wallet-pay]";
const PAY = `${DRAWER} button[data-kind="primary"]`;

const PANEL_READ = `document.querySelector('${PANEL}') && document.querySelector('${PANEL}').dataset.walletPay !== "reading"`;
const PICKER_LISTS_IT = `Boolean(${enabledNamed(`${PICKER} button`, TEST_WALLET.name)})`;
const TEST_WALLET_LISTED = `JSON.stringify(${PICKER_LISTS_IT})`;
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

export const walletBalancesStep = balancesStep(
  "wallet-balances-first-try",
  openApprovedWallet,
  ({ panel, status, picker }) => Boolean(panel === "pick" && status === 200 && !picker),
  { before: approveTheTestWallet, after: switchWallet },
);

export const ownWalletBalancesStep = balancesStep("own-wallet-balances-first-try", openOwnWallet, ({ held }) =>
  Boolean(held?.length && held.every(Boolean)),
);

function balancesStep(name, openOnce, isListed, around = {}) {
  return {
    name,
    opensPage: true,
    watchMs: 0,
    play: (context) => openAgainAndAgain(context, openOnce, around),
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

async function openAgainAndAgain({ browser, devTools, extraScreenshot }, openOnce, { before, after }) {
  const recorded = await recordRequests(devTools);
  const shop = new URL("/shop", browser.read("JSON.stringify(location.origin)")).href;
  const opens = [];
  try {
    const ready = await before?.(browser, shop);
    if (ready?.failed) return { opens, failed: ready.failed };
    while (opens.length < OPENS) {
      const open = await openOnce(browser, shop);
      extraScreenshot(`open-${opens.length + 1}`);
      if (open.failed) return { opens, failed: open.failed };
      if (!(await until(recorded.areAnswered))) return { opens, failed: neverAnswered(recorded.since(0)) };
      const measured = await until(() => marksOf(browser, open));
      if (!measured) return { opens, failed: "no token became payable" };
      const { pressedAt, marks } = measured;
      const requests = recorded.since(pressedAt);
      const asked = requests.filter(({ name }) => name === `POST ${SOURCES_PATH}`);
      opens.push({ ...open, marks, status: asked[0]?.status ?? null, requests });
    }
    const left = await after?.(browser);
    if (left) extraScreenshot("after-opens");
    if (left?.failed) return { opens, failed: left.failed };
  } finally {
    recorded.stop();
  }
  return { msFromPress: spreadsOf(opens), opens };
}

const neverAnswered = (requests) =>
  `never answered: ${requests
    .filter(({ ms }) => ms === null)
    .map(({ name }) => name)
    .join(", ")}`;

const marksOf = (browser, { short }) => {
  const measured = browser.read(MARKS_READ);
  return (short || measured?.marks.payable !== undefined) && measured;
};

const spreadsOf = (opens) =>
  Object.fromEntries(
    ["balance", "allBalances", "payable"].map((mark) => [mark, spread(opens.map(({ marks }) => marks[mark]))]),
  );

async function approveTheTestWallet(browser, shop) {
  const checkout = await openTheOtherWalletCheckout(browser, shop);
  if (checkout.failed) return checkout;
  await until(() => browser.read(TEST_WALLET_LISTED) || browser.read(PANEL_SHOWN));
  if (browser.read(TEST_WALLET_LISTED)) await untilClicked(browser, `${PICKER} button`, TEST_WALLET.name);
  return (await until(() => browser.read(PANEL_SHOWN))) ? {} : { failed: "the test wallet never reached its balances" };
}

async function openApprovedWallet(browser, shop) {
  const checkout = await openTheOtherWalletCheckout(browser, shop);
  if (checkout.failed) return checkout;
  const shown = await until(() => browser.read(PANEL_SHOWN));
  return shown || { failed: "the checkout did not open on the balances of a wallet that approved the site" };
}

async function openTheOtherWalletCheckout(browser, shop) {
  const announce = () => browser.eval(announceTestWallet(TEST_WALLET));
  const checkout = await openTheCheckout(browser, shop, "wallet", announce);
  if (checkout.failed) return checkout;
  return (await untilPressed(browser, PAY, "", OTHER_WALLET_MARKS)) ? {} : { failed: "the checkout offers no Pay" };
}

async function switchWallet(browser) {
  const switched = await untilClicked(browser, `${PANEL} button`, wordAt("fragmentsPage.walletPay.switchWallet"));
  if (!switched) return { failed: "the checkout offers no Switch wallet" };
  return (await until(() => browser.read(TEST_WALLET_LISTED)))
    ? {}
    : { failed: "Switch wallet opens no picker with the test wallet" };
}

async function openOwnWallet(browser, shop) {
  const checkout = await openTheCheckout(browser, shop, "starknet");
  if (checkout.failed) return checkout;
  if (!(await until(() => browser.read(`JSON.stringify(document.querySelector("[data-payers]") !== null)`))))
    return { failed: "the checkout names no wallet of the player's" };
  if (!(await untilPressed(browser, PAY, "", OWN_WALLET_MARKS))) return { failed: "the checkout offers no Pay" };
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
    picker: ${PICKER_LISTS_IT},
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

const untilPressed = (browser, selector, text, marks) =>
  until(() => browser.read(`JSON.stringify(${markFirst(enabledNamed(selector, text), marks)})`));
