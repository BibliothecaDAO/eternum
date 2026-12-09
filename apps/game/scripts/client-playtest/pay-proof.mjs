import { completed, failed } from "./evidence.mjs";
import { readUntil } from "./wait.mjs";

const WAIT_MS = 120_000;
const POLL_MS = 2_000;

const click = (browser, selector, text) =>
  browser.read(`JSON.stringify((() => {
    const found = [...document.querySelectorAll(${JSON.stringify(selector)})].find(
      (element) => ${text === undefined ? "true" : `element.textContent.trim() === ${JSON.stringify(text)}`},
    );
    if (!found || found.disabled) return false;
    found.click();
    return true;
  })())`);

const tileTitled = (symbol) =>
  `[...document.querySelectorAll("[data-pay-tokens] button")].find((button) => button.querySelector(".app-choice__title")?.textContent === ${JSON.stringify(symbol)})`;

const chooseToken = (browser, symbol) =>
  browser.read(`JSON.stringify((() => {
    const tile = ${tileTitled(symbol)};
    if (!tile || tile.disabled) return false;
    tile.click();
    return true;
  })())`);

async function until(read, deadline) {
  return (await readUntil(read, Boolean, deadline - Date.now(), { everyMs: POLL_MS })) || null;
}

async function readHoldings({ browser }) {
  const asked = await until(
    () =>
      browser.read(
        `JSON.stringify(performance.getEntriesByType("resource").map(({ name }) => name).filter((name) => name.includes("/api/directory?player=")).at(-1) ?? null)`,
      ),
    Date.now() + WAIT_MS,
  );
  if (!asked) return { failed: "the page never asked the directory for its player" };
  browser.eval(`(void fetch(${JSON.stringify(asked)}, { cache: "no-store" })
    .then((response) => response.json())
    .then(({ shard }) => (window.__proofHoldings = (shard?.games ?? []).map((game) => ({
      chainId: shard.chainId,
      gameId: game.game_id,
      name: game.name,
      status: game.status,
      ancientSeal: game.player_state?.ancient_seal ?? null,
      welcomePack: game.player_state?.welcome_pack ?? null,
      fragments: game.player_state?.fragments ?? null,
    })))), true)`);
  const games = await until(() => browser.read(`JSON.stringify(window.__proofHoldings ?? null)`), Date.now() + WAIT_MS);
  return games
    ? { player: new URL(asked).searchParams.get("player"), games }
    : { failed: "the directory did not answer" };
}

async function capturePurchases({ browser, extraScreenshot }) {
  const route = browser.read(`JSON.stringify(location.origin)`);
  browser.run(["open", `${route}/profile#purchases`]);
  const shown = await until(
    () =>
      browser.read(`JSON.stringify((() => {
        const purchases = document.querySelectorAll("[data-purchases] [data-purchase]").length;
        const gifts = document.querySelectorAll("[data-purchases] [data-gifted-code]").length;
        return purchases > 0 && gifts > 0 ? { purchases, gifts, credits: document.querySelectorAll("[data-purchases] [data-credit]").length } : null;
      })())`),
    Date.now() + WAIT_MS,
  );
  if (!shown) return { failed: "the profile shows no purchases or gift codes" };
  browser.eval(`(() => {
    const section = document.querySelector("[data-purchases]");
    section.style.scrollMarginTop = (document.querySelector("header")?.getBoundingClientRect().bottom ?? 0) + 16 + "px";
    section.scrollIntoView({ block: "start" });
    return true;
  })()`);
  extraScreenshot("purchases");
  browser.eval(
    `(document.querySelector("[data-purchases] [data-gifted-code]").scrollIntoView({ block: "center" }), true)`,
  );
  extraScreenshot("gift-codes");
  return shown;
}

export const purchasesStep = {
  name: "purchases-and-rewards",
  watchMs: 0,
  play: capturePurchases,
  verify: ({ played }) => (played.failed ? failed(played.failed, played) : completed(played)),
};

const LAB_SHOP = "/lab/app/fragments/shop?capture=1";

async function captureLabPayPicker({ browser, extraScreenshot }) {
  const origin = browser.read(`JSON.stringify(location.origin)`);
  browser.run(["open", `${origin}${LAB_SHOP}`]);
  const pack = '[data-offer-buy="fragments:1000"]';
  const opened = await until(
    () => browser.read(`JSON.stringify(Boolean(document.querySelector(${JSON.stringify(pack)})))`),
    Date.now() + WAIT_MS,
  );
  if (!opened) return { failed: "the lab shop offers no 1,000 Fragments pack" };
  click(browser, pack);
  await until(() => click(browser, '[data-shop-checkout-drawer] [data-rail="starknet"]'), Date.now() + WAIT_MS);
  if (!click(browser, "[data-shop-checkout-drawer] .shop-checkout button"))
    return { failed: "no Pay button in the Starknet checkout" };
  const offered = await until(
    () =>
      browser.read(
        `JSON.stringify(document.querySelector("[data-pay-tokens]") ? [...document.querySelectorAll("[data-pay-tokens] button")].map((button) => button.textContent) : null)`,
      ),
    Date.now() + WAIT_MS,
  );
  if (!offered) return { failed: "the Starknet checkout shows no token to pay in" };
  extraScreenshot("pay-picker");
  if (!chooseToken(browser, "ETH")) return { failed: "the Starknet picker offers no ETH tile to choose", offered };
  const chosen = await until(
    () =>
      browser.read(
        `JSON.stringify(${tileTitled("ETH")}?.getAttribute("aria-pressed") === "true" ? { action: document.querySelector("[data-wallet-action]")?.textContent ?? null } : null)`,
      ),
    Date.now() + WAIT_MS,
  );
  extraScreenshot("pay-in-eth");
  return chosen ? { offered, action: chosen.action } : { failed: "choosing ETH did not select it", offered };
}

export const labPayPickerStep = {
  name: "starknet-pay-picker",
  watchMs: 0,
  play: captureLabPayPicker,
  verify: ({ played }) => (played.failed ? failed(played.failed, played) : completed(played)),
};

export const holdingsStep = {
  name: "read-holdings",
  watchMs: 0,
  play: readHoldings,
  verify: ({ played }) => {
    if (played.failed) return failed(played.failed, played);
    if (!played.games.some(({ ancientSeal }) => ancientSeal !== null))
      return failed("the directory carried no player state for any game", played);
    return completed(played);
  },
};
