import { wordAt } from "../words-table.mjs";
import { completed, failed } from "./evidence.mjs";
import { openTheWalletSheet, until, untilClicked } from "./wallet-sheet.mjs";

const OPENS = 10;
const SOURCES_PATH = "/api/shop/external/sources";
const TEST_WALLET = { name: "MetaMask", rdns: "io.metamask", address: "0x000000000000000000000000000000000000dEaD" };
const PANEL = "[data-wallet-pay]";

export const walletBalancesStep = {
  name: "wallet-balances-first-try",
  opensPage: true,
  watchMs: 0,
  play: openThePanelAgainAndAgain,
  verify: ({ played }) => {
    if (played.failed) return failed(played.failed, played);
    if (played.opens.length !== OPENS) return failed(`the panel was opened ${played.opens.length} times`, played);
    const unread = played.opens.filter(({ panel, status }) => panel !== "pick" || status !== 200);
    return unread.length > 0
      ? failed(`${unread.length} of ${OPENS} opens listed no balance on the first try`, played)
      : completed(played);
  },
};

async function openThePanelAgainAndAgain({ browser, devTools, extraScreenshot }) {
  const statuses = [];
  devTools.onEvent(({ method, params }) => {
    if (method === "Network.responseReceived" && new URL(params.response.url).pathname === SOURCES_PATH)
      statuses.push(params.response.status);
  });
  const shop = new URL("/shop", browser.read("JSON.stringify(location.origin)")).href;
  const opens = [];
  while (opens.length < OPENS) {
    const asked = statuses.length;
    const open = await openThePanel(browser, shop);
    extraScreenshot(`open-${opens.length + 1}`);
    if (open.failed) return { opens, failed: open.failed };
    const status = await until(() => statuses[asked]);
    opens.push({ ...open, status: status ?? null, requests: statuses.length - asked });
  }
  return { opens };
}

async function openThePanel(browser, shop) {
  const sheet = await openTheWalletSheet(browser, shop, () => browser.eval(announceTestWallet(TEST_WALLET)));
  if (sheet.failed) return sheet;
  if (!(await untilClicked(browser, "button", TEST_WALLET.name)))
    return { failed: "the wallet picker does not list the test wallet" };
  const connectedAt = Date.now();
  const shown = await until(() => browser.read(PANEL_SHOWN));
  return shown ? { ...shown, ms: Date.now() - connectedAt } : { failed: "the panel never finished reading balances" };
}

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
