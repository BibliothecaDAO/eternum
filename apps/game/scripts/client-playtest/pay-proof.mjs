import { completed, failed } from "./evidence.mjs";
import { readUntil } from "./wait.mjs";
import { wordAt } from "../words-table.mjs";
import { bundleOf, openTheShelf, untilClicked } from "./wallet-sheet.mjs";

const WAIT_MS = 120_000;
const POLL_MS = 2_000;

const click = (browser, selector) =>
  browser.read(`JSON.stringify((() => {
    const found = document.querySelector(${JSON.stringify(selector)});
    if (!found || found.disabled) return false;
    found.click();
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

const unfoldPurchases = (browser) =>
  browser.read(`JSON.stringify((() => {
    const line = [...document.querySelectorAll('[data-hall] button[aria-expanded]')]
      .find(({ textContent }) => textContent.includes(${JSON.stringify(wordAt("purchases.bought"))}));
    if (line?.getAttribute("aria-expanded") === "false") line.click();
    return line !== undefined;
  })())`);

async function capturePurchases({ browser, extraScreenshot }) {
  const route = browser.read(`JSON.stringify(location.origin)`);
  browser.run(["open", `${route}/profile#purchases`]);
  if (!(await until(() => unfoldPurchases(browser), Date.now() + WAIT_MS)))
    return { failed: "the Wallet shows no list of what was bought" };
  const shown = await until(
    () =>
      browser.read(`JSON.stringify((() => {
        const purchases = document.querySelectorAll("[data-hall] [data-purchase]").length;
        const gifts = document.querySelectorAll("[data-hall] [data-gifted-code]").length;
        return purchases > 0 && gifts > 0 ? { purchases, gifts } : null;
      })())`),
    Date.now() + WAIT_MS,
  );
  if (!shown) return { failed: "the Wallet shows no purchases or gift codes" };
  extraScreenshot("purchases");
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
  const bundle = bundleOf(1000);
  const shelf = await openTheShelf(browser, `${origin}${LAB_SHOP}`, bundle);
  if (shelf.failed) return shelf;
  await untilClicked(browser, bundle);
  const offered = await until(() => browser.read(TOKENS_OFFERED), Date.now() + WAIT_MS);
  if (!offered) return { failed: "the shop shows no token to pay in" };
  extraScreenshot("pay-picker");
  const eth = '[data-pay-token="eth"]';
  if (!(await until(() => click(browser, eth), Date.now() + WAIT_MS)))
    return { failed: "the shop offers no ETH to choose", offered };
  const chosen = await until(
    () => browser.read(`JSON.stringify(document.querySelector('${eth}[aria-pressed="true"]') !== null)`),
    Date.now() + WAIT_MS,
  );
  extraScreenshot("pay-in-eth");
  return chosen ? { offered } : { failed: "choosing ETH did not select it", offered };
}

const TOKENS_OFFERED = `JSON.stringify((() => {
  const tokens = [...document.querySelectorAll("[data-pay-token]")].map((token) => token.textContent);
  return tokens.length > 0 ? tokens : null;
})())`;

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
