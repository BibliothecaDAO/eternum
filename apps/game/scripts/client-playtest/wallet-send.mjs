import { readFileSync } from "node:fs";
import { byteArray, hash, shortString } from "starknet";

import { wordAt } from "../words-table.mjs";
import { blocked, completed, failed } from "./evidence.mjs";
import { nodeRpc } from "./node-rpc.mjs";
import { readUntil, sleep } from "./wait.mjs";

const WALLET_PAGE = "/profile#wallet";
const EXECUTE_PATH = "/auth/wallet/default/execute";
const BALANCE_OF = hash.getSelectorFromName("balance_of");
const TRANSFER = hash.getSelectorFromName("transfer");
const IDENTITY_MODULES = new URL("../../src/ui/modules/identity/", import.meta.url);
const HELD_REFUSAL = { error: "HELD_BY_PLAYTEST", message: "Held by the playtest: nothing was sent" };
const VOYAGER_TX = "https://voyager.online/tx/";
const WAIT_MS = 90_000;
const LANDING_WAIT_MS = 300_000;
const POLL_MS = 1_000;

export const walletSendStep = {
  name: "wallet-send",
  fromWallet: true,
  opensPage: true,
  settleMs: 0,
  play: sendFromTheWallet,
  verify: ({ played }) => (played.held ? judgeHeldSend(played) : judgeSentSend(played)),
};

async function sendFromTheWallet({ browser, devTools, extraScreenshot, send }) {
  const watched = await watchWalletRequests(devTools, send.held);
  browser.run(["open", new URL(WALLET_PAGE, browser.read("JSON.stringify(location.origin)")).href]);
  const holdings = await until(() => readHoldings(browser));
  if (!holdings) return { held: send.held, failed: "the wallet showed no holdings" };
  const wallet = walletOf(watched.balanceReads);
  if (!wallet.address) return { held: send.held, holdings, failed: wallet.problem };
  const before = await readChain(wallet);
  const form = await fillTheSend(browser, send);
  if (form.failed) return { held: send.held, holdings, wallet: wallet.address, before, ...form };
  extraScreenshot("confirm");
  const confirmShown = readConfirmStage(browser);
  pressConfirm(browser);
  const outcome = send.held ? await heldOutcome(browser, watched) : await sentOutcome(browser, watched, wallet);
  extraScreenshot("after");
  const signedCall = watched.executed?.calls?.[0];
  return {
    held: send.held,
    send: { token: send.token, amount: send.amount, to: send.to },
    wallet: wallet.address,
    rpcHost: new URL(wallet.rpc).host,
    tokensRead: wallet.tokens,
    holdings,
    confirmShown,
    built: watched.built,
    executed: watched.executed,
    token: signedCall ? await readToken(wallet.rpc, signedCall.To) : null,
    before,
    after: await readChain(wallet),
    keptUncertain: readKeptUncertain(browser, wallet.address),
    ...outcome,
  };
}

async function watchWalletRequests(devTools, held) {
  const watched = { balanceReads: [], built: null, executed: null, executeRequestId: null, transactionHash: null };
  devTools.onEvent(({ method, params }) => {
    if (method === "Network.requestWillBeSent") noteRequest(watched, params);
    if (method === "Network.loadingFinished" && params.requestId === watched.executeRequestId)
      void noteTransactionHash(devTools, watched, params.requestId);
    if (method === "Fetch.requestPaused") void answerHeld(devTools, watched, params);
  });
  if (held)
    await devTools.send("Fetch.enable", { patterns: [{ urlPattern: `*${EXECUTE_PATH}*`, requestStage: "Request" }] });
  return watched;
}

function noteRequest(watched, { request, requestId }) {
  if (request.method !== "POST" || !request.postData) return;
  const body = parsed(request.postData);
  if (body?.method === "starknet_call" && isSelector(body.params?.request?.entry_point_selector, BALANCE_OF))
    watched.balanceReads.push({
      rpc: request.url,
      token: body.params.request.contract_address,
      account: body.params.request.calldata[0],
    });
  if (request.url.endsWith("/auth/wallet/default/build")) watched.built = body?.calls ?? null;
  if (request.url.endsWith(EXECUTE_PATH)) {
    watched.executed = { ...watched.executed, ...signedExecutionOf(body) };
    watched.executeRequestId = requestId;
  }
}

async function noteTransactionHash(devTools, watched, requestId) {
  const { body } = await devTools.send("Network.getResponseBody", { requestId });
  watched.transactionHash = parsed(body)?.transactionHash ?? null;
}

const signedExecutionOf = (body) => ({
  calls: body?.typedData?.message?.Calls ?? null,
  signed: Array.isArray(body?.ownerSignature) && body.ownerSignature.length > 0,
});

async function answerHeld(devTools, watched, { requestId, request }) {
  watched.executed = { ...watched.executed, ...signedExecutionOf(parsed(request.postData)), answered: "held" };
  await devTools.send("Fetch.fulfillRequest", {
    requestId,
    responseCode: 422,
    responseHeaders: [{ name: "content-type", value: "application/json" }],
    body: Buffer.from(JSON.stringify(HELD_REFUSAL)).toString("base64"),
  });
}

function walletOf(reads) {
  const accounts = [...new Set(reads.map(({ account }) => BigInt(account).toString(16)))];
  if (accounts.length !== 1) return { problem: `the wallet page read balances of ${accounts.length} accounts` };
  return {
    address: `0x${accounts[0]}`,
    rpc: reads[0].rpc,
    tokens: [...new Set(reads.map(({ token }) => tokenKey(token)))],
  };
}

async function readChain({ address, rpc, tokens }) {
  const nonce = await chainResult(rpc, "starknet_getNonce", ["latest", address]);
  const balances = {};
  for (const token of tokens) balances[token] = u256Of(await callToken(rpc, token, "balance_of", [address])).toString();
  return { nonce, balances };
}

async function readToken(rpc, address) {
  const symbol = await callToken(rpc, address, "symbol");
  const [decimals] = await callToken(rpc, address, "decimals");
  return { address: tokenKey(address), symbol: textOfSymbol(symbol), decimals: Number(decimals) };
}

const callToken = (rpc, token, entrypoint, calldata = []) =>
  chainResult(rpc, "starknet_call", [
    { contract_address: token, entry_point_selector: hash.getSelectorFromName(entrypoint), calldata },
    "latest",
  ]);

const textOfSymbol = (felts) =>
  felts.length === 1
    ? shortString.decodeShortString(felts[0])
    : byteArray.stringFromByteArray({
        data: felts.slice(1, -2),
        pending_word: felts.at(-2),
        pending_word_len: felts.at(-1),
      });

const u256Of = ([low, high]) => BigInt(low) + (BigInt(high) << 128n);
const tokenKey = (token) => `0x${BigInt(token).toString(16)}`;
const isSelector = (selector, expected) => selector !== undefined && BigInt(selector) === BigInt(expected);

async function chainResult(rpc, method, params) {
  const answer = await nodeRpc(rpc, method, params);
  if (answer.result === undefined) throw new Error(`${method}: ${JSON.stringify(answer.error ?? answer)}`);
  return answer.result;
}

const readHoldings = (browser) =>
  browser.read(`JSON.stringify((() => {
    const rows = [...document.querySelectorAll("[data-wallet-holding]")];
    return rows.length > 0 ? rows.map((row) => ({ token: row.dataset.walletHolding, shown: row.textContent.trim() })) : null;
  })())`);

async function fillTheSend(browser, { token, amount, to }) {
  if (!pressButton(browser, wordAt("WALLET_WORDS.send"))) return { failed: "the wallet offered no Send" };
  if (!(await until(() => chooseToken(browser, token)))) return { failed: `the send offered no ${token}` };
  browser.run(["fill", 'input[placeholder="0x…"]', to]);
  browser.run(["fill", 'input[inputmode="decimal"]', amount]);
  if (!pressButton(browser, wordAt("WALLET_WORDS.review"))) return { failed: "Review stayed disabled" };
  const ready = await until(() => confirmOffered(browser));
  return ready ? {} : { failed: "Confirm with your passkey was never offered", shown: readConfirmStage(browser) };
}

const pressButton = (browser, label) =>
  browser.read(`JSON.stringify((() => {
    const found = [...document.querySelectorAll("button")].filter((button) => button.textContent.trim() === ${JSON.stringify(label)});
    if (found.length !== 1 || found[0].disabled) return false;
    found[0].click();
    return true;
  })())`);

const chooseToken = (browser, symbol) =>
  browser.read(`JSON.stringify((() => {
    const choice = [...document.querySelectorAll("[data-send-tokens] button")].find((button) => button.textContent.trim() === ${JSON.stringify(symbol)});
    if (!choice) return false;
    choice.click();
    return choice.getAttribute("aria-pressed") === "true" || null;
  })())`);

const confirmButton = () =>
  `[...document.querySelectorAll("button")].find((button) => button.textContent.trim() === ${JSON.stringify(wordAt("WALLET_WORDS.confirmPasskey"))} && !button.disabled && button.getAttribute("aria-busy") !== "true")`;

const confirmOffered = (browser) => browser.read(`JSON.stringify(Boolean(${confirmButton()}))`);

const pressConfirm = (browser) => browser.read(`JSON.stringify((${confirmButton()}).click() ?? true)`);

const readConfirmStage = (browser) =>
  browser.read(`JSON.stringify((() => {
    const confirm = [...document.querySelectorAll("button")].find((button) => button.textContent.includes(${JSON.stringify(wordAt("WALLET_WORDS.confirmPasskey"))}));
    const stage = confirm?.parentElement?.parentElement;
    return stage
      ? [...stage.querySelectorAll("p, span")].filter((line) => !line.closest("button")).map((line) => line.textContent.trim()).filter(Boolean)
      : null;
  })())`);

async function heldOutcome(browser, watched) {
  const answered = await until(() => watched.executed?.answered === "held" || null);
  if (!answered) return { notSent: null };
  const notSentLine = identityConstant("identity-failures.ts", "FALLBACK.send");
  const shown = await until(() => {
    const stage = confirmOffered(browser) ? readConfirmStage(browser) : [];
    return stage.includes(notSentLine) ? stage : null;
  });
  return { notSent: shown, provokedErrors: heldRefusalErrors(browser) };
}

const identityConstant = (file, path) => wordAt(path, readFileSync(new URL(file, IDENTITY_MODULES), "utf8"));

const heldRefusalErrors = (browser) =>
  browser
    .run(["console"], { allowFailure: true })
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("[error]") && line.includes(HELD_REFUSAL.message));

async function sentOutcome(browser, watched, wallet) {
  const shownSent = await until(
    () =>
      browser.read(
        `JSON.stringify(document.body.innerText.includes(${JSON.stringify(wordAt("WALLET_WORDS.sent"))}) || null)`,
      ),
    LANDING_WAIT_MS,
  );
  const hash = await until(() => watched.transactionHash);
  const receipt = hash ? await landedReceipt(wallet.rpc, hash) : null;
  return { shownSent: Boolean(shownSent), hash, voyager: hash && `${VOYAGER_TX}${hash}`, receipt };
}

async function landedReceipt(rpc, hash) {
  const receipt = await readUntil(
    async () => (await nodeRpc(rpc, "starknet_getTransactionReceipt", [hash])).result ?? null,
    (read) => read?.finality_status === "ACCEPTED_ON_L2",
    LANDING_WAIT_MS,
    { everyMs: POLL_MS * 5, pause: sleep },
  );
  return (
    receipt && {
      execution: receipt.execution_status,
      finality: receipt.finality_status,
      fee: receipt.actual_fee,
      block: receipt.block_number,
    }
  );
}

const readKeptUncertain = (browser, address) =>
  browser.read(`JSON.stringify((() => {
    const kept = JSON.parse(localStorage.getItem(${JSON.stringify(identityConstant("uncertain-sends.ts", "KEY"))}) ?? "[]");
    return kept.filter((send) => BigInt(send.owner) === BigInt(${JSON.stringify(address)})).map(({ via, hash, at }) => ({ via, hash, at }));
  })())`);

function judgeHeldSend(played) {
  if (played.failed) return failed(played.failed, played);
  if (!played.executed?.signed) return failed("the send left without the passkey's signature", played);
  if (played.executed.answered !== "held") return failed("the signed send was not held", played);
  const wrong = wrongTransfer(played);
  if (wrong) return failed(wrong, played);
  if (!played.notSent) return failed("the page never showed the send as not sent", played);
  if (played.keptUncertain.length > 0) return failed("the page kept the held send to send again", played);
  if (played.after.nonce !== played.before.nonce) return failed("the wallet's nonce moved", played);
  if (JSON.stringify(played.after.balances) !== JSON.stringify(played.before.balances))
    return failed("a balance moved", played);
  return completed(played);
}

function judgeSentSend(played) {
  if (played.failed) return failed(played.failed, played);
  if (!played.hash) return blocked("the send returned no transaction", played);
  if (played.receipt?.execution !== "SUCCEEDED") return failed("the send did not succeed on chain", played);
  if (!played.shownSent) return failed("the page never said Sent", played);
  const wrong = wrongTransfer(played) ?? wrongSpend(played);
  if (wrong) return failed(wrong, played);
  return completed(played);
}

function wrongTransfer({ send, executed, token }) {
  const calls = executed?.calls ?? [];
  if (calls.length !== 1) return `the passkey signed ${calls.length} calls, not one transfer`;
  const [{ Selector, Calldata }] = calls;
  if (!isSelector(Selector, TRANSFER) || Calldata?.length !== 3) return "the signed call is not a transfer";
  if (!token.symbol.toLowerCase().includes(send.token.toLowerCase()))
    return `the signed transfer moves ${token.symbol}, not ${send.token}`;
  const [to, ...amount] = Calldata;
  if (BigInt(to) !== BigInt(send.to)) return "the signed transfer goes to another address";
  if (u256Of(amount) !== unitsOf(send.amount, token.decimals))
    return `the signed transfer moves ${u256Of(amount)} units, not ${send.amount} ${send.token}`;
  return null;
}

function wrongSpend({ send, token, before, after }) {
  if (before.balances[token.address] === undefined) return `the wallet page never read its ${token.symbol}`;
  const spent = BigInt(before.balances[token.address]) - BigInt(after.balances[token.address]);
  const expected = unitsOf(send.amount, token.decimals);
  return spent === expected ? null : `the wallet's ${token.symbol} fell by ${spent} units, not ${expected}`;
}

const unitsOf = (amount, decimals) => {
  const [whole, fraction = ""] = amount.split(".");
  return BigInt(whole + fraction.padEnd(decimals, "0"));
};

async function until(read, timeoutMs = WAIT_MS) {
  return (await readUntil(read, Boolean, timeoutMs, { everyMs: POLL_MS, pause: sleep })) || null;
}

function parsed(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
