import { expect, it, vi } from "vitest";
import { creditIdOf } from "@realms-world/identity/account";
import {
  EVM_NATIVE_TOKEN,
  evmPaymentRail,
  layerswapSourcesOf,
  MAINNET_TOKENS,
  TRANSFER_SELECTOR,
  type PaymentReceipt,
} from "@realms-world/chain";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";

import type { IdentityAuth } from "./auth";
import type { FragmentCredit } from "./fragment-credit";
import {
  handleExternalPay,
  handleExternalQuoteStatus,
  handleExternalQuote,
  handleWalletSources,
  settleExternalPayments,
  type ExternalPaymentWorld,
} from "./external-payments";
import { handleLayerswapAuthorize, handleLayerswapWebhook } from "./layerswap-payments";
import { isSvixSigned } from "./webhook-signatures";
import {
  EVM_MIN_CONFIRMATIONS,
  evmQuoteCalldataSuffix,
  isEvmTransactionClaimable,
  readEvmTransfer,
  type EvmTransferVerification,
} from "./evm-payments";
import { handleShopRefunded, handleShopRefunds } from "./fragment-payments";
import recordedNetworks from "./fixtures/layerswap-networks.json";
import recordedSwaps from "./fixtures/layerswap-swaps.json";
import { handleAccountHistory, type AccountHistory } from "./account-history";
import { createTestD1 } from "../../../packages/value-ledger/test-support/d1";
import { seedSettledFragments } from "./fixtures/settled-fragments";
import { migrationStatements } from "./workerd-harness";
import { giftLine } from "@realms-world/identity";

const OWNER = "0xa1";
const OTHER = "0xb2";
const NOW = 1_000_000;
const deliveredFragments = (fragments: number, line: unknown = expect.stringMatching(/^gift-\d+-[0-9a-f]{24}$/)) => ({
  state: "delivered",
  fragments,
  giftLine: line,
  stages: { confirmedAt: expect.any(Number), creditedAt: expect.any(Number) },
});
const paidLine = (receipt: string) => giftLine(7, creditIdOf(receipt));
const EVM_RAIL = { ...evmPaymentRail("production")!, rpcUrl: "https://eth.example" };
const EVM_LORDS = EVM_RAIL.tokens.find((token) => token.key === "lords")!.address;
const ETHEREUM_USDC = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
const WEI_PER_LORDS = 10n ** 18n;
const LORDS_PER_DOLLAR = 50n;
const lordsFor = (cents: number) => (BigInt(cents) * LORDS_PER_DOLLAR * WEI_PER_LORDS) / 100n;
const EVM_HASH = `0x${"cd".repeat(32)}`;
const OTHER_HASH = `0x${"ce".repeat(32)}`;
const LAYERSWAP_KEY = "ls-key";
const SHOP_RECEIVER = "0x5e1";
const EVM_WALLET = "0x000000000000000000000000000000000000dEaD";
const SOL_WALLET = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
const SVIX_SECRET = "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw";

const signedIn = (realmsId: string) =>
  ({ api: { getSession: async () => ({ user: { realmsId } }) } }) as unknown as IdentityAuth;

const ourNodeOf = (network: string) => `https://${network.toLowerCase()}.our-nodes.test`;

const harness = async (
  options: {
    evmEnabled?: boolean;
    layerswap?: typeof fetch;
  } = {},
) => {
  const db = createTestD1();
  await db.batch(migrationStatements().map((sql) => db.prepare(sql)));
  for (const realmsId of [OWNER, OTHER]) {
    await db
      .prepare(
        `INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt", "realmsId")
         VALUES (?1, ?1, ?1 || '@realms.test', 1, 1, 1, ?1)`,
      )
      .bind(realmsId)
      .run();
  }
  const prices = { lordsPerDollar: LORDS_PER_DOLLAR };
  const evmAnswers = new Map<string, EvmTransferVerification>();
  const credits: FragmentCredit[] = [];
  const starknetReceipts = new Map<string, { receipt: PaymentReceipt; timestamp: number }>();
  const recentPaid: string[] = [];
  const namedBy = new Map<string, string>();
  let relayUp = true;
  const world: ExternalPaymentWorld = {
    db,
    access: async () => true,
    readEntitlements: async () => ({ sealHeld: false, claimedPacks: new Set() }),
    evm: options.evmEnabled === false ? null : EVM_RAIL,
    layerswap: options.layerswap
      ? {
          apiKey: LAYERSWAP_KEY,
          receiver: SHOP_RECEIVER,
          webhookSecret: SVIX_SECRET,
          evmNodeUrlOf: ourNodeOf,
          fetch: options.layerswap,
        }
      : null,
    readReceipt: async (transactionHash) => starknetReceipts.get(transactionHash) ?? null,
    verifyEvm: async ({ txHash }) => evmAnswers.get(txHash) ?? { status: "pending" },
    isEvmClaimable: async () => true,
    readRecentTreasuryPayments: async () => ({ payments: recentPaid, through: null }),
    readQuoteNamer: async (txHash) => (quote) => namedBy.get(txHash) === quote.id,
    readLordsQuote: async (cents) => (BigInt(cents) * prices.lordsPerDollar * WEI_PER_LORDS) / 100n,
    creditFragments: async (credit) => {
      if (!relayUp) return new Response(null, { status: 503 });
      credits.push(credit);
      return Response.json({ id: "0x1" });
    },
    now: () => NOW,
  };
  const quote = async (body: Record<string, unknown>, realmsId = OWNER) => {
    const response = await handleExternalQuote(
      new Request("https://realms.test/api/shop/external/quote", {
        method: "POST",
        body: JSON.stringify({ token: "lords", ...body }),
      }),
      signedIn(realmsId),
      world,
    );
    return [response.status, await response.json()] as [number, Record<string, unknown>];
  };
  const sources = async (body: Record<string, unknown>) => {
    const response = await handleWalletSources(
      new Request("https://realms.test/api/shop/external/sources", { method: "POST", body: JSON.stringify(body) }),
      signedIn(OWNER),
      world,
    );
    return [response.status, await response.json()] as [number, Record<string, unknown>];
  };
  const pay = async (quoteId: string, txHash: string, realmsId = OWNER) => {
    const response = await handleExternalPay(
      new Request("https://realms.test/api/shop/external/pay", {
        method: "POST",
        body: JSON.stringify({ quoteId, txHash }),
      }),
      signedIn(realmsId),
      world,
    );
    return [response.status, await response.json()] as [number, Record<string, unknown>];
  };
  const status = async (txHash: string, realmsId = OWNER) => {
    const paid = await db
      .prepare(`SELECT "id" FROM "external_payment_quotes" WHERE "tx_hash" = ?`)
      .bind(txHash)
      .first<{ id: string }>();
    const response = await handleExternalQuoteStatus(
      new Request(`https://realms.test/api/shop/external/quote/${paid?.id}`),
      signedIn(realmsId),
      world,
    );
    return [response.status, await response.json()] as [number, Record<string, unknown>];
  };
  return {
    world,
    starknetReceipts,
    prices,
    credits,
    evmAnswers,
    recentPaid,
    namedBy,
    quote,
    sources,
    pay,
    status,
    relay: (up: boolean) => {
      relayUp = up;
    },
  };
};

it("refuses Base (8453), Arbitrum (42161), Sepolia and a disabled rail on an Ethereum quote", async () => {
  const { quote } = await harness();
  for (const networkChainId of [8453, 42161, 11155111])
    expect(await quote({ chain: "0x1", game: 7, fragments: 500, rail: "evm", networkChainId })).toEqual([
      400,
      { error: "unsupported_chain" },
    ]);
  const disabled = await harness({ evmEnabled: false });
  expect(await disabled.quote({ chain: "0x1", game: 7, fragments: 500, rail: "evm" })).toEqual([
    503,
    { error: "rail_disabled" },
  ]);
});

it("refuses a Solana quote and a token other than LORDS, Layerswap carrying every other wallet coin", async () => {
  const { quote } = await harness();
  expect(await quote({ chain: "0x1", game: 7, fragments: 500, rail: "solana" })).toEqual([
    400,
    { error: "invalid_quote_request" },
  ]);
  for (const token of ["usdc", "eth"])
    expect(await quote({ chain: "0x1", game: 7, fragments: 500, rail: "evm", token })).toEqual([
      400,
      { error: "unsupported_token" },
    ]);
});

it("quotes, settles, and idempotently credits Ethereum LORDS with receipt evm:1:<txHash> and no 5% split", async () => {
  const { quote, pay, status, evmAnswers, credits, relay, world } = await harness();
  const [qStatus, qBody] = await quote({ chain: "0x1", game: 7, fragments: 1_000, rail: "evm", networkChainId: 1 });
  expect(qStatus).toBe(200);
  const offer = qBody.quote as { id: string; units: string; treasury: string; token: string; chainId: number };
  expect(offer).toMatchObject({
    rail: "evm",
    chainId: 1,
    token: EVM_LORDS,
    treasury: EVM_RAIL.treasury,
    units: lordsFor(1_000).toString(),
    memo: evmQuoteCalldataSuffix(offer.id),
  });
  expect(await pay(offer.id, EVM_HASH)).toEqual([202, { state: "delivering" }]);
  evmAnswers.set(EVM_HASH, {
    status: "confirmed",
    payer: "0x1111111111111111111111111111111111111111",
    paidUnits: lordsFor(1_000),
    timestamp: NOW + 10,
  });
  relay(false);
  await settleExternalPayments(world);
  expect(await status(EVM_HASH)).toEqual([202, { state: "delivering", fragments: 1_000 }]);
  relay(true);
  await settleExternalPayments(world);
  await settleExternalPayments(world);
  expect(await status(EVM_HASH)).toEqual([200, deliveredFragments(1_000, paidLine(`evm:1:${EVM_HASH}`))]);
  expect(await pay(offer.id, EVM_HASH.toUpperCase().replace("0X", "0x"))).toEqual([200, deliveredFragments(1_000)]);
  expect(credits).toEqual([{ chainId: "0x1", gameId: 7, realmsId: OWNER, id: `evm:1:${EVM_HASH}`, amount: 1_000 }]);
});

it("lists unfulfilled Ethereum payments in operator refunds and clears them once refunded", async () => {
  const { world, quote, pay, evmAnswers } = await harness();
  const [, qBody] = await quote({ chain: "0x1", game: 7, fragments: 500, rail: "evm" });
  const offer = qBody.quote as { id: string; expiresAt: number };
  evmAnswers.set(EVM_HASH, {
    status: "confirmed",
    payer: "0x1111111111111111111111111111111111111111",
    paidUnits: lordsFor(400),
    timestamp: NOW + 10,
  });
  expect(await pay(offer.id, EVM_HASH)).toEqual([
    409,
    { error: "refund_due", refund: { token: EVM_LORDS, wei: lordsFor(400).toString() } },
  ]);
  const listed = (await (await handleShopRefunds(world.db)).json()) as {
    refunds: { rail: string; transactionHash: string; reason: string; wei: string }[];
  };
  expect(listed.refunds).toEqual([
    expect.objectContaining({
      rail: "evm",
      transactionHash: EVM_HASH,
      reason: "unfulfilled_underpaid",
      wei: lordsFor(400).toString(),
    }),
  ]);
  const refundSig = `0x${"ef".repeat(32)}`;
  const recorded = await handleShopRefunded(
    new Request("https://realms.test/api/operator/shop/refunds", {
      method: "POST",
      body: JSON.stringify({ transactionHash: EVM_HASH, refundTransaction: refundSig }),
    }),
    world.db,
  );
  expect(recorded.status).toBe(200);
  expect(((await (await handleShopRefunds(world.db)).json()) as { refunds: unknown[] }).refunds).toEqual([]);
});

it("rejects custom Fragment amounts outside the catalog bundles", async () => {
  const { quote } = await harness();
  expect(await quote({ chain: "0x1", game: 7, fragments: 250, rail: "evm" })).toEqual([
    400,
    { error: "invalid_fragments" },
  ]);
});

it("excludes unfulfilled external receipts and abandoned Stripe intents from daily-cap settlement", async () => {
  const { world, quote, pay, evmAnswers, credits } = await harness();
  await seedSettledFragments(world.db, OWNER, 9_000, NOW);
  const [, underpaidQuote] = await quote({ chain: "0x1", game: 7, fragments: 1_000, rail: "evm" });
  const underpaidHash = `0x${"11".repeat(32)}`;
  evmAnswers.set(underpaidHash, {
    status: "confirmed",
    payer: "0x1111111111111111111111111111111111111111",
    paidUnits: lordsFor(100),
    timestamp: NOW + 10,
  });
  expect((await pay((underpaidQuote.quote as { id: string }).id, underpaidHash))[0]).toBe(409);

  const [, validQuote] = await quote({ chain: "0x1", game: 7, fragments: 1_000, rail: "evm" });
  await world.db
    .prepare(
      `INSERT INTO "stripe_payment_intents" ("intent_id", "owner", "chain_id", "game_id", "fragments", "cents", "status", "created_at")
       VALUES ('pi_abandoned', ?1, '0x1', 7, 1_000, 1_000, 'created', ?2)`,
    )
    .bind(OWNER, NOW + 30)
    .run();
  expect((await quote({ chain: "0x1", game: 7, fragments: 1_000, rail: "evm" }))[0]).toBe(429);
  evmAnswers.set(EVM_HASH, {
    status: "confirmed",
    payer: "0x1111111111111111111111111111111111111111",
    paidUnits: lordsFor(1_000),
    timestamp: NOW + 60,
  });
  expect(await pay((validQuote.quote as { id: string }).id, EVM_HASH)).toEqual([200, deliveredFragments(1_000)]);
  expect(credits).toEqual([{ chainId: "0x1", gameId: 7, realmsId: OWNER, id: `evm:1:${EVM_HASH}`, amount: 1_000 }]);
});

it("accepts a mined EVM transfer with fewer than 12 confirmations after quote expiry instead of returning 410", async () => {
  const { world, quote, pay, status, evmAnswers, credits } = await harness();
  const [, qBody] = await quote({ chain: "0x1", game: 7, fragments: 500, rail: "evm" });
  const offer = qBody.quote as { id: string; expiresAt: number };
  world.now = () => offer.expiresAt + 60;
  evmAnswers.set(EVM_HASH, { status: "confirming" });

  expect(await pay(offer.id, EVM_HASH)).toEqual([202, { state: "delivering" }]);

  evmAnswers.set(EVM_HASH, {
    status: "confirmed",
    payer: "0x1111111111111111111111111111111111111111",
    paidUnits: lordsFor(500),
    timestamp: offer.expiresAt - 10,
  });
  await settleExternalPayments(world);
  expect(await status(EVM_HASH)).toEqual([200, deliveredFragments(500)]);
  expect(credits).toEqual([{ chainId: "0x1", gameId: 7, realmsId: OWNER, id: `evm:1:${EVM_HASH}`, amount: 500 }]);
});

it("preserves Safe/AA unquoted USDC transfers for operator refund without wiping tx_hash or crediting", async () => {
  const { world, quote, pay, status, evmAnswers, credits } = await harness();
  const [, qBody] = await quote({ chain: "0x1", game: 7, fragments: 500, rail: "evm" });
  const offer = qBody.quote as { id: string };
  const safeAddress = "0x3333333333333333333333333333333333333333";
  evmAnswers.set(EVM_HASH, {
    status: "unquoted",
    payer: safeAddress,
    paidUnits: lordsFor(500),
    timestamp: NOW + 15,
  });

  expect(await pay(offer.id, EVM_HASH)).toEqual([
    409,
    { error: "refund_due", refund: { token: EVM_LORDS, wei: lordsFor(500).toString() } },
  ]);
  expect(await status(EVM_HASH)).toEqual([
    409,
    { error: "refund_due", refund: { token: EVM_LORDS, wei: lordsFor(500).toString() } },
  ]);
  expect(credits).toEqual([]);
  const listed = (await (await handleShopRefunds(world.db)).json()) as {
    refunds: unknown[];
    reviews: { rail: string; transactionHash: string; reason: string; payer: string; wei: string }[];
  };
  expect(listed.refunds).toEqual([]);
  expect(listed.reviews).toEqual([
    expect.objectContaining({
      rail: "evm",
      transactionHash: EVM_HASH,
      reason: "unfulfilled_unquoted",
      payer: safeAddress,
      wei: lordsFor(500).toString(),
    }),
  ]);
});

it("keeps for review an unquoted transfer a multisig landed after its quote expired, within the hour", async () => {
  const { world, quote, pay, evmAnswers, credits } = await harness();
  const [, qBody] = await quote({ chain: "0x1", game: 7, fragments: 500, rail: "evm" });
  const offer = qBody.quote as { id: string; expiresAt: number };
  world.now = () => offer.expiresAt + 300;
  evmAnswers.set(EVM_HASH, {
    status: "unquoted",
    payer: "0x3333333333333333333333333333333333333333",
    paidUnits: lordsFor(500),
    timestamp: offer.expiresAt + 120,
  });
  expect(await pay(offer.id, EVM_HASH)).toEqual([
    409,
    { error: "refund_due", refund: { token: EVM_LORDS, wei: lordsFor(500).toString() } },
  ]);
  expect(credits).toEqual([]);
  const listed = (await (await handleShopRefunds(world.db)).json()) as { refunds: unknown[]; reviews: unknown[] };
  expect([listed.refunds.length, listed.reviews.length]).toEqual([0, 1]);
});

const keepRetiredRailPayments = (db: D1Database) =>
  db.batch(
    readFileSync(new URL("../migrations/0083_keep_retired_rail_payments.sql", import.meta.url), "utf8")
      .split(";")
      .map((statement) => statement.trim())
      .filter(Boolean)
      .map((statement) => db.prepare(statement)),
  );

it("keeps a Solana or ETH payment reported before those rails closed for the operator, who refunds it by its own signature", async () => {
  const { world, quote } = await harness();
  const offerOn = async () =>
    (await quote({ chain: "0x1", game: 7, fragments: 500, rail: "evm" }))[1].quote as { id: string };
  const [solana, eth] = [await offerOn(), await offerOn()];
  const solanaSignature = "5VERv8NMvzbJMEkV8xnrLkEaWRtSz9CosKDYjCJjBRnbJLgp8uirBgmQpjKhoR4tjF3ZpRzrFmBV6UjKdiSZkQUW";
  const reported = (id: string, rail: string, token: string, txHash: string, receipt: string) =>
    world.db
      .prepare(
        `UPDATE "external_payment_quotes" SET "rail" = ?, "token" = ?, "tx_hash" = ?, "receipt" = ? WHERE "id" = ?`,
      )
      .bind(rail, token, txHash, receipt, id)
      .run();
  await reported(solana.id, "solana", MAINNET_TOKENS.usdc.address, solanaSignature, `sol:${solanaSignature}`);
  await reported(eth.id, "evm", EVM_NATIVE_TOKEN, EVM_HASH, `evm:1:${EVM_HASH}`);

  await keepRetiredRailPayments(world.db);
  await keepRetiredRailPayments(world.db);

  const reviews = async () =>
    ((await (await handleShopRefunds(world.db)).json()) as { reviews: Record<string, unknown>[] }).reviews
      .map(({ rail, transactionHash, owner }) => [rail, transactionHash, owner])
      .sort();
  expect(await reviews()).toEqual([
    ["evm", EVM_HASH, OWNER],
    ["solana", solanaSignature, OWNER],
  ]);
  expect(await quoteStatusOf(world, eth.id)).toEqual([409, { error: "payment_refused" }]);
  const operatorPost = async (body: Record<string, string>) =>
    (
      await handleShopRefunded(
        new Request("https://realms.test/api/operator/shop/refunds", { method: "POST", body: JSON.stringify(body) }),
        world.db,
      )
    ).status;
  const refundSignature = `4${solanaSignature.slice(1)}`;
  expect(await operatorPost({ close: solanaSignature })).toBe(200);
  expect(await operatorPost({ transactionHash: solanaSignature, refundTransaction: refundSignature })).toBe(200);
  expect(await reviews()).toEqual([["evm", EVM_HASH, OWNER]]);
});

it("finds a USDC payment on a quote opened before USDC closed by reading the token the quote names, and keeps it for the operator to refund", async () => {
  const { world, quote, evmAnswers, recentPaid, namedBy, credits } = await harness();
  const offer = (await quote({ chain: "0x1", game: 7, fragments: 500, rail: "evm" }))[1].quote as {
    id: string;
    units: string;
  };
  await world.db
    .prepare(`UPDATE "external_payment_quotes" SET "token" = ? WHERE "id" = ?`)
    .bind(ETHEREUM_USDC, offer.id)
    .run();
  const scanned: (readonly string[])[] = [];
  world.readRecentTreasuryPayments = async (_after, tokens) => {
    scanned.push(tokens);
    return { payments: recentPaid, through: null };
  };
  recentPaid.push(EVM_HASH);
  namedBy.set(EVM_HASH, offer.id);
  evmAnswers.set(EVM_HASH, {
    status: "confirmed",
    payer: "0x1111111111111111111111111111111111111111",
    paidUnits: BigInt(offer.units),
    timestamp: NOW + 10,
  });

  await settleExternalPayments(world);
  await settleExternalPayments(world);

  expect(scanned[0]).toEqual([ETHEREUM_USDC]);
  expect(credits).toEqual([]);
  const reviews = ((await (await handleShopRefunds(world.db)).json()) as { reviews: Record<string, unknown>[] })
    .reviews;
  expect(reviews.map(({ rail, transactionHash, owner }) => [rail, transactionHash, owner])).toEqual([
    ["evm", EVM_HASH, OWNER],
  ]);
});

it("refuses an unquoted transfer made outside its quote's window, keeps it for review, and takes the right one", async () => {
  const { world, quote, pay, evmAnswers, credits } = await harness();
  const [, qBody] = await quote({ chain: "0x1", game: 7, fragments: 500, rail: "evm" });
  const offer = qBody.quote as { id: string };
  evmAnswers.set(EVM_HASH, {
    status: "unquoted",
    payer: "0x3333333333333333333333333333333333333333",
    paidUnits: lordsFor(500),
    timestamp: NOW - 86_400,
  });
  expect(await pay(offer.id, EVM_HASH)).toEqual([409, { error: "payment_refused" }]);
  expect(credits).toEqual([]);
  const kept = { payer: null, token: null, wei: null, owner: OWNER, receivedAt: NOW, reason: "refused" };
  expect(await (await handleShopRefunds(world.db)).json()).toEqual({
    refunds: [],
    reviews: [{ ...kept, rail: "evm", transactionHash: EVM_HASH }],
  });
  const right = `0x${"c".repeat(64)}`;
  evmAnswers.set(right, {
    status: "confirmed",
    payer: "0x3333333333333333333333333333333333333333",
    paidUnits: lordsFor(500),
    timestamp: NOW + 10,
  });
  expect(await pay(offer.id, right)).toEqual([200, deliveredFragments(500)]);
  expect(credits.map(({ id }) => id)).toEqual([`evm:1:${right}`]);
});

it("keeps a succeeded transaction it cannot match to its quote for review, and nothing of one that reverted or has nothing to do with the treasury", async () => {
  const { world, quote, pay, evmAnswers, credits } = await harness();
  const offerOn = async () =>
    (await quote({ chain: "0x1", game: 7, fragments: 500, rail: "evm" }))[1].quote as { id: string };
  const [evm, reverted, unrelated, other] = [await offerOn(), await offerOn(), await offerOn(), await offerOn()];
  const unrelatedHash = `0x${"e".repeat(64)}`;
  const revertedHash = `0x${"d".repeat(64)}`;
  evmAnswers.set(EVM_HASH, { status: "unmatched" });
  evmAnswers.set(revertedHash, { status: "reverted" });
  evmAnswers.set(unrelatedHash, { status: "unrelated" });
  evmAnswers.set(OTHER_HASH, { status: "unmatched" });
  for (const [offer, hash] of [
    [evm, EVM_HASH],
    [reverted, revertedHash],
    [unrelated, unrelatedHash],
    [other, OTHER_HASH],
  ] as const)
    expect(await pay(offer.id, hash)).toEqual([409, { error: "payment_refused" }]);
  const { reviews } = (await (await handleShopRefunds(world.db)).json()) as { reviews: Record<string, unknown>[] };
  expect(reviews.map(({ rail, transactionHash }) => [rail, transactionHash])).toEqual([
    ["evm", EVM_HASH],
    ["evm", OTHER_HASH],
  ]);
  const operatorPost = async (body: Record<string, string>) =>
    (
      await handleShopRefunded(
        new Request("https://realms.test/api/operator/shop/refunds", { method: "POST", body: JSON.stringify(body) }),
        world.db,
      )
    ).status;
  const refund = { transactionHash: OTHER_HASH, refundTransaction: OTHER_HASH };
  expect(await operatorPost(refund)).toBe(409);
  expect(await operatorPost({ close: OTHER_HASH })).toBe(200);
  expect(await operatorPost(refund)).toBe(200);
  evmAnswers.set(OTHER_HASH, { status: "confirmed", payer: "payer", paidUnits: lordsFor(500), timestamp: NOW + 10 });
  expect(await pay(other.id, OTHER_HASH)).toEqual([
    409,
    { error: "refund_due", refund: { token: EVM_LORDS, wei: null } },
  ]);
  expect(await operatorPost({ close: EVM_HASH })).toBe(200);
  const evmRefund = `0x00${"f".repeat(62)}`;
  expect(await operatorPost({ transactionHash: EVM_HASH, refundTransaction: "0xf" })).toBe(400);
  expect(await operatorPost({ transactionHash: EVM_HASH, refundTransaction: evmRefund })).toBe(200);
  expect(
    (
      await world.db
        .prepare(`SELECT "receipt", "refund_transaction" AS "refund" FROM "store_receipts" ORDER BY "receipt"`)
        .all()
    ).results,
  ).toEqual([
    { receipt: `evm:1:${EVM_HASH}`, refund: evmRefund },
    { receipt: `evm:1:${OTHER_HASH}`, refund: OTHER_HASH },
  ]);
  evmAnswers.set(EVM_HASH, { status: "confirmed", payer: "payer", paidUnits: lordsFor(500), timestamp: NOW + 10 });
  expect(await pay(evm.id, EVM_HASH)).toEqual([409, { error: "refund_due", refund: { token: EVM_LORDS, wei: null } }]);
  expect(credits).toEqual([]);
});

it("refuses to close or refund a kept payment its own quote claimed first", async () => {
  const { world, quote, pay, evmAnswers, credits } = await harness();
  const operatorPost = async (body: Record<string, string>) => {
    const response = await handleShopRefunded(
      new Request("https://realms.test/api/operator/shop/refunds", { method: "POST", body: JSON.stringify(body) }),
      world.db,
    );
    return [response.status, await response.json()];
  };
  for (const { hash, game } of [
    { hash: EVM_HASH, game: 7 },
    { hash: OTHER_HASH, game: 8 },
  ]) {
    const [, body] = await quote({ chain: "0x1", game, fragments: 500, rail: "evm" });
    const offer = body.quote as { id: string };
    evmAnswers.set(hash, { status: "unmatched" });
    expect(await pay(offer.id, hash)).toEqual([409, { error: "payment_refused" }]);
    evmAnswers.set(hash, { status: "confirmed", payer: "payer", paidUnits: lordsFor(500), timestamp: NOW + 10 });
    expect(await pay(offer.id, hash)).toEqual([200, deliveredFragments(500)]);
    const delivered = [409, { error: "payment_settled", outcome: "fragments" }];
    expect(await operatorPost({ close: hash })).toEqual(delivered);
    expect(await operatorPost({ transactionHash: hash, refundTransaction: hash })).toEqual(delivered);
  }
  expect(credits).toHaveLength(2);
  expect(await (await handleShopRefunds(world.db)).json()).toEqual({ refunds: [], reviews: [] });
});

it("lists only the refused payment when a stale read of it frees a quote of the later payment it delivered", async () => {
  const { world, quote, pay, evmAnswers, credits } = await harness();
  const [, body] = await quote({ chain: "0x1", game: 7, fragments: 500, rail: "evm" });
  const offer = body.quote as { id: string };
  const later = `0x${"c".repeat(64)}`;
  evmAnswers.set(EVM_HASH, { status: "confirming" });
  expect(await pay(offer.id, EVM_HASH)).toEqual([202, { state: "delivering" }]);
  const verify = world.verifyEvm!;
  world.verifyEvm = async (options) => {
    world.verifyEvm = verify;
    evmAnswers.set(EVM_HASH, { status: "unmatched" });
    evmAnswers.set(later, { status: "confirmed", payer: "payer", paidUnits: lordsFor(500), timestamp: NOW + 10 });
    expect(await pay(offer.id, EVM_HASH)).toEqual([409, { error: "payment_refused" }]);
    expect(await pay(offer.id, later)).toEqual([200, deliveredFragments(500)]);
    return verify(options);
  };
  await settleExternalPayments(world);
  expect(credits.map(({ id }) => id)).toEqual([`evm:1:${later}`]);
  const { refunds, reviews } = (await (await handleShopRefunds(world.db)).json()) as Record<
    "refunds" | "reviews",
    Record<string, unknown>[]
  >;
  expect([refunds, reviews.map(({ transactionHash }) => transactionHash)]).toEqual([[], [EVM_HASH]]);
});

it("never drops a claimed payment its chain is still confirming, however late", async () => {
  const { world, quote, pay, evmAnswers } = await harness();
  const [, body] = await quote({ chain: "0x1", game: 7, fragments: 500, rail: "evm" });
  const offer = body.quote as { id: string; expiresAt: number };
  evmAnswers.set(EVM_HASH, { status: "confirming" });
  world.now = () => offer.expiresAt + 3_601;
  expect(await pay(offer.id, EVM_HASH)).toEqual([202, { state: "delivering" }]);
  await settleExternalPayments(world);
  evmAnswers.set(EVM_HASH, {
    status: "unquoted",
    payer: "0x1111111111111111111111111111111111111111",
    paidUnits: lordsFor(500),
    timestamp: offer.expiresAt + 3_601,
  });
  await settleExternalPayments(world);
  const { reviews } = (await (await handleShopRefunds(world.db)).json()) as { reviews: Record<string, unknown>[] };
  expect(reviews.map(({ rail, transactionHash }) => [rail, transactionHash])).toEqual([["evm", EVM_HASH]]);
});

it("claims no transaction the chain has not shown, and says its quote expired only once the hour a payment may still land in has passed", async () => {
  const { world, quote, pay, status } = await harness();
  const [, evmBody] = await quote({ chain: "0x1", game: 7, fragments: 500, rail: "evm" });
  const evmOffer = evmBody.quote as { id: string; expiresAt: number };
  world.isEvmClaimable = async () => false;
  expect(await pay(evmOffer.id, EVM_HASH)).toEqual([202, { state: "delivering" }]);
  expect(await status(EVM_HASH)).toEqual([404, { error: "unknown_quote" }]);
  world.now = () => evmOffer.expiresAt + 1;
  expect(await pay(evmOffer.id, EVM_HASH)).toEqual([202, { state: "delivering" }]);
  world.now = () => evmOffer.expiresAt + 3_601;
  expect(await pay(evmOffer.id, EVM_HASH)).toEqual([410, { error: "quote_expired" }]);
});

it("never says a quote expired while its chain cannot be read, and takes the payment once it can", async () => {
  const { world, quote, pay, evmAnswers, credits } = await harness();
  const [, body] = await quote({ chain: "0x1", game: 7, fragments: 500, rail: "evm" });
  const evm = body.quote as { id: string; expiresAt: number };
  const evmRail = world.evm;
  world.now = () => evm.expiresAt + 1;
  world.isEvmClaimable = async () => {
    throw new Error("evm_rpc_http_503");
  };
  expect(await pay(evm.id, EVM_HASH)).toEqual([202, { state: "delivering" }]);
  world.evm = null;
  expect(await pay(evm.id, EVM_HASH)).toEqual([202, { state: "delivering" }]);

  world.evm = evmRail;
  world.isEvmClaimable = async () => true;
  evmAnswers.set(EVM_HASH, {
    status: "confirmed",
    payer: "0x1111111111111111111111111111111111111111",
    paidUnits: lordsFor(500),
    timestamp: evm.expiresAt,
  });
  expect(await pay(evm.id, EVM_HASH)).toEqual([200, deliveredFragments(500)]);
  expect(credits.map(({ id }) => id)).toEqual([`evm:1:${EVM_HASH}`]);
});

it("keeps for review a claimed payment its chain never showed within the hour, and still credits it if it lands in time", async () => {
  const { world, quote, pay, evmAnswers, credits } = await harness();
  const [, body] = await quote({ chain: "0x1", game: 7, fragments: 500, rail: "evm" });
  const offer = body.quote as { id: string; expiresAt: number };
  expect(await pay(offer.id, EVM_HASH)).toEqual([202, { state: "delivering" }]);
  const reviewed = async () =>
    ((await (await handleShopRefunds(world.db)).json()) as { reviews: Record<string, unknown>[] }).reviews.map(
      ({ rail, transactionHash, reason }) => [rail, transactionHash, reason],
    );
  world.now = () => offer.expiresAt + 3_600;
  await settleExternalPayments(world);
  expect(await reviewed()).toEqual([]);
  world.now = () => offer.expiresAt + 3_601;
  await settleExternalPayments(world);
  await settleExternalPayments(world);
  expect(await reviewed()).toEqual([["evm", EVM_HASH, "refused"]]);
  expect(credits).toEqual([]);

  evmAnswers.set(EVM_HASH, {
    status: "confirmed",
    payer: "0x1111111111111111111111111111111111111111",
    paidUnits: lordsFor(500),
    timestamp: offer.expiresAt,
  });
  expect(await pay(offer.id, EVM_HASH)).toEqual([200, deliveredFragments(500)]);
  expect(await reviewed()).toEqual([]);
});

it("enforces the daily Fragment cap atomically when two external settlements race", async () => {
  const { world, quote, pay, evmAnswers, credits } = await harness();
  await seedSettledFragments(world.db, OWNER, 9_000, NOW);
  const [, q1] = await quote({ chain: "0x1", game: 7, fragments: 1_000, rail: "evm" });
  const [, q2] = await quote({ chain: "0x1", game: 8, fragments: 1_000, rail: "evm" });
  const hash1 = `0x${"aa".repeat(32)}`;
  const hash2 = `0x${"bb".repeat(32)}`;
  evmAnswers.set(hash1, {
    status: "confirmed",
    payer: "0x1111111111111111111111111111111111111111",
    paidUnits: lordsFor(1_000),
    timestamp: NOW + 5,
  });
  evmAnswers.set(hash2, {
    status: "confirmed",
    payer: "0x1111111111111111111111111111111111111111",
    paidUnits: lordsFor(1_000),
    timestamp: NOW + 6,
  });
  const results = await Promise.all([
    pay((q1.quote as { id: string }).id, hash1),
    pay((q2.quote as { id: string }).id, hash2),
  ]);
  expect(results.map(([code]) => code).sort()).toEqual([200, 409]);
  expect(credits).toHaveLength(1);
});

it("lets the real quote owner reclaim their tx hash if another account front-ran it into unfulfilled_unquoted", async () => {
  const { world, quote, pay, credits } = await harness();
  const [, ownerQuoteBody] = await quote({ chain: "0x1", game: 7, fragments: 500, rail: "evm" }, OWNER);
  const [, attackerQuoteBody] = await quote({ chain: "0x1", game: 7, fragments: 500, rail: "evm" }, OTHER);
  const ownerQuote = ownerQuoteBody.quote as { id: string };
  const attackerQuote = attackerQuoteBody.quote as { id: string };

  world.verifyEvm = async ({ quoteId }) =>
    quoteId === ownerQuote.id
      ? {
          status: "confirmed",
          payer: "0x1111111111111111111111111111111111111111",
          paidUnits: lordsFor(500),
          timestamp: NOW + 10,
        }
      : {
          status: "unquoted",
          payer: "0x1111111111111111111111111111111111111111",
          paidUnits: lordsFor(500),
          timestamp: NOW + 10,
        };

  expect(await pay(attackerQuote.id, EVM_HASH, OTHER)).toEqual([
    409,
    { error: "refund_due", refund: { token: EVM_LORDS, wei: lordsFor(500).toString() } },
  ]);
  expect(credits).toEqual([]);

  expect(await pay(ownerQuote.id, EVM_HASH, OWNER)).toEqual([200, deliveredFragments(500)]);
  expect(credits).toEqual([{ chainId: "0x1", gameId: 7, realmsId: OWNER, id: `evm:1:${EVM_HASH}`, amount: 500 }]);
  expect(((await (await handleShopRefunds(world.db)).json()) as { refunds: unknown[] }).refunds).toEqual([]);
});

it("accepts a confirming Ethereum transfer past quote expiry and judges it by the price when it lands", async () => {
  const { world, prices, quote, pay, status, evmAnswers, credits } = await harness();
  const [, inTimeBody] = await quote({ chain: "0x1", game: 7, fragments: 500, rail: "evm" });
  const inTimeOffer = inTimeBody.quote as { id: string; expiresAt: number; units: string };
  const [, lateBody] = await quote({ chain: "0x1", game: 8, fragments: 500, rail: "evm" });
  const lateOffer = lateBody.quote as { id: string; expiresAt: number; units: string };

  world.now = () => inTimeOffer.expiresAt + 10;
  evmAnswers.set(EVM_HASH, { status: "confirming" });
  evmAnswers.set(OTHER_HASH, { status: "confirming" });

  expect(await pay(inTimeOffer.id, EVM_HASH)).toEqual([202, { state: "delivering" }]);
  expect(await pay(lateOffer.id, OTHER_HASH)).toEqual([202, { state: "delivering" }]);

  const payer = "0x1111111111111111111111111111111111111111";
  evmAnswers.set(EVM_HASH, {
    status: "confirmed",
    payer,
    paidUnits: BigInt(inTimeOffer.units),
    timestamp: inTimeOffer.expiresAt - 2,
  });
  evmAnswers.set(OTHER_HASH, {
    status: "confirmed",
    payer,
    paidUnits: BigInt(lateOffer.units),
    timestamp: lateOffer.expiresAt + 5,
  });
  prices.lordsPerDollar = 53n;
  await settleExternalPayments(world);

  expect(await status(EVM_HASH)).toEqual([200, deliveredFragments(500)]);
  expect(credits).toEqual([{ chainId: "0x1", gameId: 7, realmsId: OWNER, id: `evm:1:${EVM_HASH}`, amount: 500 }]);
  expect(await status(OTHER_HASH)).toEqual([
    409,
    { error: "refund_due", refund: { token: EVM_LORDS, wei: lateOffer.units } },
  ]);
  const refunds = (await (await handleShopRefunds(world.db)).json()) as {
    refunds: { rail: string; transactionHash: string; reason: string; wei: string }[];
  };
  expect(refunds.refunds).toEqual([
    expect.objectContaining({
      rail: "evm",
      transactionHash: OTHER_HASH,
      reason: "unfulfilled_expired",
      wei: lateOffer.units,
    }),
  ]);
});

it("gives every checkout its own quote, so two checkouts paid for the same purchase are both credited", async () => {
  const { quote, pay, evmAnswers, credits } = await harness();
  const ask = async () =>
    (await quote({ chain: "0x1", game: 7, fragments: 500, rail: "evm" }))[1].quote as {
      id: string;
      units: string;
      expiresAt: number;
    };
  const phone = await ask();
  const desktop = await ask();
  expect([phone.id === desktop.id, phone.expiresAt]).toEqual([false, NOW + 180]);
  const second = `0x${"ef".repeat(32)}`;
  for (const [hash, offer] of [
    [EVM_HASH, phone],
    [second, desktop],
  ] as const) {
    evmAnswers.set(hash, {
      status: "confirmed",
      payer: "0x1111111111111111111111111111111111111111",
      paidUnits: BigInt(offer.units),
      timestamp: NOW + 10,
    });
    expect(await pay(offer.id, hash)).toEqual([200, deliveredFragments(500)]);
  }
  expect(credits).toHaveLength(2);
});

it("refuses a token the rail does not take and answers no quote while the price cannot be read", async () => {
  const { world, quote } = await harness();
  expect(await quote({ chain: "0x1", game: 7, fragments: 500, rail: "evm", token: "sol" })).toEqual([
    400,
    { error: "unsupported_token" },
  ]);
  world.readLordsQuote = () => Promise.reject(new Error("lords_price_stale"));
  const quiet = console.error;
  console.error = () => undefined;
  try {
    expect(await quote({ chain: "0x1", game: 7, fragments: 500, rail: "evm" })).toEqual([
      503,
      { error: "price_unavailable" },
    ]);
  } finally {
    console.error = quiet;
  }
});

it("answers a late payment as delivering while its price cannot be read, and credits it on a later minute", async () => {
  const { world, quote, pay, status, evmAnswers, credits } = await harness();
  const [, body] = await quote({ chain: "0x1", game: 7, fragments: 500, rail: "evm" });
  const offer = body.quote as { id: string; expiresAt: number; units: string };
  evmAnswers.set(EVM_HASH, {
    status: "confirmed",
    payer: "0x1111111111111111111111111111111111111111",
    paidUnits: BigInt(offer.units),
    timestamp: offer.expiresAt + 30,
  });
  const readLordsQuote = world.readLordsQuote;
  world.readLordsQuote = () => Promise.reject(new Error("lords_price_stale"));
  const quiet = console.warn;
  console.warn = () => undefined;
  try {
    expect(await pay(offer.id, EVM_HASH)).toEqual([202, { state: "delivering" }]);
  } finally {
    console.warn = quiet;
  }
  world.readLordsQuote = readLordsQuote;
  await settleExternalPayments(world);
  expect(await status(EVM_HASH)).toEqual([200, deliveredFragments(500)]);
  expect(credits).toEqual([{ chainId: "0x1", gameId: 7, realmsId: OWNER, id: `evm:1:${EVM_HASH}`, amount: 500 }]);
});

it("refunds a payment landed more than an hour past its quote's expiry, whatever the price", async () => {
  const { world, quote, pay, evmAnswers, credits } = await harness();
  const [, body] = await quote({ chain: "0x1", game: 7, fragments: 500, rail: "evm" });
  const offer = body.quote as { id: string; expiresAt: number };
  world.now = () => offer.expiresAt + 7_200;
  evmAnswers.set(EVM_HASH, {
    status: "confirmed",
    payer: "0x1111111111111111111111111111111111111111",
    paidUnits: lordsFor(500),
    timestamp: offer.expiresAt + 3_601,
  });
  expect(await pay(offer.id, EVM_HASH)).toEqual([
    409,
    { error: "refund_due", refund: { token: EVM_LORDS, wei: lordsFor(500).toString() } },
  ]);
  expect(credits).toEqual([]);
});

it("confirms a payment when its status is read, and says how many blocks an Ethereum payment has waited", async () => {
  const { quote, pay, status, evmAnswers, credits } = await harness();
  const [, body] = await quote({ chain: "0x1", game: 7, fragments: 500, rail: "evm" });
  const offer = body.quote as { id: string };
  expect(await pay(offer.id, EVM_HASH)).toEqual([202, { state: "delivering" }]);
  evmAnswers.set(EVM_HASH, { status: "confirming", quoteMatched: true, confirmations: 1 });
  expect(await status(EVM_HASH)).toEqual([
    202,
    { state: "delivering", progress: { confirmations: 1, needed: EVM_MIN_CONFIRMATIONS } },
  ]);
  evmAnswers.set(EVM_HASH, {
    status: "confirmed",
    payer: "0x1111111111111111111111111111111111111111",
    paidUnits: lordsFor(500),
    timestamp: NOW + 10,
  });
  expect(await status(EVM_HASH)).toEqual([200, deliveredFragments(500)]);
  expect(credits).toHaveLength(1);
});

it("credits an Ethereum payment its client never reported, once", async () => {
  const { quote, pay, status, evmAnswers, recentPaid, namedBy, credits, world } = await harness();
  const [, body] = await quote({ chain: "0x1", game: 7, fragments: 1_000, rail: "evm", networkChainId: 1 });
  const offer = body.quote as { id: string };
  namedBy.set(EVM_HASH, offer.id);
  recentPaid.push(EVM_HASH);
  evmAnswers.set(EVM_HASH, {
    status: "confirmed",
    payer: "0x1111111111111111111111111111111111111111",
    paidUnits: lordsFor(1_000),
    timestamp: NOW + 10,
  });
  await settleExternalPayments(world);
  await settleExternalPayments(world);
  expect(await status(EVM_HASH)).toEqual([200, deliveredFragments(1_000)]);
  expect(await pay(offer.id, EVM_HASH)).toEqual([200, deliveredFragments(1_000)]);
  expect(credits.map(({ id }) => id)).toEqual([`evm:1:${EVM_HASH}`]);
});

it("credits a payment reported before its chain showed it, on the minute the chain shows it", async () => {
  const { quote, pay, status, evmAnswers, credits, world } = await harness();
  const shown = new Set<string>();
  world.isEvmClaimable = async ({ txHash }) => shown.has(txHash);
  const [, body] = await quote({ chain: "0x1", game: 7, fragments: 1_000, rail: "evm", networkChainId: 1 });
  const offer = body.quote as { id: string };
  expect(await pay(offer.id, EVM_HASH)).toEqual([202, { state: "delivering" }]);
  await settleExternalPayments(world);
  expect((await status(EVM_HASH))[0]).toBe(404);

  shown.add(EVM_HASH);
  evmAnswers.set(EVM_HASH, {
    status: "confirmed",
    payer: "0x1111111111111111111111111111111111111111",
    paidUnits: lordsFor(1_000),
    timestamp: NOW + 15,
  });
  await settleExternalPayments(world);
  await settleExternalPayments(world);
  expect(await status(EVM_HASH)).toEqual([200, deliveredFragments(1_000)]);
  expect(credits).toEqual([{ chainId: "0x1", gameId: 7, realmsId: OWNER, id: `evm:1:${EVM_HASH}`, amount: 1_000 }]);
});

it("keeps a reported hash that never lands off its quote, so the transaction that replaced it is credited", async () => {
  const { quote, pay, status, evmAnswers, recentPaid, namedBy, credits, world } = await harness();
  const replaced = `0x${"ef".repeat(32)}`;
  world.isEvmClaimable = async ({ txHash }) => txHash !== replaced;
  const [, body] = await quote({ chain: "0x1", game: 7, fragments: 1_000, rail: "evm", networkChainId: 1 });
  const offer = body.quote as { id: string };
  expect(await pay(offer.id, replaced)).toEqual([202, { state: "delivering" }]);
  namedBy.set(EVM_HASH, offer.id);
  recentPaid.push(EVM_HASH);
  evmAnswers.set(EVM_HASH, {
    status: "confirmed",
    payer: "0x1111111111111111111111111111111111111111",
    paidUnits: lordsFor(1_000),
    timestamp: NOW + 30,
  });
  await settleExternalPayments(world);
  await settleExternalPayments(world);
  expect(await status(EVM_HASH)).toEqual([200, deliveredFragments(1_000)]);
  expect((await status(replaced))[0]).toBe(404);
  expect(credits.map(({ id }) => id)).toEqual([`evm:1:${EVM_HASH}`]);
});

it("reads the Ethereum treasury on from where its last read ended, and again from there when a payment's read failed", async () => {
  const { quote, recentPaid, world } = await harness();
  const asked: (number | null)[] = [];
  let through = 100;
  world.readRecentTreasuryPayments = async (after) => {
    asked.push(after);
    return { payments: recentPaid, through };
  };
  await quote({ chain: "0x1", game: 7, fragments: 1_000, rail: "evm", networkChainId: 1 });
  await settleExternalPayments(world);
  through = 160;
  await settleExternalPayments(world);
  recentPaid.push(EVM_HASH);
  world.readQuoteNamer = async () => {
    throw new Error("evm_rpc_http_429");
  };
  through = 220;
  await settleExternalPayments(world);
  await settleExternalPayments(world);
  expect(asked).toEqual([null, 100, 160, 160]);
});

it("claims no quote for a treasury payment that names none of the open quotes", async () => {
  const { quote, status, evmAnswers, recentPaid, credits, world } = await harness();
  await quote({ chain: "0x1", game: 7, fragments: 1_000, rail: "evm", networkChainId: 1 });
  recentPaid.push(EVM_HASH);
  evmAnswers.set(EVM_HASH, {
    status: "confirmed",
    payer: "0x1111111111111111111111111111111111111111",
    paidUnits: lordsFor(1_000),
    timestamp: NOW + 10,
  });
  await settleExternalPayments(world);
  expect((await status(EVM_HASH))[0]).toBe(404);
  expect(credits).toEqual([]);
});

const LORDS_PAYER = "0x5d14efc841e17ec79e69f75a464820877b4c73bf";

const mainnetTransferRpc = (paid: { token: string; units: bigint; memoOf: string; timestamp: number }) => {
  const word = (value: string | bigint) =>
    (typeof value === "bigint" ? value.toString(16) : value.slice(2).toLowerCase()).padStart(64, "0");
  const answers: Record<string, unknown> = {
    eth_chainId: "0x1",
    eth_blockNumber: "0x19595d0",
    eth_getTransactionReceipt: {
      status: "0x1",
      blockNumber: "0x19595ce",
      logs: [
        {
          address: paid.token.toLowerCase(),
          topics: [
            "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",
            `0x${word(LORDS_PAYER)}`,
            `0x${word(EVM_RAIL.treasury)}`,
          ],
          data: `0x${word(paid.units)}`,
          blockNumber: "0x19595ce",
          transactionHash: EVM_HASH,
          logIndex: "0x36",
          removed: false,
        },
      ],
    },
    eth_getTransactionByHash: {
      from: LORDS_PAYER,
      to: paid.token.toLowerCase(),
      value: "0x0",
      blockNumber: "0x19595ce",
      input: `0xa9059cbb${word(EVM_RAIL.treasury)}${word(paid.units)}${evmQuoteCalldataSuffix(paid.memoOf)}`,
    },
    eth_getBlockByNumber: { number: "0x19595ce", timestamp: `0x${paid.timestamp.toString(16)}` },
  };
  return (async (_input: RequestInfo | URL, init?: RequestInit) => {
    const { method } = JSON.parse(String(init?.body)) as { method: string };
    return Response.json({ jsonrpc: "2.0", id: 1, result: answers[method] });
  }) as typeof fetch;
};

const readingMainnet = (world: ExternalPaymentWorld, fetchImpl: typeof fetch) => {
  world.verifyEvm = (options) => readEvmTransfer({ ...options, fetchImpl });
  world.isEvmClaimable = (options) => isEvmTransactionClaimable({ ...options, fetchImpl });
};

const productOfReceipt = (world: ExternalPaymentWorld, receipt: string) =>
  world.db.prepare(`SELECT "product" FROM "store_receipts" WHERE "receipt" = ?`).bind(receipt).first("product");

it("quotes Ethereum LORDS at the shop's one LORDS price and credits the transfer its mainnet receipt shows, once", async () => {
  const { world, quote, pay, status, credits } = await harness();
  const [qStatus, qBody] = await quote({ chain: "0x1", game: 7, fragments: 500, rail: "evm", token: "lords" });
  expect(qStatus).toBe(200);
  const offer = qBody.quote as { id: string; units: string };
  expect(offer).toMatchObject({
    rail: "evm",
    chainId: 1,
    token: EVM_LORDS,
    symbol: "LORDS",
    decimals: 18,
    treasury: EVM_RAIL.treasury,
    units: (250n * WEI_PER_LORDS).toString(),
    memo: evmQuoteCalldataSuffix(offer.id),
  });
  readingMainnet(
    world,
    mainnetTransferRpc({ token: EVM_LORDS, units: BigInt(offer.units), memoOf: offer.id, timestamp: NOW + 10 }),
  );
  expect(await pay(offer.id, EVM_HASH)).toEqual([200, deliveredFragments(500)]);
  expect(await status(EVM_HASH)).toEqual([200, deliveredFragments(500)]);
  expect(credits).toEqual([{ chainId: "0x1", gameId: 7, realmsId: OWNER, id: `evm:1:${EVM_HASH}`, amount: 500 }]);
  expect(await productOfReceipt(world, `evm:1:${EVM_HASH}`)).toBe("evm_lords");
});

it("credits an Ethereum LORDS payment landed after its quote while LORDS moved no more than 5%", async () => {
  const { world, prices, quote, pay, credits } = await harness();
  const [, qBody] = await quote({ chain: "0x1", game: 7, fragments: 500, rail: "evm", token: "lords" });
  const offer = qBody.quote as { id: string; units: string; expiresAt: number };
  prices.lordsPerDollar = 52n;
  world.now = () => offer.expiresAt + 600;
  readingMainnet(
    world,
    mainnetTransferRpc({
      token: EVM_LORDS,
      units: BigInt(offer.units),
      memoOf: offer.id,
      timestamp: offer.expiresAt + 300,
    }),
  );
  expect(await pay(offer.id, EVM_HASH)).toEqual([200, deliveredFragments(500)]);
  expect(credits).toEqual([{ chainId: "0x1", gameId: 7, realmsId: OWNER, id: `evm:1:${EVM_HASH}`, amount: 500 }]);
});

it("credits nothing for a LORDS quote paid in another token, and keeps the payment for review", async () => {
  const { world, quote, pay, credits } = await harness();
  const [, qBody] = await quote({ chain: "0x1", game: 7, fragments: 500, rail: "evm", token: "lords" });
  const offer = qBody.quote as { id: string; units: string };
  readingMainnet(
    world,
    mainnetTransferRpc({ token: ETHEREUM_USDC, units: BigInt(offer.units), memoOf: offer.id, timestamp: NOW + 10 }),
  );
  expect(await pay(offer.id, EVM_HASH)).toEqual([409, { error: "payment_refused" }]);
  const { reviews } = (await (await handleShopRefunds(world.db)).json()) as { reviews: Record<string, unknown>[] };
  expect(reviews.map(({ rail, transactionHash }) => [rail, transactionHash])).toEqual([["evm", EVM_HASH]]);
  expect(credits).toEqual([]);
});

it("credits nothing for a LORDS payment short of its quote, and owes it back", async () => {
  const { world, quote, pay, credits } = await harness();
  const [, qBody] = await quote({ chain: "0x1", game: 7, fragments: 500, rail: "evm", token: "lords" });
  const offer = qBody.quote as { id: string; units: string };
  const short = BigInt(offer.units) - WEI_PER_LORDS;
  readingMainnet(world, mainnetTransferRpc({ token: EVM_LORDS, units: short, memoOf: offer.id, timestamp: NOW + 10 }));
  expect(await pay(offer.id, EVM_HASH)).toEqual([
    409,
    { error: "refund_due", refund: { token: EVM_LORDS, wei: short.toString() } },
  ]);
  expect(credits).toEqual([]);
});

interface RecordedNetwork {
  name: string;
  node_url: string;
  tokens: { symbol: string; contract: string | null }[];
}

const DIRECT_EVM_NODE: RecordedNetwork = {
  name: "DIRECT_ETHEREUM",
  node_url: "https://eth.example",
  tokens: [
    { symbol: "ETH", contract: null },
    { symbol: "LORDS", contract: EVM_LORDS },
  ],
};

const nodeReadFor = ({ name, node_url }: RecordedNetwork) =>
  layerswapSourcesOf("evm").some(({ network }) => network === name) ? ourNodeOf(name) : node_url;

const NETWORK_AT_NODE = new Map<string, RecordedNetwork>(
  [...recordedNetworks.data, DIRECT_EVM_NODE].map((network) => [nodeReadFor(network), network]),
);

const heldBy = (network: RecordedNetwork, contract: string | null, balances: Record<string, bigint>) => {
  const token = network.tokens.find((listed) => listed.contract === contract);
  return balances[`${network.name}:${token?.symbol}`] ?? 0n;
};

const GAS_PRICE_WEI = 1_000_000_000n;
const ETH_DEPOSIT_FEE_WEI = 2n * GAS_PRICE_WEI * 100_000n;

const rpcAnswer = (
  network: RecordedNetwork,
  request: { method: string; params: unknown[] },
  balances: Record<string, bigint>,
) => {
  const params = request.params as [{ to?: string } | string, { mint?: string }?];
  if (request.method === "eth_gasPrice") return `0x${GAS_PRICE_WEI.toString(16)}`;
  if (request.method === "eth_getBalance") return `0x${heldBy(network, null, balances).toString(16)}`;
  if (request.method === "eth_call")
    return `0x${heldBy(network, (params[0] as { to: string }).to, balances).toString(16)}`;
  if (request.method === "getBalance") return { value: Number(heldBy(network, null, balances)) };
  const amount = heldBy(network, params[1]!.mint!, balances).toString();
  return { value: [{ account: { data: { parsed: { info: { tokenAmount: { amount } } } } } }] };
};

const layerswapAnswering = (answers: {
  swap: unknown;
  read?: unknown;
  authorize?: unknown;
  balances?: Record<string, bigint>;
  downNetworks?: readonly string[];
  networks?: unknown;
}) => {
  const calls: { url: URL; init: RequestInit }[] = [];
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const network = NETWORK_AT_NODE.get(String(input));
    if (network) {
      if (answers.downNetworks?.includes(network.name)) return new Response("down", { status: 502 });
      const requests = JSON.parse(String(init!.body)) as { id: number; method: string; params: unknown[] }[];
      return Response.json(
        requests
          .map((request) => ({
            jsonrpc: "2.0",
            id: request.id,
            result: rpcAnswer(network, request, answers.balances ?? {}),
          }))
          .reverse(),
      );
    }
    const url = new URL(String(input));
    calls.push({ url, init: init! });
    const answer = url.pathname.endsWith("/networks")
      ? (answers.networks ?? recordedNetworks)
      : url.pathname.endsWith("/authorize")
        ? (answers.authorize ?? { error: null, data: null })
        : init?.method === "GET"
          ? answers.read
          : answers.swap;
    const refused = (answer as { error: unknown }).error !== null;
    return Response.json(answer, { status: refused ? 400 : 200 });
  }) as typeof fetch;
  const swapCalls = () => calls.filter((call) => call.url.pathname.endsWith("/swaps"));
  return { fetchImpl, calls, swapCalls, answers };
};

const swapBodyOf = (call: { init: RequestInit }) => JSON.parse(String(call.init.body)) as Record<string, unknown>;

const swapRowOf = (world: ExternalPaymentWorld, id: string) =>
  world.db
    .prepare(
      `SELECT "rail", "token", "treasury", "units", "swap_id" AS "swapId", "source_network" AS "sourceNetwork",
       "source_token" AS "sourceToken", "source_address" AS "sourceAddress", "cents", "fragments"
       FROM "external_payment_quotes" WHERE "id" = ?`,
    )
    .bind(id)
    .first();

const EVM_QUOTE = {
  chain: "0x1",
  game: 7,
  fragments: 100,
  rail: "layerswap",
  family: "evm",
  sourceAddress: EVM_WALLET,
};
const SOL_QUOTE = { ...EVM_QUOTE, family: "solana", sourceAddress: SOL_WALLET };
const paying = (quote: typeof EVM_QUOTE, network: string, token: string) => ({ ...quote, source: { network, token } });

it("opens a Layerswap swap of the exact price from the source the player chose, gasless where Layerswap offers it, and keeps it on the quote", async () => {
  const layerswap = layerswapAnswering({
    swap: recordedSwaps.baseUsdcGasless,
    balances: { "BASE_MAINNET:USDC": 999_999n, "ARBITRUM_MAINNET:USDC": 1_000_000n, "BASE_MAINNET:ETH": 10n ** 18n },
  });
  const { world, quote } = await harness({ layerswap: layerswap.fetchImpl });
  const [status, body] = await quote(paying(EVM_QUOTE, "ARBITRUM_MAINNET", "USDC"));

  expect(status).toBe(200);
  const recorded = recordedSwaps.baseUsdcGasless.data;
  const answered = body.quote as Record<string, unknown>;
  expect(answered).toEqual({
    id: expect.any(String),
    rail: "layerswap",
    swapId: recorded.swap.id,
    source: { network: "ARBITRUM_MAINNET", token: "USDC" },
    receiveUnits: "946851",
    depositActions: recorded.deposit_actions,
    expiresAt: NOW + 180,
  });
  const [call] = layerswap.swapCalls();
  expect(layerswap.swapCalls()).toHaveLength(1);
  expect(call!.url.href).toBe("https://api.layerswap.io/api/v2/swaps");
  expect(call!.init).toMatchObject({ method: "POST", redirect: "manual" });
  expect((call!.init.headers as Record<string, string>)["X-LS-APIKEY"]).toBe(LAYERSWAP_KEY);
  expect(swapBodyOf(call!)).toEqual({
    source_network: "ARBITRUM_MAINNET",
    source_token: "USDC",
    destination_network: "STARKNET_MAINNET",
    destination_token: "USDC",
    destination_address: SHOP_RECEIVER,
    amount: 1,
    source_address: EVM_WALLET,
    refund_address: EVM_WALLET,
    use_gasless: true,
  });
  expect(await swapRowOf(world, answered.id as string)).toEqual({
    rail: "layerswap",
    token: MAINNET_TOKENS.usdc.address,
    treasury: SHOP_RECEIVER,
    units: "946851",
    swapId: recorded.swap.id,
    sourceNetwork: "ARBITRUM_MAINNET",
    sourceToken: "USDC",
    sourceAddress: EVM_WALLET,
    cents: 100,
    fragments: 100,
  });
});

it("pays from ETH at Layerswap's listed price, rounded up to the token's precision", async () => {
  const layerswap = layerswapAnswering({
    swap: recordedSwaps.arbitrumEth,
    balances: { "ARBITRUM_MAINNET:USDC": 400_000n, "ARBITRUM_MAINNET:ETH": 705_290_000_000_000n + ETH_DEPOSIT_FEE_WEI },
  });
  const { quote } = await harness({ layerswap: layerswap.fetchImpl });
  const [status, body] = await quote(paying(EVM_QUOTE, "ARBITRUM_MAINNET", "ETH"));

  expect(status).toBe(200);
  expect(body.quote).toMatchObject({ source: { network: "ARBITRUM_MAINNET", token: "ETH" }, receiveUnits: "930676" });
  expect(swapBodyOf(layerswap.swapCalls()[0]!)).toMatchObject({
    source_network: "ARBITRUM_MAINNET",
    source_token: "ETH",
    amount: 0.00070529,
    use_gasless: false,
  });
});

it("pays from SOL for a Solana wallet holding no USDC, its price lasting as long as a Solana blockhash", async () => {
  const recorded = recordedSwaps.solanaSol;
  const layerswap = layerswapAnswering({ swap: recorded, balances: { "SOLANA_MAINNET:SOL": 20_000_000n } });
  const { quote } = await harness({ layerswap: layerswap.fetchImpl });
  const [status, body] = await quote(paying(SOL_QUOTE, "SOLANA_MAINNET", "SOL"));

  expect(status).toBe(200);
  expect(body.quote).toMatchObject({
    source: { network: "SOLANA_MAINNET", token: "SOL" },
    receiveUnits: "1015404",
    depositActions: recorded.data.deposit_actions,
    expiresAt: NOW + 60,
  });
  expect(swapBodyOf(layerswap.swapCalls()[0]!)).toMatchObject({
    source_network: "SOLANA_MAINNET",
    source_token: "SOL",
    amount: 0.016963593,
    source_address: SOL_WALLET,
    refund_address: SOL_WALLET,
    use_gasless: false,
  });
});

it("tells a wallet holding too little of the chosen token so, opening no swap and keeping no quote", async () => {
  const layerswap = layerswapAnswering({
    swap: recordedSwaps.baseUsdcGasless,
    balances: { "BASE_MAINNET:USDC": 999_999n, "ETHEREUM_MAINNET:ETH": 705_289_999_999_999n },
  });
  const { world, quote } = await harness({ layerswap: layerswap.fetchImpl });
  expect(await quote(paying(EVM_QUOTE, "BASE_MAINNET", "USDC"))).toEqual([409, { error: "wallet_short" }]);
  expect(layerswap.swapCalls()).toEqual([]);
  expect(await world.db.prepare(`SELECT count(*) AS "n" FROM "external_payment_quotes"`).first("n")).toBe(0);
});

it("counts a deposit's network fee: ETH or SOL that covers only the price, or Solana USDC with no SOL to send it, is not a source", async () => {
  const evm = layerswapAnswering({
    swap: recordedSwaps.baseUsdcGasless,
    balances: { "ARBITRUM_MAINNET:ETH": 705_290_000_000_000n + ETH_DEPOSIT_FEE_WEI - 1n },
  });
  expect(
    await (await harness({ layerswap: evm.fetchImpl })).quote(paying(EVM_QUOTE, "ARBITRUM_MAINNET", "ETH")),
  ).toEqual([409, { error: "wallet_short" }]);
  const solOnly = layerswapAnswering({
    swap: recordedSwaps.solanaSol,
    balances: { "SOLANA_MAINNET:SOL": 16_963_593n + 999_999n },
  });
  expect(
    await (await harness({ layerswap: solOnly.fetchImpl })).quote(paying(SOL_QUOTE, "SOLANA_MAINNET", "SOL")),
  ).toEqual([409, { error: "wallet_short" }]);
  const usdcWithoutSol = layerswapAnswering({
    swap: recordedSwaps.solanaSol,
    balances: { "SOLANA_MAINNET:USDC": 5_000_000n, "SOLANA_MAINNET:SOL": 999_999n },
  });
  expect(
    await (await harness({ layerswap: usdcWithoutSol.fetchImpl })).quote(paying(SOL_QUOTE, "SOLANA_MAINNET", "USDC")),
  ).toEqual([409, { error: "wallet_short" }]);
  expect([...evm.swapCalls(), ...solOnly.swapCalls(), ...usdcWithoutSol.swapCalls()]).toEqual([]);
});

it("takes a token Layerswap cannot deposit gaslessly only when the wallet also holds the chain's coin for the transfer's network fee", async () => {
  const networks = structuredClone(recordedNetworks) as typeof recordedNetworks;
  const ethereum = networks.data.find((network) => network.name === "ETHEREUM_MAINNET")!;
  ethereum.tokens.find((token) => token.symbol === "USDC")!.supports_gasless_deposit = false;
  const quoteWith = async (eth: bigint) => {
    const layerswap = layerswapAnswering({
      swap: recordedSwaps.baseUsdcGasless,
      networks,
      balances: { "ETHEREUM_MAINNET:USDC": 5_000_000n, "ETHEREUM_MAINNET:ETH": eth },
    });
    const { quote } = await harness({ layerswap: layerswap.fetchImpl });
    return { answer: await quote(paying(EVM_QUOTE, "ETHEREUM_MAINNET", "USDC")), swaps: layerswap.swapCalls() };
  };

  const short = await quoteWith(ETH_DEPOSIT_FEE_WEI - 1n);
  expect(short.answer).toEqual([409, { error: "wallet_short" }]);
  expect(short.swaps).toEqual([]);

  const paid = await quoteWith(ETH_DEPOSIT_FEE_WEI);
  expect(paid.answer[0]).toBe(200);
  expect(swapBodyOf(paid.swaps[0]!)).toMatchObject({
    source_network: "ETHEREUM_MAINNET",
    source_token: "USDC",
    amount: 1,
    use_gasless: false,
  });
});

it("answers unavailable, not short, when the chosen source's balance could not be read", async () => {
  for (const downNetworks of [recordedNetworks.data.map(({ name }) => name), ["BASE_MAINNET"]]) {
    const layerswap = layerswapAnswering({
      swap: recordedSwaps.baseUsdcGasless,
      downNetworks,
      balances: { "BASE_MAINNET:USDC": 5_000_000n },
    });
    const { quote } = await harness({ layerswap: layerswap.fetchImpl });
    expect(await quote(paying(EVM_QUOTE, "BASE_MAINNET", "USDC"))).toEqual([503, { error: "layerswap_unavailable" }]);
    expect(layerswap.swapCalls()).toEqual([]);
  }
});

it("names a route Layerswap refuses and keeps no quote", async () => {
  const layerswap = layerswapAnswering({
    swap: recordedSwaps.refusedRoute,
    balances: { "SOLANA_MAINNET:USDC": 1_000_000n, "SOLANA_MAINNET:SOL": 1_000_000n },
  });
  const { world, quote } = await harness({ layerswap: layerswap.fetchImpl });
  expect(await quote(paying(SOL_QUOTE, "SOLANA_MAINNET", "USDC"))).toEqual([
    422,
    { error: "route_refused", code: "ROUTE_NOT_FOUND_ERROR" },
  ]);
  expect(await world.db.prepare(`SELECT count(*) AS "n" FROM "external_payment_quotes"`).first("n")).toBe(0);
});

it("asks Layerswap nothing for a wallet family we do not offer, an address of another family, a source of another family, no source, or a rail with no key", async () => {
  const layerswap = layerswapAnswering({ swap: recordedSwaps.baseUsdcGasless });
  const { quote } = await harness({ layerswap: layerswap.fetchImpl });
  const baseUsdc = paying(EVM_QUOTE, "BASE_MAINNET", "USDC");
  expect(await quote({ ...baseUsdc, family: "bitcoin" })).toEqual([400, { error: "unsupported_token" }]);
  expect(await quote({ ...baseUsdc, family: "solana" })).toEqual([400, { error: "invalid_source_address" }]);
  expect(await quote(paying(EVM_QUOTE, "SOLANA_MAINNET", "USDC"))).toEqual([400, { error: "unsupported_token" }]);
  expect(await quote(EVM_QUOTE)).toEqual([400, { error: "unsupported_token" }]);
  expect(layerswap.calls).toEqual([]);
  const keyless = await harness();
  expect(await keyless.quote(baseUsdc)).toEqual([503, { error: "rail_disabled" }]);
});

it("lists every token the wallet holds enough of to pay, with its balance, in the order sources are offered, LORDS paid straight on Ethereum last", async () => {
  const layerswap = layerswapAnswering({
    swap: recordedSwaps.baseUsdcGasless,
    balances: {
      "BASE_MAINNET:USDC": 12_400_000n,
      "ARBITRUM_MAINNET:USDC": 999_999n,
      "POLYGON_MAINNET:USDC": 3_150_000n,
      "DIRECT_ETHEREUM:LORDS": 60n * WEI_PER_LORDS,
      "DIRECT_ETHEREUM:ETH": ETH_DEPOSIT_FEE_WEI,
    },
  });
  const { sources } = await harness({ layerswap: layerswap.fetchImpl });

  expect(await sources(EVM_QUOTE)).toEqual([
    200,
    {
      sources: [
        { rail: "layerswap", network: "BASE_MAINNET", token: "USDC", held: "12400000", decimals: 6, gasless: true },
        { rail: "layerswap", network: "POLYGON_MAINNET", token: "USDC", held: "3150000", decimals: 6, gasless: true },
        {
          rail: "evm",
          key: "lords",
          network: "ETHEREUM_MAINNET",
          token: "LORDS",
          held: (60n * WEI_PER_LORDS).toString(),
          decimals: 18,
          gasless: false,
        },
      ],
    },
  ]);
  expect(layerswap.swapCalls()).toEqual([]);
});

it("leaves out LORDS the wallet cannot send for want of ETH for the fee, and offers a Solana wallet no LORDS", async () => {
  const layerswap = layerswapAnswering({
    swap: recordedSwaps.solanaSol,
    balances: {
      "DIRECT_ETHEREUM:LORDS": 60n * WEI_PER_LORDS,
      "DIRECT_ETHEREUM:ETH": ETH_DEPOSIT_FEE_WEI - 1n,
      "SOLANA_MAINNET:SOL": 20_000_000n,
    },
  });
  const { sources } = await harness({ layerswap: layerswap.fetchImpl });

  expect(await sources(EVM_QUOTE)).toEqual([200, { sources: [] }]);
  expect(await sources(SOL_QUOTE)).toEqual([
    200,
    {
      sources: [
        { rail: "layerswap", network: "SOLANA_MAINNET", token: "SOL", held: "20000000", decimals: 9, gasless: false },
      ],
    },
  ]);
});

it("answers unread, not empty, when nothing covers the price and a balance could not be read", async () => {
  const layerswap = layerswapAnswering({ swap: recordedSwaps.solanaSol, downNetworks: ["SOLANA_MAINNET"] });
  const { sources } = await harness({ layerswap: layerswap.fetchImpl });
  expect(await sources(SOL_QUOTE)).toEqual([503, { error: "wallet_unread" }]);
  const keyless = await harness();
  expect(await keyless.sources(EVM_QUOTE)).toEqual([503, { error: "rail_disabled" }]);
});

it("reads an EVM wallet from our own nodes alone, and logs which network failed with its error code", async () => {
  const layerswap = layerswapAnswering({ swap: recordedSwaps.baseUsdcGasless, downNetworks: ["BASE_MAINNET"] });
  const hosts = new Set<string>();
  const { sources } = await harness({
    layerswap: (input, init) => {
      hosts.add(new URL(String(input)).hostname);
      return layerswap.fetchImpl(input, init);
    },
  });
  const warned = vi.spyOn(console, "warn").mockImplementation(() => {});

  expect(await sources(EVM_QUOTE)).toEqual([503, { error: "wallet_unread" }]);
  expect([...hosts].sort()).toEqual([
    "api.layerswap.io",
    "arbitrum_mainnet.our-nodes.test",
    "base_mainnet.our-nodes.test",
    "eth.example",
    "ethereum_mainnet.our-nodes.test",
    "optimism_mainnet.our-nodes.test",
    "polygon_mainnet.our-nodes.test",
  ]);
  expect(warned.mock.calls).toEqual([
    ["[shop] a wallet balance could not be read", "BASE_MAINNET", "USDC", "rpc_http_502"],
    ["[shop] a wallet balance could not be read", "BASE_MAINNET", "ETH", "rpc_http_502"],
  ]);
  warned.mockRestore();
});

it("asks each network for the wallet once, whatever the tokens read there, and does not wait for the shard to admit the player", async () => {
  const layerswap = layerswapAnswering({
    swap: recordedSwaps.baseUsdcGasless,
    balances: { "BASE_MAINNET:USDC": 12_400_000n },
  });
  const asked: string[] = [];
  const { world, sources } = await harness({
    layerswap: (input, init) => {
      asked.push(new URL(String(input)).hostname);
      return layerswap.fetchImpl(input, init);
    },
  });
  let admit = (_plays: boolean) => {};
  world.access = () => new Promise<boolean>((resolve) => (admit = resolve));
  const answered = sources(EVM_QUOTE);
  await vi.waitFor(() => expect(asked).toHaveLength(7));
  expect(new Set(asked).size).toBe(7);
  admit(false);
  expect(await answered).toEqual([404, { error: "no_shop_outside_a_frontier_game" }]);
});

const DEPOSIT_SIGNATURE = `0x${"5c".repeat(65)}`;

const authorize = async (world: ExternalPaymentWorld, body: unknown, realmsId = OWNER) => {
  const response = await handleLayerswapAuthorize(
    new Request("https://realms.test/api/shop/layerswap/authorize", { method: "POST", body: JSON.stringify(body) }),
    signedIn(realmsId),
    world,
  );
  return [response.status, await response.json()] as [number, Record<string, unknown>];
};

it("hands Layerswap the player's gasless deposit signature as signed by the wallet the swap was opened for", async () => {
  const { world, layerswap, openQuote } = await swapHarness();
  const quoteId = await openQuote();
  expect(await authorize(world, { quoteId, signature: DEPOSIT_SIGNATURE })).toEqual([200, { state: "awaiting" }]);
  const [call] = layerswap.calls.filter((listed) => listed.url.pathname.endsWith("/authorize"));
  expect(call!.url.href).toBe(
    `https://api.layerswap.io/api/v2/swaps/${recordedSwaps.baseUsdcGasless.data.swap.id}/authorize`,
  );
  expect(swapBodyOf(call!)).toEqual({ signature: DEPOSIT_SIGNATURE, signer_address: EVM_WALLET });
});

it("refuses a deposit signature for another player's quote or of the wrong shape, and names Layerswap's refusal", async () => {
  const { world, layerswap, openQuote } = await swapHarness();
  const quoteId = await openQuote();
  expect(await authorize(world, { quoteId, signature: DEPOSIT_SIGNATURE }, "someone-else")).toEqual([
    404,
    { error: "unknown_quote" },
  ]);
  expect(await authorize(world, { quoteId, signature: "0x1234" })).toEqual([400, { error: "invalid_authorization" }]);
  expect(layerswap.calls.filter((listed) => listed.url.pathname.endsWith("/authorize"))).toEqual([]);
  layerswap.answers.authorize = { error: { code: "INVALID_SIGNATURE" }, data: null };
  expect(await authorize(world, { quoteId, signature: DEPOSIT_SIGNATURE })).toEqual([
    422,
    { error: "payment_refused", code: "INVALID_SIGNATURE" },
  ]);
});

const OUTPUT_HASH = `0x${"5a".repeat(31)}`;
const SOLVER = "0x50f";

const swapRead = (status: string, outputHash: string | null = null) => ({
  error: null,
  data: {
    swap: {
      id: recordedSwaps.baseUsdcGasless.data.swap.id,
      status,
      transactions: [
        { type: "input", status: "completed", transaction_hash: `0x${"ba".repeat(32)}`, from: EVM_WALLET },
        ...(outputHash ? [{ type: "output", status: "completed", transaction_hash: outputHash, from: SOLVER }] : []),
      ],
    },
  },
});

const usdcDelivery = (units: bigint): { receipt: PaymentReceipt; timestamp: number } => ({
  receipt: {
    execution_status: "SUCCEEDED",
    finality_status: "ACCEPTED_ON_L2",
    events: [
      {
        from_address: MAINNET_TOKENS.usdc.address,
        keys: [TRANSFER_SELECTOR, SOLVER, SHOP_RECEIVER],
        data: [`0x${units.toString(16)}`, "0x0"],
      },
    ],
  },
  timestamp: NOW,
});

const svixSigned = (body: string, timestamp = NOW) => {
  const id = "msg_swap";
  const key = Buffer.from(SVIX_SECRET.slice("whsec_".length), "base64");
  const signature = createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest("base64");
  return { "svix-id": id, "svix-timestamp": String(timestamp), "svix-signature": `v1,${signature}` };
};

const notify = async (world: ExternalPaymentWorld, body: string, headers = svixSigned(body)) => {
  const response = await handleLayerswapWebhook(
    new Request("https://realms.test/api/shop/layerswap/webhook", { method: "POST", body, headers }),
    world,
  );
  return [response.status, await response.json()] as [number, Record<string, unknown>];
};

const quoteStatusOf = async (world: ExternalPaymentWorld, quoteId: string, realmsId = OWNER) => {
  const response = await handleExternalQuoteStatus(
    new Request(`https://realms.test/api/shop/external/quote/${quoteId}`),
    signedIn(realmsId),
    world,
  );
  return [response.status, await response.json()] as [number, Record<string, unknown>];
};

const swapHarness = async () => {
  const layerswap = layerswapAnswering({
    swap: recordedSwaps.baseUsdcGasless,
    read: swapRead("user_transfer_pending"),
    balances: { "BASE_MAINNET:USDC": 100_000_000n },
  });
  const shop = await harness({ layerswap: layerswap.fetchImpl });
  const openQuote = async () => {
    const [, body] = await shop.quote({
      chain: "0x1",
      game: 7,
      fragments: 100,
      rail: "layerswap",
      family: "evm",
      sourceAddress: EVM_WALLET,
      source: { network: "BASE_MAINNET", token: "USDC" },
    });
    return (body.quote as { id: string }).id;
  };
  const swapNotice = JSON.stringify({ id: recordedSwaps.baseUsdcGasless.data.swap.id, status: "Completed" });
  return { ...shop, layerswap, openQuote, swapNotice };
};

it("accepts Svix's published signature vector and refuses it altered, unsigned or stale", async () => {
  const headers = {
    id: "msg_p5jXN8AQM9LWM0D4loKWxJek",
    timestamp: "1614265330",
    signature: "v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=",
  };
  const body = '{"test": 2432232314}';
  expect(await isSvixSigned(SVIX_SECRET, headers, body, 1614265330)).toBe(true);
  expect(await isSvixSigned(SVIX_SECRET, headers, '{"test": 2432232315}', 1614265330)).toBe(false);
  expect(await isSvixSigned(SVIX_SECRET, { ...headers, signature: null }, body, 1614265330)).toBe(false);
  expect(await isSvixSigned(SVIX_SECRET, headers, body, 1614265330 + 301)).toBe(false);
});

it("credits a Layerswap swap once, when Layerswap says it completed and its Starknet output pays the receiver, whether the webhook or the poll comes first", async () => {
  const { world, layerswap, openQuote, swapNotice, starknetReceipts, credits } = await swapHarness();
  const quoteId = await openQuote();
  expect(await quoteStatusOf(world, quoteId)).toEqual([202, { state: "awaiting" }]);
  expect(await quoteStatusOf(world, quoteId, OTHER)).toEqual([404, { error: "unknown_quote" }]);

  layerswap.answers.read = swapRead("completed", OUTPUT_HASH);
  expect(await notify(world, swapNotice)).toEqual([200, { ok: true }]);
  expect(credits).toEqual([]);

  starknetReceipts.set(OUTPUT_HASH, usdcDelivery(946_851n));
  await notify(world, swapNotice);
  await settleExternalPayments(world);
  await notify(world, swapNotice);

  expect(credits).toEqual([
    { id: `layerswap:${OUTPUT_HASH}`, realmsId: OWNER, amount: 100, chainId: "0x1", gameId: 7 },
  ]);
  expect(await quoteStatusOf(world, quoteId)).toEqual([200, deliveredFragments(100)]);
  expect(
    await world.db
      .prepare(
        `SELECT "tx_hash" AS "txHash", "payer", "paid_units" AS "paidUnits" FROM "external_payment_quotes" WHERE "id" = ?`,
      )
      .bind(quoteId)
      .first(),
  ).toEqual({ txHash: OUTPUT_HASH, payer: EVM_WALLET, paidUnits: "946851" });
  const history = await handleAccountHistory(
    new Request("https://realms.test/api/account/history"),
    signedIn(OWNER),
    world.db,
  );
  expect(history.status).toBe(200);
  expect(((await history.json()) as AccountHistory).purchases).toEqual([
    expect.objectContaining({
      id: quoteId,
      rail: "layerswap",
      target: { kind: "fragments", fragments: 100 },
      cents: 100,
    }),
  ]);
});

it("refuses a Layerswap delivery below the swap's minimum and keeps it for the operator", async () => {
  const { world, layerswap, openQuote, swapNotice, starknetReceipts, credits } = await swapHarness();
  const quoteId = await openQuote();
  layerswap.answers.read = swapRead("completed", OUTPUT_HASH);
  starknetReceipts.set(OUTPUT_HASH, usdcDelivery(946_850n));
  await notify(world, swapNotice);

  expect(credits).toEqual([]);
  expect(await quoteStatusOf(world, quoteId)).toEqual([409, { error: "payment_refused" }]);
  expect(
    await world.db.prepare(`SELECT "rail", "tx_hash" AS "txHash", "owner" FROM "refused_payments"`).first(),
  ).toEqual({ rail: "layerswap", txHash: OUTPUT_HASH, owner: OWNER });
});

it("refuses a Layerswap output whose Starknet transaction reverted and keeps it for the operator", async () => {
  const { world, layerswap, openQuote, swapNotice, starknetReceipts, credits } = await swapHarness();
  const quoteId = await openQuote();
  layerswap.answers.read = swapRead("completed", OUTPUT_HASH);
  const delivery = usdcDelivery(946_851n);
  starknetReceipts.set(OUTPUT_HASH, { ...delivery, receipt: { ...delivery.receipt, execution_status: "REVERTED" } });
  await notify(world, swapNotice);

  expect(credits).toEqual([]);
  expect(await quoteStatusOf(world, quoteId)).toEqual([409, { error: "payment_refused" }]);
  expect(await world.db.prepare(`SELECT "tx_hash" AS "txHash" FROM "refused_payments"`).first()).toEqual({
    txHash: OUTPUT_HASH,
  });
});

it("closes a quote whose swap Layerswap refunded, with nothing credited", async () => {
  const { world, layerswap, openQuote, credits } = await swapHarness();
  const quoteId = await openQuote();
  layerswap.answers.read = swapRead("refunded");
  await settleExternalPayments(world);

  expect(credits).toEqual([]);
  expect(await quoteStatusOf(world, quoteId)).toEqual([409, { error: "swap_returned" }]);
});

it("refuses a Layerswap webhook whose signature does not match, and reads nothing from Layerswap for it", async () => {
  const { world, layerswap, openQuote, swapNotice } = await swapHarness();
  await openQuote();
  const before = layerswap.calls.length;
  const forged = { ...svixSigned(swapNotice), "svix-signature": "v1,AAAA" };
  expect(await notify(world, swapNotice, forged)).toEqual([401, { error: "invalid_signature" }]);
  expect(layerswap.calls).toHaveLength(before);
});

it("lets one Starknet output credit one quote: a second quote naming the same output is closed", async () => {
  const { world, layerswap, openQuote, starknetReceipts, credits } = await swapHarness();
  const first = await openQuote();
  const recorded = recordedSwaps.baseUsdcGasless;
  layerswap.answers.swap = {
    ...recorded,
    data: { ...recorded.data, swap: { ...recorded.data.swap, id: "another-swap" } },
  };
  const second = await openQuote();
  layerswap.answers.read = swapRead("completed", OUTPUT_HASH);
  starknetReceipts.set(OUTPUT_HASH, usdcDelivery(946_851n));
  await quoteStatusOf(world, first);
  await quoteStatusOf(world, second);

  expect(credits).toHaveLength(1);
  expect(await quoteStatusOf(world, first)).toEqual([200, deliveredFragments(100)]);
  expect(await quoteStatusOf(world, second)).toEqual([409, { error: "swap_returned" }]);
});

it("lists a Layerswap payment that owes a refund on its source network, and records the refund under the hash an explorer shows", async () => {
  const { world, layerswap, quote, starknetReceipts } = await swapHarness();
  const [, body] = await quote({
    chain: "0x1",
    game: 7,
    target: { kind: "seal" },
    rail: "layerswap",
    family: "evm",
    sourceAddress: EVM_WALLET,
    source: { network: "BASE_MAINNET", token: "USDC" },
  });
  const quoteId = (body.quote as { id: string }).id;
  world.readEntitlements = async () => ({ sealHeld: true, claimedPacks: new Set() });
  const paddedOutput = `0x00${"5a".repeat(31)}`;
  layerswap.answers.read = swapRead("completed", paddedOutput);
  starknetReceipts.set(OUTPUT_HASH, usdcDelivery(946_851n));

  expect(await quoteStatusOf(world, quoteId)).toEqual([
    409,
    { error: "refund_due", refund: { token: "BASE_MAINNET:USDC", wei: "946851" } },
  ]);
  const listed = (await (await handleShopRefunds(world.db)).json()) as { refunds: unknown[] };
  expect(listed.refunds).toEqual([
    expect.objectContaining({
      rail: "layerswap",
      transactionHash: OUTPUT_HASH,
      reason: "unfulfilled_already_held",
      payer: EVM_WALLET,
      token: "BASE_MAINNET:USDC",
      wei: "946851",
    }),
  ]);
  const recorded = await handleShopRefunded(
    new Request("https://realms.test/api/operator/shop/refunds", {
      method: "POST",
      body: JSON.stringify({ transactionHash: paddedOutput, refundTransaction: EVM_HASH }),
    }),
    world.db,
  );
  expect(recorded.status).toBe(200);
  expect(((await (await handleShopRefunds(world.db)).json()) as { refunds: unknown[] }).refunds).toEqual([]);
});
