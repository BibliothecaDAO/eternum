import { sharedWords } from "@bibliothecadao/types";

import { wordAt, wordTemplateAt } from "../words-table.mjs";

export const SEND_TO = `input[aria-label="${wordAt("wallet.sendTo")}"]`;
export const SEND_AMOUNT = `input[aria-label="${wordAt("wallet.sendAmount")}"]`;
const SEND = wordTemplateAt("wallet.sendTitle", [sharedWords.lords]);
const PRESSABLE = `const pressable = (row) => row?.matches("button, a") ? row : row?.querySelector("button, a");`;
const WINDOW = `[...document.querySelectorAll('[role="dialog"]')].at(-1)`;

export async function openTheHoldings(browser, until) {
  if (!(await until(() => browser.read(OPEN_SEND)))) return { failed: "the Hall offered no Send" };
  if (!(await until(() => browser.read(OPEN_TOKENS)))) return { failed: "the wallet showed no holdings" };
  const holdings = await until(() => browser.read(TOKENS));
  return holdings ? { holdings } : { failed: "the wallet's tokens were never all read" };
}

export const chooseHolding = (browser, token) =>
  browser.read(`JSON.stringify((() => {
    ${PRESSABLE}
    const choice = pressable(${WINDOW}?.querySelector('[data-wallet-holding="${token.toLowerCase()}"]'));
    choice?.click();
    return Boolean(choice);
  })())`);

export const windowLines = (browser) =>
  browser.read(`JSON.stringify([...(${WINDOW}?.querySelectorAll("*") ?? [])]
    .filter((line) => line.childElementCount === 0 && !line.closest("button"))
    .map((line) => line.textContent.trim())
    .filter(Boolean))`);

const OPEN_SEND = `JSON.stringify((() => {
  const send = [...document.querySelectorAll("button")].find((button) => !button.disabled && button.textContent.trim() === ${JSON.stringify(SEND)});
  send?.click();
  return Boolean(send);
})())`;

const OPEN_TOKENS = `JSON.stringify((() => {
  ${PRESSABLE}
  const held = pressable(${WINDOW}?.querySelector("[data-wallet-holding]"));
  held?.click();
  return Boolean(held);
})())`;

const TOKENS = `JSON.stringify((() => {
  const rows = [...(${WINDOW}?.querySelectorAll("[data-wallet-holding]") ?? [])];
  const reading = ${WINDOW}?.querySelector('[role="status"]');
  return rows.length > 1 && !reading ? rows.map((row) => ({ token: row.dataset.walletHolding, shown: row.textContent.trim() })) : null;
})())`;
