import { readUntil } from "./wait.mjs";

const WAIT_MS = 60_000;
const POLL_MS = 250;
const DRAWER = "[data-shop-checkout-drawer]";

export const until = (read) => readUntil(read, Boolean, WAIT_MS, { everyMs: POLL_MS });

export const untilClicked = (browser, selector, text = "") =>
  until(() =>
    browser.read(`JSON.stringify((() => {
      const found = [...document.querySelectorAll(${JSON.stringify(selector)})].find(
        (element) => !element.disabled && element.textContent.includes(${JSON.stringify(text)}),
      );
      found?.click();
      return Boolean(found);
    })())`),
  );

export async function openTheWalletSheet(browser, shop, beforeTheRail = () => undefined) {
  browser.run(["open", shop]);
  if (!(await untilClicked(browser, '[data-offer-buy^="fragments:"]')))
    return { failed: "the shop offers no Fragments" };
  beforeTheRail();
  if (!(await untilClicked(browser, `${DRAWER} [data-rail="wallet"]`)))
    return { failed: "the checkout offers no other wallet" };
  if (!(await untilClicked(browser, `${DRAWER} button[data-kind="primary"]`)))
    return { failed: "the checkout offers no Pay" };
  return {};
}
