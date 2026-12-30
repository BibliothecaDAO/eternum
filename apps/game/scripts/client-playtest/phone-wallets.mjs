import { completed, failed } from "./evidence.mjs";
import { clicked, openTheWalletSheet, PICKER, until, untilClicked } from "./wallet-sheet.mjs";

const LAB_SHOP = "/lab/app/fragments/shop?capture=1";
const LAB_SHOP_ADDRESS = `JSON.stringify((() => {
  const shop = new URL(${JSON.stringify(LAB_SHOP)}, location.origin);
  const mode = new URLSearchParams(location.search).get("rendererMode");
  if (mode) shop.searchParams.set("rendererMode", mode);
  return shop.href;
})())`;
const SEARCH = `${PICKER} input`;
const REGISTRY = "explorer-api.walletconnect.com/v3/wallets";
const PAIRING = "wc?uri=wc%3A";

const PHONES = {
  iphone: {
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
    wallets: {
      MetaMask: { link: `metamask://${PAIRING}`, target: "_self" },
      Rabby: { link: `rabby://${PAIRING}`, target: "_self" },
    },
  },
  android: {
    userAgent:
      "Mozilla/5.0 (Linux; Android 15; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36",
    wallets: {
      MetaMask: { link: `https://metamask.app.link/${PAIRING}`, target: "_blank" },
      Rabby: { link: `rabby://${PAIRING}`, target: "_self" },
    },
  },
};

export const phoneWalletsStep = {
  name: "phone-wallets-open",
  opensPage: true,
  watchMs: 0,
  play: openTheSheetOnEachPhone,
  verify: ({ played }) => {
    if (played.failed) return failed(played.failed, played);
    for (const [phone, { opened, unopenable, offered }] of Object.entries(played.phones)) {
      for (const [wallet, { link, target }] of Object.entries(PHONES[phone].wallets)) {
        const open = opened[wallet];
        if (!open?.url.startsWith(link) || open.target !== target)
          return failed(`${phone}: ${wallet} did not open ${link} in ${target}`, played);
      }
      if (unopenable === 0) return failed(`${phone}: the registry named no wallet without a phone link`, played);
      if (offered.length > 0) return failed(`${phone}: wallets that cannot open are offered`, played);
    }
    return completed(played);
  },
};

async function openTheSheetOnEachPhone({ browser, devTools, extraScreenshot }) {
  const shop = browser.read(LAB_SHOP_ADDRESS);
  await devTools.send("Page.enable");
  await devTools.send("Page.addScriptToEvaluateOnNewDocument", { source: KEEP_OPENED_LINKS });
  const registry = watchTheRegistry(devTools);
  const phones = {};
  for (const [phone, { userAgent, wallets }] of Object.entries(PHONES)) {
    await devTools.send("Emulation.setUserAgentOverride", { userAgent });
    const opened = {};
    for (const wallet of Object.keys(wallets)) {
      const open = await openWallet(browser, shop, wallet, () => extraScreenshot(`${phone}-${wallet}`));
      if (open.failed) return { phones, failed: `${phone}: ${open.failed}` };
      opened[wallet] = open;
    }
    const list = await openTheList(browser, shop);
    if (list.failed) return { phones, failed: `${phone}: ${list.failed}` };
    const unlisted = await readUnopenableWallets(browser, registry.url);
    if (unlisted.failed) return { phones, failed: `${phone}: ${unlisted.failed}` };
    phones[phone] = { opened, ...unlisted };
  }
  return { phones };
}

async function openWallet(browser, shop, wallet, capture) {
  const list = await openTheList(browser, shop);
  if (list.failed) return list;
  if (!(await until(() => browser.read(searchedFor(wallet)) && clicked(browser, `${PICKER} button`, wallet))))
    return { failed: `the search finds no ${wallet}` };
  if (!(await untilClicked(browser, `${PICKER} button`, "Open in app")))
    return { failed: `${wallet} offers no Open in app` };
  capture();
  return browser.read(`JSON.stringify((({ url, target }) => ({ url: url.split("%40")[0], target }))(__opened.at(-1)))`);
}

async function openTheList(browser, shop) {
  const sheet = await openTheWalletSheet(browser, shop);
  if (sheet.failed) return sheet;
  return (await until(() => browser.read(LIST_SHOWN))) ? {} : { failed: "the wallet sheet listed no wallets" };
}

const searchedFor = (name) => `JSON.stringify((() => {
  const search = document.querySelector(${JSON.stringify(SEARCH)});
  if (!search) return false;
  if (search.value === ${JSON.stringify(name)}) return true;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(search, ${JSON.stringify(name)});
  search.dispatchEvent(new Event("input", { bubbles: true }));
  return search.value === ${JSON.stringify(name)};
})())`;

const LIST_SHOWN = `JSON.stringify(Boolean(document.querySelector(${JSON.stringify(SEARCH)})) && document.querySelectorAll(${JSON.stringify(`${PICKER} button`)}).length > 8)`;

function watchTheRegistry(devTools) {
  const registry = { url: null };
  devTools.onEvent(({ method, params }) => {
    if (method === "Network.requestWillBeSent" && params.request.url.includes(REGISTRY))
      registry.url = params.request.url;
  });
  return registry;
}

async function readUnopenableWallets(browser, registryUrl) {
  browser.eval(`(void fetch(${JSON.stringify(registryUrl)})
    .then((response) => response.json())
    .then(({ listings }) => {
      const all = Object.values(listings);
      const opens = ({ slug, mobile }) => Boolean(mobile.native || mobile.universal) || /^(phantom|solflare)$/.test(slug);
      const opening = new Set(all.filter(opens).map(({ name }) => name));
      window.__unopenable = all.filter((wallet) => !opens(wallet) && !/coinbase/.test(wallet.slug) && !opening.has(wallet.name)).map(({ name }) => name);
    }), true)`);
  const names = await until(() => browser.read(`JSON.stringify(window.__unopenable ?? null)`));
  const offered = [];
  for (const name of names) {
    if (!(await until(() => browser.read(searchedFor(name))))) return { failed: "the picker's search went away" };
    const isOffered = browser.read(
      `JSON.stringify([...document.querySelectorAll(${JSON.stringify(`${PICKER} button`)})].some((button) => button.textContent.trim() === ${JSON.stringify(name)}))`,
    );
    if (isOffered) offered.push(name);
  }
  return { unopenable: names.length, offered };
}

const KEEP_OPENED_LINKS = `window.__opened = [];
window.open = (url, target) => (window.__opened.push({ url: String(url), target }), null);`;
