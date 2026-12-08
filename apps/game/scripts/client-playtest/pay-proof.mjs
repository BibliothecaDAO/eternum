import { createPrivateKey, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createPublicClient, createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";

import { wordAt } from "../words-table.mjs";
import { blocked, completed, failed } from "./evidence.mjs";
import { readUntil } from "./wait.mjs";

const SEPOLIA_RPC = "https://ethereum-sepolia-rpc.publicnode.com";
const DEVNET_RPC = "https://api.devnet.solana.com";
const ED25519_PKCS8_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");
const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const WAIT_MS = 120_000;
const DELIVERY_WAIT_MS = 600_000;
const POLL_MS = 2_000;
const FRAGMENTS = 100;
const PURCHASES = {
  fragments: {
    name: "pay",
    button: `[data-offer-buy="fragments:${FRAGMENTS}"]`,
    delivers: String(FRAGMENTS),
    credits: true,
  },
  welcome: { name: "welcome-pack", button: '[data-offer-buy="pack:Welcome"]', delivers: "pack", credits: false },
  seal: {
    name: "ancient-seal",
    button: '[data-offer-buy="seal"]',
    confirm: '[role="dialog"] [data-shop-pay="dollars"]',
    delivers: "seal",
    credits: false,
  },
  sealGift: {
    name: "seal-gift",
    button: '[data-offer-buy="seal"]',
    choose: "SHOP_WORDS.asGift",
    confirm: '[role="dialog"] [data-shop-pay="dollars"]',
    delivers: "seal",
    credits: false,
    gift: true,
  },
};
const PROOF_WALLET = "Proof wallet";
const EVM_WALLET = { name: "MetaMask", rdns: "io.metamask" };
const WALLET_NAMES = { evm: EVM_WALLET.name, solana: PROOF_WALLET };
const PRIVY_WALLET_BUTTON = "#privy-modal-content button";

const base58 = (bytes) => {
  let value = 0n;
  for (const byte of bytes) value = (value << 8n) + BigInt(byte);
  let text = "";
  while (value > 0n) {
    text = BASE58[Number(value % 58n)] + text;
    value /= 58n;
  }
  for (const byte of bytes) {
    if (byte !== 0) break;
    text = `1${text}`;
  }
  return text;
};

function proofWallets(directory = process.env.PAY_PROOF_WALLETS) {
  if (!directory) throw new Error("PAY_PROOF_WALLETS names no directory holding the testnet payer keys");
  const evm = privateKeyToAccount(readFileSync(join(directory, "sepolia.key"), "utf8").trim());
  const solSecret = Uint8Array.from(JSON.parse(readFileSync(join(directory, "sol-devnet.json"), "utf8")));
  const solKey = createPrivateKey({
    key: Buffer.concat([ED25519_PKCS8_PREFIX, solSecret.subarray(0, 32)]),
    format: "der",
    type: "pkcs8",
  });
  const solPublicKey = solSecret.subarray(32, 64);
  return {
    evm,
    evmClient: createWalletClient({ account: evm, chain: sepolia, transport: http(SEPOLIA_RPC) }),
    evmReader: createPublicClient({ chain: sepolia, transport: http(SEPOLIA_RPC) }),
    solAddress: base58(solPublicKey),
    solPublicKey: [...solPublicKey],
    signSolana: (message) => sign(null, message, solKey),
  };
}

const walletScript = (wallets) => `(() => {
  if (window.__proofWallet) return "ready";
  const pending = [];
  const waiting = new Map();
  let next = 0;
  const ask = (kind, payload) =>
    new Promise((resolve, reject) => {
      next += 1;
      waiting.set(next, { resolve, reject });
      pending.push({ id: next, kind, payload });
    });
  window.__proofWallet = {
    discoveries: 0,
    refused: [],
    take: () => JSON.stringify(pending.splice(0)),
    answer: (id, value, error) => {
      const wait = waiting.get(id);
      waiting.delete(id);
      if (error) wait.reject(new Error(error));
      else wait.resolve(value);
      return true;
    },
  };
  const evmAccount = ${JSON.stringify(wallets.evm.address)};
  let approved = false;
  const provider = {
    request: async ({ method, params }) => {
      if (method === "eth_requestAccounts") {
        approved = true;
        return [evmAccount];
      }
      if (method === "wallet_requestPermissions") {
        approved = true;
        return [{ parentCapability: "eth_accounts" }];
      }
      if (method === "eth_accounts") return approved ? [evmAccount] : [];
      if (method === "eth_chainId") return "0x${sepolia.id.toString(16)}";
      if (method === "wallet_switchEthereumChain") return null;
      if (method === "eth_getCode") return "0x";
      if (method === "eth_sendTransaction") return ask("evm", params[0]);
      window.__proofWallet.refused.push(method);
      throw new Error("The proof wallet does not answer " + method);
    },
    isMetaMask: true,
    on: () => provider,
    removeListener: () => provider,
  };
  window.ethereum = provider;
  const info = Object.freeze({
    uuid: "proof-wallet",
    name: ${JSON.stringify(EVM_WALLET.name)},
    icon: "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4=",
    rdns: ${JSON.stringify(EVM_WALLET.rdns)},
  });
  const announce = () =>
    window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info, provider }) }));
  window.addEventListener("eip6963:requestProvider", () => {
    window.__proofWallet.discoveries += 1;
    announce();
  });
  announce();
  const solChains = ["solana:devnet"];
  const solAccount = {
    address: ${JSON.stringify(wallets.solAddress)},
    publicKey: Uint8Array.from(${JSON.stringify(wallets.solPublicKey)}),
    chains: solChains,
    features: ["solana:signAndSendTransaction"],
  };
  const wallet = {
    version: "1.0.0",
    name: ${JSON.stringify(PROOF_WALLET)},
    icon: "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4=",
    chains: solChains,
    accounts: [solAccount],
    features: {
      "standard:connect": { version: "1.0.0", connect: async () => ({ accounts: [solAccount] }) },
      "standard:disconnect": { version: "1.0.0", disconnect: async () => {} },
      "standard:events": { version: "1.0.0", on: () => () => {} },
      "solana:signAndSendTransaction": {
        version: "1.0.0",
        supportedTransactionVersions: ["legacy"],
        signAndSendTransaction: async (...inputs) =>
          Promise.all(
            inputs.map(async ({ transaction }) => ({ signature: Uint8Array.from(await ask("sol", [...transaction])) })),
          ),
      },
    },
  };
  const register = ({ register }) => register(wallet);
  window.addEventListener("wallet-standard:app-ready", (event) => register(event.detail));
  window.dispatchEvent(new CustomEvent("wallet-standard:register-wallet", { detail: register }));
  return "ready";
})()`;

async function answerWalletRequests(browser, wallets, walletName, deadline, stages) {
  const answerNextRequest = async () => {
    if (stages.marks.walletChosen === undefined && clickContaining(browser, PRIVY_WALLET_BUTTON, walletName))
      stages.mark("walletChosen");
    const asked = browser.read(`window.__proofWallet?.take() ?? "[]"`) ?? [];
    for (const request of asked) {
      stages.mark("walletAsked");
      try {
        const value =
          request.kind === "evm" ? await sendEvm(wallets, request.payload) : await sendSol(wallets, request.payload);
        stages.mark("sent");
        browser.eval(`window.__proofWallet.answer(${request.id}, ${JSON.stringify(value)})`);
        return { kind: request.kind, request: request.payload, sent: value };
      } catch (error) {
        browser.eval(`window.__proofWallet.answer(${request.id}, null, ${JSON.stringify(String(error))})`);
        return { kind: request.kind, request: request.payload, error: String(error) };
      }
    }
    return null;
  };
  return until(answerNextRequest, deadline);
}

const sendEvm = (wallets, tx) =>
  wallets.evmClient.sendTransaction({
    to: tx.to,
    value: BigInt(tx.value ?? "0x0"),
    ...(tx.data ? { data: tx.data } : {}),
  });

async function sendSol(wallets, transaction) {
  const bytes = Uint8Array.from(transaction);
  const signatures = bytes[0];
  const message = bytes.subarray(1 + 64 * signatures);
  const signature = wallets.signSolana(message);
  bytes.set(signature, 1);
  const response = await fetch(DEVNET_RPC, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "sendTransaction",
      params: [Buffer.from(bytes).toString("base64"), { encoding: "base64", preflightCommitment: "confirmed" }],
    }),
  });
  const body = await response.json();
  if (body.error) throw new Error(`devnet refused the transaction: ${JSON.stringify(body.error)}`);
  return [...signature];
}

const click = (browser, selector, text) =>
  browser.read(`JSON.stringify((() => {
    const found = [...document.querySelectorAll(${JSON.stringify(selector)})].find(
      (element) => ${text === undefined ? "true" : `element.textContent.trim() === ${JSON.stringify(text)}`},
    );
    if (!found || found.disabled) return false;
    found.click();
    return true;
  })())`);

const walletsOffered = (browser) =>
  browser.read(`JSON.stringify({
    discoveries: window.__proofWallet?.discoveries ?? null,
    refused: window.__proofWallet?.refused ?? null,
    buttons: [...document.querySelectorAll(${JSON.stringify(PRIVY_WALLET_BUTTON)})].map((button) => button.textContent.trim()),
  })`);

const tileTitled = (symbol) =>
  `[...document.querySelectorAll("[data-pay-tokens] button")].find((button) => button.querySelector(".app-choice__title")?.textContent === ${JSON.stringify(symbol)})`;

const chooseToken = (browser, symbol) =>
  browser.read(`JSON.stringify((() => {
    const tile = ${tileTitled(symbol)};
    if (!tile || tile.disabled) return false;
    tile.click();
    return true;
  })())`);

const clickContaining = (browser, selector, text) =>
  browser.read(`JSON.stringify((() => {
    const found = [...document.querySelectorAll(${JSON.stringify(selector)})].find(
      (element) => !element.disabled && element.textContent.includes(${JSON.stringify(text)}),
    );
    found?.click();
    return Boolean(found);
  })())`);

async function until(read, deadline) {
  return (await readUntil(read, Boolean, deadline - Date.now(), { everyMs: POLL_MS })) || null;
}

const fragmentsBalance = (browser) =>
  browser.read(
    `JSON.stringify(document.querySelector("[data-fragments-balance]")?.getAttribute("aria-label") ?? null)`,
  );

async function payWithProofWallet({ browser, extraScreenshot }, { rail, symbol, purchase, inSeason }) {
  const wallets = proofWallets();
  const route = browser.read(`JSON.stringify({ origin: location.origin, path: location.pathname })`);
  const [, chain, game] = route.path.match(/^\/g\/([^/]+)\/(\d+)/) ?? [];
  if (!chain) return { blocked: "the run is not inside a game", route };
  const shop = inSeason ? `${route.origin}/shop` : `${route.origin}/shop?chain=${chain}&game=${game}`;
  browser.run(["open", shop]);
  const opened = await until(
    () => browser.read(`JSON.stringify(Boolean(document.querySelector(${JSON.stringify(purchase.button)})))`),
    Date.now() + WAIT_MS,
  );
  if (!opened) return { blocked: `the shop offers no ${purchase.button}`, shop };
  click(browser, "[data-fragments-delivered] button");
  const before = fragmentsBalance(browser);
  extraScreenshot("shop-before");
  browser.eval(walletScript(wallets));
  if (!click(browser, purchase.button)) return { blocked: `no ${purchase.button} to press`, before };
  const choice = purchase.choose && wordAt(purchase.choose);
  if (choice && !(await until(() => click(browser, '[role="dialog"] [role="tab"]', choice), Date.now() + WAIT_MS)))
    return { failed: `the Seal's card offers no ${choice}`, before };
  if (purchase.confirm && !(await until(() => click(browser, purchase.confirm), Date.now() + WAIT_MS)))
    return { failed: "the Seal's card opened no dollar payment", before };
  await until(() => click(browser, '[data-shop-checkout-drawer] [data-rail="wallet"]'), Date.now() + WAIT_MS);
  if (!click(browser, "[data-shop-checkout-drawer] .shop-checkout button"))
    return { failed: "no Pay button in the checkout", before };
  const stages = stageClock();
  if (!(await until(() => click(browser, "[data-other-wallet-connect] button"), Date.now() + WAIT_MS)))
    return { failed: "the checkout offers no way to choose a wallet", before };
  if (!(await until(() => clickContaining(browser, PRIVY_WALLET_BUTTON, WALLET_NAMES[rail]), Date.now() + WAIT_MS)))
    return { failed: `the wallet picker offers no ${WALLET_NAMES[rail]}`, before, offered: walletsOffered(browser) };
  stages.mark("walletChosen");
  const checkout = rail === "evm" ? "[data-evm-checkout]" : "[data-solana-checkout]";
  await until(
    () => browser.read(`JSON.stringify(Boolean(document.querySelector(${JSON.stringify(checkout)})))`),
    Date.now() + WAIT_MS,
  );
  if (!chooseToken(browser, symbol)) return { failed: `the checkout offers no ${symbol}`, before };
  extraScreenshot(`checkout-${symbol.toLowerCase()}`);
  const key = symbol.toLowerCase();
  if (!click(browser, `[data-external-pay="${key}"]`)) return { failed: `no button pays in ${symbol}`, before };
  const sent = await answerWalletRequests(browser, wallets, WALLET_NAMES[rail], Date.now() + WAIT_MS, stages);
  if (!sent)
    return {
      failed: "the checkout asked the wallet for nothing",
      before,
      stages: stages.marks,
      offered: walletsOffered(browser),
    };
  if (sent.error) return { failed: sent.error, sent, before, stages: stages.marks };
  const delivered = await until(() => {
    const shown = browser.read(
      `JSON.stringify(document.querySelector("[data-fragments-delivered]")?.getAttribute("data-fragments-delivered") ?? null)`,
    );
    return shown === purchase.delivers ? shown : null;
  }, Date.now() + DELIVERY_WAIT_MS);
  stages.mark("delivered");
  extraScreenshot("delivered");
  const gift = purchase.gift ? await revealedGift(browser, stages, extraScreenshot) : undefined;
  const after = purchase.credits ? await shownBalanceAfter(browser, before, stages) : undefined;
  const paid = sent.kind === "evm" ? sent.sent : base58(Uint8Array.from(sent.sent));
  const quote = quoteRequestTimes(browser);
  const statusReads = statusReadTimes(browser, stages);
  const server = await serverStages(browser, paid);
  const includedAt = sent.kind === "evm" ? await evmIncludedAt(wallets, paid) : await solanaIncludedAt(paid);
  return {
    rail,
    symbol,
    sent,
    delivered,
    gift,
    before,
    after,
    statusReads,
    stages: {
      ...stages.marks,
      quoteAsked: stages.since(quote?.askedAt),
      quoteAnswered: stages.since(quote?.answeredAt),
      included: stages.since(includedAt),
      confirmedOnServer: stages.since(server?.confirmedAt),
      creditedOnServer: stages.since(server?.creditedAt),
    },
  };
}

async function revealedGift(browser, stages, extraScreenshot) {
  const gift = await until(
    () =>
      browser.read(`JSON.stringify((() => {
        const reveal = document.querySelector("[data-gift-code]");
        const code = reveal?.getAttribute("data-gift-code");
        return code ? { codeShown: true, actions: reveal.querySelectorAll("button").length } : null;
      })())`),
    Date.now() + WAIT_MS,
  );
  stages.mark("giftCodeShown");
  extraScreenshot("gift-code");
  return gift;
}

async function shownBalanceAfter(browser, before, stages) {
  const after = await until(() => {
    const now = fragmentsBalance(browser);
    return now !== before ? now : null;
  }, Date.now() + WAIT_MS);
  stages.mark("balanceShown");
  return after;
}

const statusReadTimes = (browser, stages) =>
  (
    browser.read(
      `JSON.stringify(performance.getEntriesByType("resource").filter(({ name }) => /\\/shop\\/(external\\/)?pay/.test(name)).map(({ name, startTime, responseEnd }) => ({ path: new URL(name).pathname, askedAt: (performance.timeOrigin + startTime) / 1_000, answeredAt: (performance.timeOrigin + responseEnd) / 1_000 })))`,
    ) ?? []
  ).map(({ path, askedAt, answeredAt }) => ({
    path: path.replace(/[^/]{40,}$/, "<hash>"),
    asked: stages.since(askedAt),
    answered: stages.since(answeredAt),
  }));

const quoteRequestTimes = (browser) =>
  browser.read(`JSON.stringify((() => {
    const asked = performance.getEntriesByType("resource").filter(({ name }) => name.includes("/shop/external/quote")).at(-1);
    return asked
      ? { askedAt: (performance.timeOrigin + asked.startTime) / 1_000, answeredAt: (performance.timeOrigin + asked.responseEnd) / 1_000 }
      : null;
  })())`);

async function serverStages(browser, paid) {
  browser.eval(`(void fetch(${JSON.stringify(`/api/shop/external/pay/${paid}`)}, { cache: "no-store" })
    .then((response) => response.json())
    .then((body) => (window.__proofPaymentStages = body.stages ?? null)), true)`);
  return until(
    () =>
      browser.read(
        `JSON.stringify(window.__proofPaymentStages === undefined ? null : { stages: window.__proofPaymentStages })`,
      ),
    Date.now() + WAIT_MS,
  ).then((answer) => answer?.stages ?? null);
}

async function evmIncludedAt(wallets, hash) {
  const receipt = await wallets.evmReader.getTransactionReceipt({ hash });
  const block = await wallets.evmReader.getBlock({ blockNumber: receipt.blockNumber });
  return Number(block.timestamp);
}

async function solanaIncludedAt(signature) {
  const response = await fetch(DEVNET_RPC, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "getTransaction",
      params: [signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 }],
    }),
  });
  return (await response.json()).result?.blockTime ?? null;
}

function stageClock() {
  const pressed = Date.now();
  const marks = { pressedAt: new Date(pressed).toISOString() };
  return {
    marks,
    mark: (stage) => (marks[stage] = Date.now() - pressed),
    since: (seconds) => (typeof seconds === "number" ? seconds * 1_000 - pressed : null),
  };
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

export const payProofStep = ({ rail, symbol, buys = "fragments", inSeason = false }) => {
  const purchase = PURCHASES[buys];
  return {
    name: `${purchase.name}-in-${symbol.toLowerCase()}`,
    watchMs: 0,
    play: (context) => payWithProofWallet(context, { rail, symbol, purchase, inSeason }),
    verify: ({ played }) => {
      if (played.blocked) return blocked(played.blocked, played);
      if (played.failed) return failed(played.failed, played);
      if (played.delivered !== purchase.delivers)
        return failed(`the shop did not deliver ${purchase.delivers}`, played);
      if (purchase.gift && played.gift?.actions !== 2)
        return failed("the gift reveal shows no code with its two actions", played);
      return completed(played);
    },
  };
};
