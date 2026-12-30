import { sharedWords } from "@bibliothecadao/types";

import { wordAt } from "../words-table.mjs";
import { readUntil } from "./wait.mjs";

const WAIT_MS = 60_000;
const POLL_MS = 250;
export const PICKER = "#privy-modal-content";

export const until = (read) => readUntil(read, Boolean, WAIT_MS, { everyMs: POLL_MS });

export const enabledNamed = (selector, text) =>
  `[...document.querySelectorAll(${JSON.stringify(selector)})].find(
    (element) => !element.disabled && element.textContent.includes(${JSON.stringify(text)}),
  )`;

export const clicked = (browser, selector, text = "") =>
  browser.read(`JSON.stringify((() => {
    const found = ${enabledNamed(selector, text)};
    found?.click();
    return Boolean(found);
  })())`);

export const untilClicked = (browser, selector, text) => until(() => clicked(browser, selector, text));

export const BUNDLE = "[data-fragment-bundle] button";
export const bundleOf = (fragments) => `[data-fragment-bundle="${fragments}"] button`;
const SHELF_TAB = '[data-shop-page] [role="tab"]';
const WALLET_ROW = "[data-pay-wallet]";
export const SWITCH_WALLET = wordAt("fragmentsPage.walletPay.switchWallet");
export const CHOOSE_WALLET = wordAt("fragmentsPage.chooseWallet");

export async function openTheShelf(browser, shop, offer = BUNDLE) {
  browser.run(["open", shop]);
  if (offer.startsWith("[data-fragment-bundle")) await untilClicked(browser, SHELF_TAB, sharedWords.fragments.other);
  const stands = await until(() => browser.read(`JSON.stringify(Boolean(${enabledNamed(offer, "")}))`));
  return stands ? {} : { failed: `the shop does not sell ${offer}` };
}

export async function openTheWalletList(browser, shop, { offer = BUNDLE, beforeTheList = () => undefined } = {}) {
  const shelf = await openTheShelf(browser, shop, offer);
  if (shelf.failed) return shelf;
  await untilClicked(browser, offer);
  await beforeTheList();
  const listed = await until(() =>
    browser.read(`JSON.stringify((() => {
      if (document.querySelector("${WALLET_ROW}")) return true;
      ${enabledNamed("button", SWITCH_WALLET)}?.click();
      return false;
    })())`),
  );
  return listed ? {} : { failed: "the shop lists no wallet to pay from" };
}

export const walletRow = (key) => `${WALLET_ROW.slice(0, -1)}="${key}"]`;

export async function openTheWalletSheet(browser, shop) {
  const list = await openTheWalletList(browser, shop);
  if (list.failed) return list;
  if (!(await untilClicked(browser, walletRow("ethereum")))) return { failed: "the shop takes no Ethereum wallet" };
  if (!(await untilClicked(browser, "button", CHOOSE_WALLET))) return { failed: "the shop opens no wallet picker" };
  return {};
}
