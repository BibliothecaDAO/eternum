import { wordAt } from "../words-table.mjs";
import { blocked, completed, failed, spread } from "./evidence.mjs";
import { MARKS_READ, markFirst, recordRequests } from "./request-timeline.mjs";
import { readUntil } from "./wait.mjs";
import {
  BUNDLE,
  CHOOSE_WALLET,
  enabledNamed,
  openTheShelf,
  openTheWalletList,
  PICKER,
  SWITCH_WALLET,
  until,
  untilClicked,
  walletRow,
} from "./wallet-sheet.mjs";

const OPENS = 10;
const SOURCES_PATH = "/api/shop/external/sources";
const TEST_WALLET = { name: "MetaMask", rdns: "io.metamask", address: "0x000000000000000000000000000000000000dEaD" };
const TOKEN = "[data-pay-token]";
const TOKEN_READ = `document.querySelector("${TOKEN}[data-pay-held]") !== null`;
const EVERY_TOKEN_READ = `(${TOKEN_READ}) && document.querySelector("${TOKEN}:not([data-pay-held])") === null`;
const BALANCE_MARKS = {
  balance: TOKEN_READ,
  allBalances: EVERY_TOKEN_READ,
  payable: `document.querySelector("${TOKEN}:not(:disabled)") !== null`,
};
const PICKER_LISTS_IT = `Boolean(${enabledNamed(`${PICKER} button`, TEST_WALLET.name)})`;
const TEST_WALLET_LISTED = `JSON.stringify(${PICKER_LISTS_IT})`;
const TOO_LITTLE_WAIT_MS = 5_000;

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
  const opened = await openTheOtherWallet(browser, shop);
  if (opened.failed) return opened;
  const asked = await until(() =>
    browser.read(TEST_WALLET_LISTED) || browser.read(TOKENS_SHOWN)
      ? true
      : browser.read(`JSON.stringify((${enabledNamed("button", CHOOSE_WALLET)}?.click(), false))`),
  );
  if (asked && browser.read(TEST_WALLET_LISTED)) await untilClicked(browser, `${PICKER} button`, TEST_WALLET.name);
  return (await until(() => browser.read(TOKENS_SHOWN)))
    ? {}
    : { failed: "the test wallet never reached its balances" };
}

async function openApprovedWallet(browser, shop) {
  const opened = await openTheOtherWallet(browser, shop);
  if (opened.failed) return opened;
  const shown = await until(() => browser.read(TOKENS_SHOWN));
  return shown || { failed: "the shop did not open on the balances of a wallet that approved the site" };
}

async function openTheOtherWallet(browser, shop) {
  const list = await openTheWalletList(browser, shop, {
    beforeTheList: () => browser.eval(announceTestWallet(TEST_WALLET)),
  });
  if (list.failed) return list;
  return (await untilPressed(browser, walletRow("ethereum"), "", BALANCE_MARKS))
    ? {}
    : { failed: "the shop takes no Ethereum wallet" };
}

async function switchWallet(browser) {
  if (!(await untilClicked(browser, "button", SWITCH_WALLET))) return { failed: "the shop offers no Switch wallet" };
  return (await until(() => browser.read(TEST_WALLET_LISTED)))
    ? {}
    : { failed: "Switch wallet opens no picker with the test wallet" };
}

async function openOwnWallet(browser, shop) {
  const shelf = await openTheShelf(browser, shop);
  if (shelf.failed) return shelf;
  await untilPressed(browser, BUNDLE, "", BALANCE_MARKS);
  const held = await until(() => browser.read(OWN_TOKENS_READ));
  if (!held) return { failed: "the shop never listed the wallet's tokens" };
  const payable = await readUntil(
    () => browser.read(`JSON.stringify(${BALANCE_MARKS.payable})`),
    Boolean,
    TOO_LITTLE_WAIT_MS,
  );
  return { held, short: !payable };
}

const OWN_TOKENS_READ = `JSON.stringify((${EVERY_TOKEN_READ}) ? [...document.querySelectorAll("${TOKEN}")].map((token) => token.dataset.payHeld) : null)`;

const TOKENS_SHOWN = `JSON.stringify((() => {
  const unread = document.body.textContent.includes(${JSON.stringify(wordAt("fragmentsPage.walletPay.readFailed"))});
  const sources = [...document.querySelectorAll("${TOKEN}")].map((token) => token.dataset.payToken);
  if (!unread && sources.length === 0) return null;
  return { panel: unread ? "readFailed" : "pick", picker: ${PICKER_LISTS_IT}, unread, sources };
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
