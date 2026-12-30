import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { PAYMENT_IN_FLIGHT_KEY } from "../../src/shell/shop/payment-in-flight-key.ts";
import { shopButton } from "../shop-button.mjs";
import { wordAt } from "../words-table.mjs";
import { completed, failed } from "./evidence.mjs";
import { openTheWalletList, until, untilClicked, walletRow } from "./wallet-sheet.mjs";

const DEV_ADDRESSES = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../../contracts/common/addresses/dev.json",
);
const DEV = JSON.parse(readFileSync(DEV_ADDRESSES, "utf8"));
const DEV_ORIGINS = ["https://play.dev-realms.party", "https://127.0.0.1", "https://localhost"];
const PACK = "Rerolls10";
const PACK_BUTTON = shopButton(wordAt(`shop.packs.${PACK}`));
const DECLINED = wordAt("fragmentsPage.walletPay.declined");
const KEPT_PAYMENT = `${PAYMENT_IN_FLIGHT_KEY}:`;
const STAND_IN_REFUSAL = "User abort";
const NO_TIP_TO_COPY = "Insufficient transaction data";
const SN_MAIN = "0x534e5f4d41494e";

export const shopRequestStep = {
  name: "shop-wallet-request",
  opensPage: true,
  watchMs: 0,
  play: askTheWalletAndBeRefused,
  verify: ({ played }) => {
    if (played.failed) return failed(played.failed, played);
    const wrong = wrongRequest(played);
    return wrong ? failed(wrong, played) : completed(played);
  },
};

export function wrongRequest({ priced, asked, declined, backOnTheShelf, kept }) {
  if (priced.packId !== PACK) return `the shop priced ${priced.packId}, not ${PACK}`;
  if (asked.length !== 1) return `the wallet was asked for ${asked.length} transactions`;
  const [calls] = asked;
  if (calls.length !== 1) return `the wallet was asked for ${calls.length} calls`;
  const [{ contract_address: token, entry_point: entry, calldata }] = calls;
  const [to, low, high] = calldata;
  if (BigInt(token) !== BigInt(DEV.lords)) return `the wallet was asked for another token, ${token}`;
  if (entry !== "transfer") return `the wallet was asked for ${entry}`;
  if (BigInt(to) !== BigInt(DEV.treasury)) return `the payment goes to ${to}, not to dev's treasury`;
  const amount = BigInt(low) + (BigInt(high) << 128n);
  if (amount !== BigInt(priced.lordsWei)) return `the wallet was asked for ${amount}, the price was ${priced.lordsWei}`;
  if (!declined) return "the shop did not say the payment was canceled";
  if (!backOnTheShelf) return "closing the refusal did not return to the shop";
  return kept.length > 0 ? "the shop kept a payment that was never made" : null;
}

async function askTheWalletAndBeRefused({ browser, devTools, extraScreenshot }) {
  const origin = browser.read("JSON.stringify(location.origin)");
  if (!DEV_ORIGINS.some((dev) => origin === dev || origin.startsWith(`${dev}:`)))
    return { failed: `this step asks dev's shop alone, not ${origin}` };
  await devTools.send("Page.enable");
  await devTools.send("Page.addScriptToEvaluateOnNewDocument", { source: STAND_IN_WALLET });
  const list = await openTheWalletList(browser, new URL("/shop", origin).href, {
    offer: PACK_BUTTON,
  });
  if (list.failed) return list;
  extraScreenshot("wallets");
  if (!(await untilClicked(browser, walletRow("argentX")))) return { failed: "the shop lists no stand-in wallet" };
  if (!(await until(() => browser.read(PAY_READY)))) return { failed: "the wallet never came to a payable LORDS row" };
  extraScreenshot("pay-in-lords");
  browser.read(`JSON.stringify((${PAY_BUTTON})?.click() ?? null)`);
  if (!(await until(() => browser.read(DECLINE_SHOWN)))) return { failed: "the shop never answered the refusal" };
  extraScreenshot("refused");
  const declined = browser.read(DECLINE_SHOWN);
  await until(() => browser.read(LEAVE_THE_PAYMENT));
  const backOnTheShelf = Boolean(await until(() => browser.read(SHELF_ALONE)));
  extraScreenshot("back-on-the-shelf");
  return {
    ...browser.read("JSON.stringify(window.__standIn)"),
    declined,
    backOnTheShelf,
    kept: browser.read(KEPT),
    provokedErrors: refusalLogged(browser),
  };
}

const refusalLogged = (browser) =>
  browser
    .run(["console"], { allowFailure: true })
    .split("\n")
    .map((line) => line.trim())
    .filter(
      (line) => line.startsWith("[error]") && [STAND_IN_REFUSAL, NO_TIP_TO_COPY].some((said) => line.includes(said)),
    );

const PAY_BUTTON = `[...document.querySelectorAll('[role="dialog"] button')].find(
  (button) => !button.disabled && /LORDS$/.test(button.textContent) && !button.dataset.payToken,
)`;
const PAY_READY = `JSON.stringify(Boolean(document.querySelector('[data-pay-token="lords"]:not(:disabled)') && ${PAY_BUTTON}))`;
const DECLINE_SHOWN = `JSON.stringify(document.querySelector('[role="alert"]')?.textContent.includes(${JSON.stringify(DECLINED)}) ?? false)`;
const SHELF_ALONE = `JSON.stringify(!document.querySelector('[role="dialog"]') && Boolean(document.querySelector(${JSON.stringify(PACK_BUTTON)})))`;
const LEAVE_THE_PAYMENT = `JSON.stringify((() => {
  const leave = [...document.querySelectorAll("button")].find((button) =>
    ${JSON.stringify([wordAt("cancel"), wordAt("close")])}.includes(button.getAttribute("aria-label") ?? button.textContent.trim()),
  );
  leave?.click();
  return Boolean(leave);
})())`;
const KEPT = `JSON.stringify(Object.keys(localStorage).filter((key) => key.startsWith(${JSON.stringify(KEPT_PAYMENT)})))`;

const STAND_IN_WALLET = `(() => {
  const standIn = (window.__standIn = { priced: null, asked: [] });
  const answers = {
    wallet_requestChainId: () => ${JSON.stringify(SN_MAIN)},
    wallet_requestAccounts: () => [${JSON.stringify(DEV.treasury)}],
    wallet_getPermissions: () => ["accounts"],
    wallet_supportedSpecs: () => ["0.7", "0.8"],
    wallet_addInvokeTransaction: ({ calls }) => {
      standIn.asked.push(calls);
      throw Object.assign(new Error(${JSON.stringify(STAND_IN_REFUSAL)}), { code: 113 });
    },
  };
  window.starknet_argentX = {
    id: "argentX",
    name: "Stand-in",
    version: "1",
    icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>",
    on() {},
    off() {},
    request: async ({ type, params }) => {
      if (type in answers) return answers[type](params);
      throw new Error(type + " refused by the stand-in wallet");
    },
  };
  const ask = window.fetch;
  window.fetch = async (...request) => {
    const response = await ask(...request);
    const { pathname, searchParams } = new URL(request[0]?.url ?? String(request[0]), location.href);
    if (pathname.endsWith("/shop/fragments") && response.ok) {
      const { quote } = await response.clone().json();
      standIn.priced = { packId: searchParams.get("packId"), lordsWei: quote?.lordsWei ?? null };
    }
    return response;
  };
})()`;
