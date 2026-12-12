import { readUntil } from "./wait.mjs";

const WAIT_MS = 60_000;
const POLL_MS = 250;
export const DRAWER = "[data-shop-checkout-drawer]";
export const PICKER = "#privy-modal-content";

export const until = (read) => readUntil(read, Boolean, WAIT_MS, { everyMs: POLL_MS });

export const enabledNamed = (selector, text) =>
  `[...document.querySelectorAll(${JSON.stringify(selector)})].find(
    (element) => !element.disabled && element.textContent.includes(${JSON.stringify(text)}),
  )`;

export const untilClicked = (browser, selector, text = "") =>
  until(() =>
    browser.read(`JSON.stringify((() => {
      const found = ${enabledNamed(selector, text)};
      found?.click();
      return Boolean(found);
    })())`),
  );

export async function openTheCheckout(browser, shop, rail, beforeTheRail = () => undefined) {
  browser.run(["open", shop]);
  if (!(await untilClicked(browser, '[data-offer-buy^="fragments:"]')))
    return { failed: "the shop offers no Fragments" };
  beforeTheRail();
  if (!(await untilClicked(browser, `${DRAWER} [data-rail="${rail}"]`)))
    return { failed: `the checkout offers no ${rail} rail` };
  return {};
}

export async function openTheWalletSheet(browser, shop) {
  const checkout = await openTheCheckout(browser, shop, "wallet");
  if (checkout.failed) return checkout;
  if (!(await untilClicked(browser, `${DRAWER} button[data-kind="primary"]`)))
    return { failed: "the checkout offers no Pay" };
  return {};
}
