import { expect, it, vi } from "vitest";
import { creditIdOf } from "@realms-world/identity/account";
import { evmPaymentRail, splitLordsPayment } from "@realms-world/chain";

import { SEAL_PRICE_CENTS, SHOP_PACKS, type ShopPackId } from "@bibliothecadao/eternum/game-client";
import type { IdentityAuth } from "./auth";
import type { DirectSealGrant, FragmentCredit, PackCredit } from "./fragment-credit";
import {
  handleExternalPay,
  handleExternalQuoteStatus,
  handleExternalQuote,
  type ExternalPaymentWorld,
} from "./external-payments";
import {
  handleFragmentPay,
  handleFragmentQuoteStatus,
  handleShopRefunds,
  settleFragmentPayments,
  type FragmentPaymentWorld,
  type SettledReceipt,
} from "./fragment-payments";
import { handleFragmentPrice } from "./fragment-price";
import { quoteLordsWei } from "./lords-price";
import { giftCodeMinterOf, handleGiftedSealCodes } from "./seal-codes";
import { deliverDirectShopFulfillments, parseDirectTargetBody } from "./shop-targets";
import { nativeOffers } from "../../../contracts/l3/world-native/schema/balance.gen";
import {
  handleStripeIntent,
  handleStripePayment,
  handleStripeWebhook,
  type StripePaymentWorld,
} from "./stripe-payments";
import { createTestD1 } from "../../../packages/value-ledger/test-support/d1";
import { migrationStatements } from "./workerd-harness";
import { signWebhook } from "./fixtures/stripe-signature";
import { giftLine, sealGiftLine } from "@realms-world/identity";

const OWNER = "0xa1";
const WALLET = "0xb0b";
const TOKEN = "0x55";
const TREASURY = "0x7a";
const VELORDS = "0x91b";
const TRANSFER = "0x99cd8bde557814842a3121e8ddfd433a539b8c9f14bf31ebf108d12e6196e9";
const NOW = 1_700_000_000;
const WEI_PER_LORDS = 10n ** 18n;
const EVM_RAIL = { ...evmPaymentRail("production")!, rpcUrl: "https://eth.example" };
const EVM_HASH = `0x${"ab".repeat(32)}`;
const SEAL_HASH = `0x${"ac".repeat(32)}`;
const lordsFor = (cents: number) => (BigInt(cents) * 50n * WEI_PER_LORDS) / 100n;
const CREDS = {
  secretKey: "sk_test_secret",
  webhookSecret: "whsec_test_secret",
  publishableKey: "pk_test_publishable",
};

const signedIn = (realmsId: string) =>
  ({ api: { getSession: async () => ({ user: { realmsId } }) } }) as unknown as IdentityAuth;

const payingLords = (wei: bigint): SettledReceipt => {
  const split = splitLordsPayment({ treasury: TREASURY, veLords: VELORDS }, wei);
  return {
    timestamp: NOW + 5,
    receipt: {
      execution_status: "SUCCEEDED",
      finality_status: "ACCEPTED_ON_L2",
      events: [
        {
          from_address: TOKEN,
          keys: [TRANSFER, WALLET, TREASURY],
          data: [`0x${split.treasuryWei.toString(16)}`, "0x0"],
        },
        {
          from_address: TOKEN,
          keys: [TRANSFER, WALLET, VELORDS],
          data: [`0x${split.veLordsWei.toString(16)}`, "0x0"],
        },
      ],
    },
  };
};

const lordsStatus = async (world: FragmentPaymentWorld, transactionHash: string) => {
  const quote = await world.db
    .prepare(`SELECT "id" FROM "fragment_quotes" WHERE "transaction_hash" = ?`)
    .bind(transactionHash)
    .first<{ id: string }>();
  return handleFragmentQuoteStatus(
    new Request(`https://realms.test/api/shop/fragments/quote/${quote?.id}`),
    signedIn(OWNER),
    world,
  );
};

const externalStatus = async (world: ExternalPaymentWorld, txHash: string) => {
  const quote = await world.db
    .prepare(`SELECT "id" FROM "external_payment_quotes" WHERE "tx_hash" = ?`)
    .bind(txHash)
    .first<{ id: string }>();
  return handleExternalQuoteStatus(
    new Request(`https://realms.test/api/shop/external/quote/${quote?.id}`),
    signedIn(OWNER),
    world,
  );
};

const setup = async (entitlements = { sealHeld: false, welcomePackClaimed: false }) => {
  const db = createTestD1();
  await db.batch(migrationStatements().map((sql) => db.prepare(sql)));
  await db
    .prepare(
      `INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt", "realmsId")
       VALUES (?1, ?1, ?1 || '@realms.test', 1, 1, 1, ?1)`,
    )
    .bind(OWNER)
    .run();

  const fragmentCredits: FragmentCredit[] = [];
  const packCredits: PackCredit[] = [];
  const directSeals: DirectSealGrant[] = [];
  const receipts = new Map<string, SettledReceipt>();
  let packResponseStatus = 200;
  let intentCounter = 0;

  const readEntitlements = async () => ({
    sealHeld: entitlements.sealHeld,
    claimedPacks: new Set<ShopPackId>(entitlements.welcomePackClaimed ? ["Welcome"] : []),
  });
  const creditFragments = async (credit: FragmentCredit) => {
    fragmentCredits.push(credit);
    return Response.json({ id: "0x1" });
  };
  const creditPack = async (credit: PackCredit) => {
    if (packResponseStatus !== 200)
      return Response.json({ error: "pack_already_claimed" }, { status: packResponseStatus });
    packCredits.push(credit);
    return Response.json({ id: "0x2" });
  };
  const grantDirectSeal = async (grant: DirectSealGrant) => {
    directSeals.push(grant);
    return Response.json({ granted: true });
  };

  const stripeWorld: StripePaymentWorld = {
    db,
    access: async () => true,
    readEntitlements,
    credentials: CREDS,
    allowsIntent: async () => true,
    creditFragments,
    creditPack,
    grantDirectSeal,
    fetchImpl: vi.fn<typeof fetch>(async () => {
      intentCounter += 1;
      return Response.json({ id: `pi_direct_${intentCounter}`, client_secret: `pi_direct_${intentCounter}_secret` });
    }),
    now: () => NOW,
  };

  const lordsWorld: FragmentPaymentWorld = {
    db,
    readReceipt: async (tx) => receipts.get(tx) ?? null,
    readRecentTransfers: async () => [],
    payersOf: async () => [WALLET],
    creditFragments,
    creditPack,
    grantDirectSeal,
    readEntitlements,
    readLordsQuote: async (cents) => lordsFor(cents),
    now: () => NOW,
  };

  const externalWorld: ExternalPaymentWorld = {
    db,
    access: async () => true,
    readEntitlements,
    evm: EVM_RAIL,
    layerswap: null,
    readReceipt: async () => null,
    verifyEvm: async ({ quotedUnits }) => ({
      status: "confirmed",
      payer: "0x1111111111111111111111111111111111111111",
      paidUnits: quotedUnits,
      timestamp: NOW + 5,
    }),
    isEvmClaimable: async () => true,
    readRecentTreasuryPayments: async () => ({ payments: [], through: null }),
    readQuoteNamer: async () => () => false,
    readLordsQuote: async (cents) => lordsFor(cents),
    creditFragments,
    creditPack,
    grantDirectSeal,
    now: () => NOW,
  };

  return {
    db,
    stripeWorld,
    lordsWorld,
    externalWorld,
    receipts,
    fragmentCredits,
    packCredits,
    directSeals,
    setPackStatus: (status: number) => {
      packResponseStatus = status;
    },
  };
};

const packLineOf = (credit: PackCredit) => giftLine(credit.gameId, creditIdOf(credit.id));

it("prices and fulfills a direct Stripe Welcome Pack via credit_pack, hands back the open unpaid intent on a retry, and blocks repurchase once succeeded", async () => {
  const { db, stripeWorld, externalWorld, fragmentCredits, packCredits } = await setup();
  const cancelledUrls: string[] = [];
  let nextIntent = 0;
  stripeWorld.fetchImpl = vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input);
    if (url.endsWith("/cancel")) {
      cancelledUrls.push(url);
      return Response.json({ id: "canceled" });
    }
    if (init?.method !== "POST") {
      const id = url.split("/").pop()!;
      const amount = SHOP_PACKS.Welcome.cents;
      return Response.json({ id, client_secret: `${id}_secret`, status: "requires_payment_method", amount });
    }
    nextIntent += 1;
    return Response.json({ id: `pi_direct_${nextIntent}`, client_secret: `pi_direct_${nextIntent}_secret` });
  });

  const created = await handleStripeIntent(
    new Request("https://realms.test/api/shop/stripe/intent", {
      method: "POST",
      body: JSON.stringify({ chain: "0x1", game: 7, target: { kind: "pack", packId: "Welcome" } }),
    }),
    signedIn(OWNER),
    stripeWorld,
  );
  expect(created.status).toBe(200);
  expect(await created.json()).toEqual({
    intentId: "pi_direct_1",
    clientSecret: "pi_direct_1_secret",
    fragments: 0,
    cents: SHOP_PACKS.Welcome.cents,
    target: { kind: "pack", packId: "Welcome" },
  });

  const switchToLords = await handleExternalQuote(
    new Request("https://realms.test/api/shop/external/quote", {
      method: "POST",
      body: JSON.stringify({
        chain: "0x1",
        game: 7,
        rail: "evm",
        token: "lords",
        target: { kind: "pack", packId: "Welcome" },
      }),
    }),
    signedIn(OWNER),
    externalWorld,
  );
  expect(switchToLords.status).toBe(200);

  const retriedStripe = await handleStripeIntent(
    new Request("https://realms.test/api/shop/stripe/intent", {
      method: "POST",
      body: JSON.stringify({ chain: "0x1", game: 7, target: { kind: "pack", packId: "Welcome" } }),
    }),
    signedIn(OWNER),
    stripeWorld,
  );
  expect(retriedStripe.status).toBe(200);
  expect(await retriedStripe.json()).toEqual({
    intentId: "pi_direct_1",
    clientSecret: "pi_direct_1_secret",
    fragments: 0,
    cents: SHOP_PACKS.Welcome.cents,
    target: { kind: "pack", packId: "Welcome" },
  });
  expect(nextIntent).toBe(1);
  expect(cancelledUrls).toEqual([]);
  const intents = await db.prepare(`SELECT "intent_id", "status" FROM "stripe_payment_intents"`).all();
  expect(intents.results).toEqual([{ intent_id: "pi_direct_1", status: "created" }]);

  const payload = JSON.stringify({
    type: "payment_intent.succeeded",
    data: {
      object: { id: "pi_direct_1", amount_received: SHOP_PACKS.Welcome.cents, currency: "usd" },
    },
  });
  const webhook = await handleStripeWebhook(
    new Request("https://realms.test/api/shop/stripe/webhook", {
      method: "POST",
      headers: { "stripe-signature": await signWebhook(payload, CREDS.webhookSecret, NOW) },
      body: payload,
    }),
    stripeWorld,
  );
  expect(webhook.status).toBe(200);
  expect(fragmentCredits).toEqual([]);
  expect(packCredits).toEqual([
    { chainId: "0x1", gameId: 7, realmsId: OWNER, id: "stripe:pi_direct_1", packId: "Welcome" },
  ]);

  const afterPaid = await handleStripeIntent(
    new Request("https://realms.test/api/shop/stripe/intent", {
      method: "POST",
      body: JSON.stringify({ chain: "0x1", game: 7, target: { kind: "pack", packId: "Welcome" } }),
    }),
    signedIn(OWNER),
    stripeWorld,
  );
  expect(afterPaid.status).toBe(409);
  expect(await afterPaid.json()).toEqual({ error: "pack_already_claimed" });

  const poll = await handleStripePayment(
    new Request("https://realms.test/api/shop/stripe/intent/pi_direct_1"),
    signedIn(OWNER),
    stripeWorld,
  );
  expect([poll.status, await poll.json()]).toEqual([
    200,
    { state: "delivered", target: { kind: "pack", packId: "Welcome" }, giftLine: packLineOf(packCredits.at(-1)!) },
  ]);
});

it("fulfills direct FillRelics10 and direct Seal over Ethereum LORDS without calling credit_fragments", async () => {
  const { externalWorld, fragmentCredits, packCredits, directSeals } = await setup();

  const evmQuoteResp = await handleExternalQuote(
    new Request("https://realms.test/api/shop/external/quote", {
      method: "POST",
      body: JSON.stringify({
        chain: "0x1",
        game: 7,
        rail: "evm",
        token: "lords",
        target: { kind: "pack", packId: "FillRelics10" },
      }),
    }),
    signedIn(OWNER),
    externalWorld,
  );
  expect(evmQuoteResp.status).toBe(200);
  const evmQuote = (await evmQuoteResp.json()) as {
    cents: number;
    target: unknown;
    quote: { id: string; units: string };
  };
  expect(evmQuote.cents).toBe(SHOP_PACKS.FillRelics10.cents);
  expect(evmQuote.target).toEqual({ kind: "pack", packId: "FillRelics10" });
  expect(evmQuote.quote.units).toBe(
    String(await quoteLordsWei(SHOP_PACKS.FillRelics10.cents, async (cents) => lordsFor(cents))),
  );

  const evmPay = await handleExternalPay(
    new Request("https://realms.test/api/shop/external/pay", {
      method: "POST",
      body: JSON.stringify({ quoteId: evmQuote.quote.id, txHash: EVM_HASH }),
    }),
    signedIn(OWNER),
    externalWorld,
  );
  expect([evmPay.status, await evmPay.json()]).toEqual([
    200,
    { state: "delivered", target: { kind: "pack", packId: "FillRelics10" }, giftLine: packLineOf(packCredits.at(-1)!) },
  ]);

  const solQuoteResp = await handleExternalQuote(
    new Request("https://realms.test/api/shop/external/quote", {
      method: "POST",
      body: JSON.stringify({
        chain: "0x1",
        game: 7,
        rail: "evm",
        token: "lords",
        target: { kind: "seal" },
      }),
    }),
    signedIn(OWNER),
    externalWorld,
  );
  expect(solQuoteResp.status).toBe(200);
  const solQuote = (await solQuoteResp.json()) as { cents: number; target: unknown; quote: { id: string } };
  expect(solQuote.cents).toBe(SEAL_PRICE_CENTS);
  expect(solQuote.target).toEqual({ kind: "seal" });

  const solPay = await handleExternalPay(
    new Request("https://realms.test/api/shop/external/pay", {
      method: "POST",
      body: JSON.stringify({ quoteId: solQuote.quote.id, txHash: SEAL_HASH }),
    }),
    signedIn(OWNER),
    externalWorld,
  );
  expect([solPay.status, await solPay.json()]).toEqual([
    200,
    { state: "delivered", target: { kind: "seal" }, giftLine: sealGiftLine(7) },
  ]);

  const solPoll = await externalStatus(externalWorld, SEAL_HASH);
  expect([solPoll.status, await solPoll.json()]).toEqual([
    200,
    { state: "delivered", target: { kind: "seal" }, giftLine: sealGiftLine(7) },
  ]);

  expect(fragmentCredits).toEqual([]);
  expect(packCredits).toEqual([
    { chainId: "0x1", gameId: 7, realmsId: OWNER, id: `evm:1:${EVM_HASH}`, packId: "FillRelics10" },
  ]);
  expect(directSeals).toEqual([{ chainId: "0x1", gameId: 7, realmsId: OWNER, id: `evm:1:${SEAL_HASH}` }]);
});

it("prices every offer of the table that has a price, and refuses the gift, which has none", () => {
  const priceOf = (packId: string) => {
    const purchase = parseDirectTargetBody({ target: { kind: "pack", packId } });
    return "error" in purchase ? purchase.error : purchase.cents;
  };
  expect(Object.keys(nativeOffers).map(priceOf)).toEqual(
    Object.values(nativeOffers).map(({ cents }) => cents ?? "invalid_pack"),
  );
});

it("prices and fulfills a direct LORDS Expedition pack and refuses already-held Seal or claimed Welcome Pack", async () => {
  const { db, lordsWorld, receipts, fragmentCredits, packCredits } = await setup({
    sealHeld: true,
    welcomePackClaimed: true,
  });

  const price = (query: string) =>
    handleFragmentPrice(
      new Request(`https://realms.test/api/shop/fragments?chain=0x1&game=7&${query}`),
      signedIn(OWNER),
      {
        db,
        access: async () => true,
        readEntitlements: lordsWorld.readEntitlements,
        readLordsQuote: async (cents) => lordsFor(cents),
        payee: { token: TOKEN, treasury: TREASURY, veLords: VELORDS },
        now: () => NOW,
      },
    );

  const sealBlocked = await price("targetKind=seal");
  expect([sealBlocked.status, await sealBlocked.json()]).toEqual([409, { error: "seal_already_held" }]);

  const welcomeBlocked = await price("targetKind=pack&packId=Welcome");
  expect([welcomeBlocked.status, await welcomeBlocked.json()]).toEqual([409, { error: "pack_already_claimed" }]);

  const expeditionResp = await price("targetKind=pack&packId=Expedition");
  expect(expeditionResp.status).toBe(200);
  const expedition = (await expeditionResp.json()) as {
    fragments: number;
    cents: number;
    target: unknown;
    quote: { id: string; lordsWei: string };
  };
  expect(expedition.fragments).toBe(0);
  expect(expedition.cents).toBe(SHOP_PACKS.Expedition.cents);
  expect(expedition.target).toEqual({ kind: "pack", packId: "Expedition" });

  receipts.set("0x999", payingLords(BigInt(expedition.quote.lordsWei)));
  const paid = await handleFragmentPay(
    new Request("https://realms.test/api/shop/fragments/pay", {
      method: "POST",
      body: JSON.stringify({ quoteId: expedition.quote.id, transactionHash: "0x999" }),
    }),
    signedIn(OWNER),
    lordsWorld,
  );
  expect([paid.status, await paid.json()]).toEqual([
    200,
    { state: "delivered", target: { kind: "pack", packId: "Expedition" }, giftLine: packLineOf(packCredits.at(-1)!) },
  ]);

  const polled = await lordsStatus(lordsWorld, "0x999");
  expect([polled.status, await polled.json()]).toEqual([
    200,
    { state: "delivered", target: { kind: "pack", packId: "Expedition" }, giftLine: packLineOf(packCredits.at(-1)!) },
  ]);

  expect(fragmentCredits).toEqual([]);
  expect(packCredits).toEqual([
    { chainId: "0x1", gameId: 7, realmsId: OWNER, id: "lords:0x999", packId: "Expedition" },
  ]);
});

it("marks a Welcome Pack payment for operator refund when the relay refuses with 409 pack_already_claimed", async () => {
  const { db, stripeWorld, setPackStatus } = await setup();
  setPackStatus(409);

  await handleStripeIntent(
    new Request("https://realms.test/api/shop/stripe/intent", {
      method: "POST",
      body: JSON.stringify({ chain: "0x1", game: 7, target: { kind: "pack", packId: "Welcome" } }),
    }),
    signedIn(OWNER),
    stripeWorld,
  );

  const payload = JSON.stringify({
    type: "payment_intent.succeeded",
    data: {
      object: { id: "pi_direct_1", amount_received: SHOP_PACKS.Welcome.cents, currency: "usd" },
    },
  });
  await handleStripeWebhook(
    new Request("https://realms.test/api/shop/stripe/webhook", {
      method: "POST",
      headers: { "stripe-signature": await signWebhook(payload, CREDS.webhookSecret, NOW) },
      body: payload,
    }),
    stripeWorld,
  );

  const poll = await handleStripePayment(
    new Request("https://realms.test/api/shop/stripe/intent/pi_direct_1"),
    signedIn(OWNER),
    stripeWorld,
  );
  expect([poll.status, await poll.json()]).toEqual([
    409,
    { error: "refund_due", refund: { token: "usd", wei: String(SHOP_PACKS.Welcome.cents) } },
  ]);

  const refunds = (await (await handleShopRefunds(db)).json()) as {
    refunds: { rail: string; transactionHash: string; reason: string }[];
  };
  expect(refunds.refunds).toEqual([
    expect.objectContaining({
      rail: "stripe",
      transactionHash: "pi_direct_1",
      reason: "unfulfilled_already_claimed",
    }),
  ]);
});

it("delivers pending direct fulfillments on the minute settlement loop", async () => {
  const { db, lordsWorld, receipts, packCredits } = await setup();
  let relayUp = false;
  lordsWorld.creditPack = async (credit) => {
    if (!relayUp) return new Response(null, { status: 503 });
    packCredits.push(credit);
    return Response.json({ id: "0x2" });
  };

  const priceResp = await handleFragmentPrice(
    new Request("https://realms.test/api/shop/fragments?chain=0x1&game=7&targetKind=pack&packId=Refills10"),
    signedIn(OWNER),
    {
      db,
      access: async () => true,
      readEntitlements: async () => ({ sealHeld: false, claimedPacks: new Set() }),
      readLordsQuote: async (cents) => lordsFor(cents),
      payee: { token: TOKEN, treasury: TREASURY, veLords: VELORDS },
      now: () => NOW,
    },
  );
  const { quote } = (await priceResp.json()) as { quote: { id: string; lordsWei: string } };
  receipts.set("0x777", payingLords(BigInt(quote.lordsWei)));

  const first = await handleFragmentPay(
    new Request("https://realms.test/api/shop/fragments/pay", {
      method: "POST",
      body: JSON.stringify({ quoteId: quote.id, transactionHash: "0x777" }),
    }),
    signedIn(OWNER),
    lordsWorld,
  );
  expect([first.status, await first.json()]).toEqual([
    202,
    { state: "delivering", target: { kind: "pack", packId: "Refills10" } },
  ]);

  relayUp = true;
  await settleFragmentPayments(lordsWorld);
  const afterCron = await lordsStatus(lordsWorld, "0x777");
  expect([afterCron.status, await afterCron.json()]).toEqual([
    200,
    { state: "delivered", target: { kind: "pack", packId: "Refills10" }, giftLine: packLineOf(packCredits.at(-1)!) },
  ]);
  expect(packCredits).toEqual([{ chainId: "0x1", gameId: 7, realmsId: OWNER, id: "lords:0x777", packId: "Refills10" }]);
});

it("queues an operator refund when a direct Seal fails with 409 seal_already_held or settles after an in-game Seal purchase", async () => {
  const { db, lordsWorld, receipts } = await setup();
  let sealHeld = false;
  lordsWorld.readEntitlements = async () => ({ sealHeld, claimedPacks: new Set<ShopPackId>() });

  const quotePrice = async () =>
    (await (
      await handleFragmentPrice(
        new Request("https://realms.test/api/shop/fragments?chain=0x1&game=7&targetKind=seal"),
        signedIn(OWNER),
        {
          db,
          access: async () => true,
          readEntitlements: lordsWorld.readEntitlements,
          readLordsQuote: async (cents) => lordsFor(cents),
          payee: { token: TOKEN, treasury: TREASURY, veLords: VELORDS },
          now: () => NOW,
        },
      )
    ).json()) as { quote: { id: string; lordsWei: string } };

  const { quote: cronQuote } = await quotePrice();
  const pending = await handleFragmentPay(
    new Request("https://realms.test/api/shop/fragments/pay", {
      method: "POST",
      body: JSON.stringify({ quoteId: cronQuote.id, transactionHash: "0x881" }),
    }),
    signedIn(OWNER),
    lordsWorld,
  );
  expect([pending.status, await pending.json()]).toEqual([202, { state: "delivering" }]);

  sealHeld = true;
  receipts.set("0x881", payingLords(BigInt(cronQuote.lordsWei)));
  await settleFragmentPayments(lordsWorld);

  const cronPoll = await lordsStatus(lordsWorld, "0x881");
  expect([cronPoll.status, await cronPoll.json()]).toEqual([
    409,
    { error: "refund_due", refund: { token: TOKEN, wei: cronQuote.lordsWei } },
  ]);

  sealHeld = false;
  const { quote: relayQuote } = await quotePrice();
  lordsWorld.grantDirectSeal = async () => Response.json({ error: "seal_already_held" }, { status: 409 });
  receipts.set("0x882", payingLords(BigInt(relayQuote.lordsWei)));
  const relayRefused = await handleFragmentPay(
    new Request("https://realms.test/api/shop/fragments/pay", {
      method: "POST",
      body: JSON.stringify({ quoteId: relayQuote.id, transactionHash: "0x882" }),
    }),
    signedIn(OWNER),
    lordsWorld,
  );
  expect([relayRefused.status, await relayRefused.json()]).toEqual([
    409,
    { error: "refund_due", refund: { token: TOKEN, wei: relayQuote.lordsWei } },
  ]);

  const refunds = (await (await handleShopRefunds(db)).json()) as {
    refunds: { rail: string; transactionHash: string; reason: string }[];
  };
  expect(refunds.refunds).toEqual([
    expect.objectContaining({ rail: "lords", transactionHash: "0x881", reason: "unfulfilled_already_held" }),
    expect.objectContaining({ rail: "lords", transactionHash: "0x882", reason: "unfulfilled_already_held" }),
  ]);
});

it("queues unfulfilled_game_ended refunds when the relay refuses Fragments, Pack, or Seal with 409 game_ended", async () => {
  const { db, lordsWorld, receipts } = await setup();
  lordsWorld.creditFragments = async () => Response.json({ error: "game_ended" }, { status: 409 });
  lordsWorld.creditPack = async () => Response.json({ error: "game_ended" }, { status: 409 });
  lordsWorld.grantDirectSeal = async () => Response.json({ error: "game_ended" }, { status: 409 });

  const quoteTarget = async (query: string) =>
    (await (
      await handleFragmentPrice(
        new Request(`https://realms.test/api/shop/fragments?chain=0x1&game=7&${query}`),
        signedIn(OWNER),
        {
          db,
          access: async () => true,
          readEntitlements: lordsWorld.readEntitlements,
          readLordsQuote: async (cents) => lordsFor(cents),
          payee: { token: TOKEN, treasury: TREASURY, veLords: VELORDS },
          now: () => NOW,
        },
      )
    ).json()) as { quote: { id: string; lordsWei: string } };

  for (const [query, txHash] of [
    ["fragments=500", "0x901"],
    ["targetKind=pack&packId=Refills10", "0x902"],
    ["targetKind=seal", "0x903"],
  ] as const) {
    const { quote } = await quoteTarget(query);
    receipts.set(txHash, payingLords(BigInt(quote.lordsWei)));
    const paid = await handleFragmentPay(
      new Request("https://realms.test/api/shop/fragments/pay", {
        method: "POST",
        body: JSON.stringify({ quoteId: quote.id, transactionHash: txHash }),
      }),
      signedIn(OWNER),
      lordsWorld,
    );
    expect([paid.status, await paid.json()]).toEqual([
      409,
      { error: "refund_due", refund: { token: TOKEN, wei: quote.lordsWei } },
    ]);
  }

  const refunds = (await (await handleShopRefunds(db)).json()) as {
    refunds: { rail: string; transactionHash: string; reason: string }[];
  };
  expect(refunds.refunds).toEqual([
    expect.objectContaining({ rail: "lords", transactionHash: "0x901", reason: "unfulfilled_game_ended" }),
    expect.objectContaining({ rail: "lords", transactionHash: "0x902", reason: "unfulfilled_game_ended" }),
    expect.objectContaining({ rail: "lords", transactionHash: "0x903", reason: "unfulfilled_game_ended" }),
  ]);
});

it("stops retrying and queues unfulfilled_refused refunds on permanent 409/400 relay refusals like already_credited, while keeping 503 pending", async () => {
  const { db, lordsWorld, receipts } = await setup();
  let fragmentCalls = 0;
  let packCalls = 0;
  let sealCalls = 0;
  lordsWorld.creditFragments = async () => {
    fragmentCalls += 1;
    return Response.json({ error: "already_credited" }, { status: 409 });
  };
  lordsWorld.creditPack = async () => {
    packCalls += 1;
    return Response.json({ error: "already_credited" }, { status: 409 });
  };
  lordsWorld.grantDirectSeal = async () => {
    sealCalls += 1;
    return Response.json({ error: "already_credited" }, { status: 409 });
  };

  const quoteTarget = async (query: string) =>
    (await (
      await handleFragmentPrice(
        new Request(`https://realms.test/api/shop/fragments?chain=0x1&game=7&${query}`),
        signedIn(OWNER),
        {
          db,
          access: async () => true,
          readEntitlements: lordsWorld.readEntitlements,
          readLordsQuote: async (cents) => lordsFor(cents),
          payee: { token: TOKEN, treasury: TREASURY, veLords: VELORDS },
          now: () => NOW,
        },
      )
    ).json()) as { quote: { id: string; lordsWei: string } };

  for (const [query, txHash] of [
    ["fragments=500", "0x911"],
    ["targetKind=pack&packId=Refills10", "0x912"],
    ["targetKind=seal", "0x913"],
  ] as const) {
    const { quote } = await quoteTarget(query);
    receipts.set(txHash, payingLords(BigInt(quote.lordsWei)));
    const paid = await handleFragmentPay(
      new Request("https://realms.test/api/shop/fragments/pay", {
        method: "POST",
        body: JSON.stringify({ quoteId: quote.id, transactionHash: txHash }),
      }),
      signedIn(OWNER),
      lordsWorld,
    );
    expect([paid.status, await paid.json()]).toEqual([
      409,
      { error: "refund_due", refund: { token: TOKEN, wei: quote.lordsWei } },
    ]);
  }

  await settleFragmentPayments(lordsWorld);
  expect([fragmentCalls, packCalls, sealCalls]).toEqual([1, 1, 1]);

  const refunds = (await (await handleShopRefunds(db)).json()) as {
    refunds: { rail: string; transactionHash: string; reason: string }[];
  };
  expect(refunds.refunds).toEqual([
    expect.objectContaining({ rail: "lords", transactionHash: "0x911", reason: "unfulfilled_refused" }),
    expect.objectContaining({ rail: "lords", transactionHash: "0x912", reason: "unfulfilled_refused" }),
    expect.objectContaining({ rail: "lords", transactionHash: "0x913", reason: "unfulfilled_refused" }),
  ]);

  lordsWorld.creditPack = async () => Response.json({ error: "shard_chain_differs" }, { status: 409 });
  const { quote: chainMismatchQuote } = await quoteTarget("targetKind=pack&packId=Expedition");
  receipts.set("0x914", payingLords(BigInt(chainMismatchQuote.lordsWei)));
  const pending = await handleFragmentPay(
    new Request("https://realms.test/api/shop/fragments/pay", {
      method: "POST",
      body: JSON.stringify({ quoteId: chainMismatchQuote.id, transactionHash: "0x914" }),
    }),
    signedIn(OWNER),
    lordsWorld,
  );
  expect(pending.status).toBe(202);
});

it("keeps a paid credit pending when the relay answers 409 or 400 with a code it does not list as a refusal", async () => {
  const { db, lordsWorld, receipts } = await setup();
  const answers = [
    Response.json({ error: "relay_refusal_added_later" }, { status: 409 }),
    new Response("not json", { status: 400 }),
  ];
  let calls = 0;
  lordsWorld.creditFragments = async () => answers[calls++ % answers.length]!.clone();

  for (const txHash of ["0x921", "0x922"]) {
    const quoted = (await (
      await handleFragmentPrice(
        new Request("https://realms.test/api/shop/fragments?chain=0x1&game=7&fragments=500"),
        signedIn(OWNER),
        {
          db,
          access: async () => true,
          readEntitlements: lordsWorld.readEntitlements,
          readLordsQuote: async (cents) => lordsFor(cents),
          payee: { token: TOKEN, treasury: TREASURY, veLords: VELORDS },
          now: () => NOW,
        },
      )
    ).json()) as { quote: { id: string; lordsWei: string } };
    receipts.set(txHash, payingLords(BigInt(quoted.quote.lordsWei)));
    const paid = await handleFragmentPay(
      new Request("https://realms.test/api/shop/fragments/pay", {
        method: "POST",
        body: JSON.stringify({ quoteId: quoted.quote.id, transactionHash: txHash }),
      }),
      signedIn(OWNER),
      lordsWorld,
    );
    expect(paid.status).toBe(202);
  }

  await settleFragmentPayments(lordsWorld);
  const refunds = (await (await handleShopRefunds(db)).json()) as { refunds: unknown[] };
  expect(refunds.refunds).toEqual([]);
  expect(
    (await db.prepare(`SELECT COUNT(*) AS "pending" FROM "fragment_credits" WHERE "status" = 'pending'`).first())
      ?.pending,
  ).toBe(2);
});

it("lets a player repurchase a once-only Welcome Pack after a pending Stripe payment is fully refunded", async () => {
  const { stripeWorld, externalWorld } = await setup();
  stripeWorld.creditPack = async () => new Response(null, { status: 503 });

  const created = await handleStripeIntent(
    new Request("https://realms.test/api/shop/stripe/intent", {
      method: "POST",
      body: JSON.stringify({ chain: "0x1", game: 7, target: { kind: "pack", packId: "Welcome" } }),
    }),
    signedIn(OWNER),
    stripeWorld,
  );
  expect(created.status).toBe(200);

  const succeededBody = JSON.stringify({
    type: "payment_intent.succeeded",
    data: {
      object: { id: "pi_direct_1", amount_received: SHOP_PACKS.Welcome.cents, currency: "usd" },
    },
  });
  await handleStripeWebhook(
    new Request("https://realms.test/api/shop/stripe/webhook", {
      method: "POST",
      headers: { "stripe-signature": await signWebhook(succeededBody, CREDS.webhookSecret, NOW) },
      body: succeededBody,
    }),
    stripeWorld,
  );

  const refundedBody = JSON.stringify({
    type: "charge.refunded",
    data: {
      object: {
        id: "ch_welcome_1",
        payment_intent: "pi_direct_1",
        refunded: true,
        amount_refunded: SHOP_PACKS.Welcome.cents,
      },
    },
  });
  await handleStripeWebhook(
    new Request("https://realms.test/api/shop/stripe/webhook", {
      method: "POST",
      headers: { "stripe-signature": await signWebhook(refundedBody, CREDS.webhookSecret, NOW + 5) },
      body: refundedBody,
    }),
    stripeWorld,
  );

  const retryStripe = await handleStripeIntent(
    new Request("https://realms.test/api/shop/stripe/intent", {
      method: "POST",
      body: JSON.stringify({ chain: "0x1", game: 7, target: { kind: "pack", packId: "Welcome" } }),
    }),
    signedIn(OWNER),
    stripeWorld,
  );
  expect(retryStripe.status).toBe(200);

  const retryLords = await handleExternalQuote(
    new Request("https://realms.test/api/shop/external/quote", {
      method: "POST",
      body: JSON.stringify({
        chain: "0x1",
        game: 7,
        rail: "evm",
        token: "lords",
        target: { kind: "pack", packId: "Welcome" },
      }),
    }),
    signedIn(OWNER),
    externalWorld,
  );
  expect(retryLords.status).toBe(200);
});

it("keeps direct Pack and Seal fulfillments retryable on transient 409 shard_chain_differs and delivers once the shard matches", async () => {
  const { db, lordsWorld, receipts, packCredits, directSeals } = await setup();
  let shardMismatch = true;
  lordsWorld.creditPack = async (credit) => {
    if (shardMismatch) return Response.json({ error: "shard_chain_differs" }, { status: 409 });
    packCredits.push(credit);
    return Response.json({ id: "0x2" });
  };
  lordsWorld.grantDirectSeal = async (grant) => {
    if (shardMismatch) return Response.json({ error: "shard_chain_differs" }, { status: 409 });
    directSeals.push(grant);
    return Response.json({ granted: true });
  };

  const quoteTarget = async (query: string) =>
    (await (
      await handleFragmentPrice(
        new Request(`https://realms.test/api/shop/fragments?chain=0x1&game=7&${query}`),
        signedIn(OWNER),
        {
          db,
          access: async () => true,
          readEntitlements: lordsWorld.readEntitlements,
          readLordsQuote: async (cents) => lordsFor(cents),
          payee: { token: TOKEN, treasury: TREASURY, veLords: VELORDS },
          now: () => NOW,
        },
      )
    ).json()) as { quote: { id: string; lordsWei: string } };

  const { quote: packQuote } = await quoteTarget("targetKind=pack&packId=Expedition");
  const { quote: sealQuote } = await quoteTarget("targetKind=seal");
  receipts.set("0x951", payingLords(BigInt(packQuote.lordsWei)));
  receipts.set("0x952", payingLords(BigInt(sealQuote.lordsWei)));

  const packPending = await handleFragmentPay(
    new Request("https://realms.test/api/shop/fragments/pay", {
      method: "POST",
      body: JSON.stringify({ quoteId: packQuote.id, transactionHash: "0x951" }),
    }),
    signedIn(OWNER),
    lordsWorld,
  );
  const sealPending = await handleFragmentPay(
    new Request("https://realms.test/api/shop/fragments/pay", {
      method: "POST",
      body: JSON.stringify({ quoteId: sealQuote.id, transactionHash: "0x952" }),
    }),
    signedIn(OWNER),
    lordsWorld,
  );
  expect([packPending.status, await packPending.json()]).toEqual([
    202,
    { state: "delivering", target: { kind: "pack", packId: "Expedition" } },
  ]);
  expect([sealPending.status, await sealPending.json()]).toEqual([
    202,
    { state: "delivering", target: { kind: "seal" } },
  ]);
  expect(((await (await handleShopRefunds(db)).json()) as { refunds: unknown[] }).refunds).toEqual([]);

  shardMismatch = false;
  await settleFragmentPayments(lordsWorld);

  const packDone = await lordsStatus(lordsWorld, "0x951");
  const sealDone = await lordsStatus(lordsWorld, "0x952");
  expect([packDone.status, await packDone.json()]).toEqual([
    200,
    { state: "delivered", target: { kind: "pack", packId: "Expedition" }, giftLine: packLineOf(packCredits.at(-1)!) },
  ]);
  expect([sealDone.status, await sealDone.json()]).toEqual([
    200,
    { state: "delivered", target: { kind: "seal" }, giftLine: sealGiftLine(7) },
  ]);
  expect(packCredits).toEqual([
    { chainId: "0x1", gameId: 7, realmsId: OWNER, id: "lords:0x951", packId: "Expedition" },
  ]);
  expect(directSeals).toEqual([{ chainId: "0x1", gameId: 7, realmsId: OWNER, id: "lords:0x952" }]);
});

it("keeps an old once-only Stripe intent settleable when Stripe refuses cancel", async () => {
  const { db, stripeWorld, packCredits } = await setup();
  let nextIntent = 0;
  stripeWorld.fetchImpl = vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input);
    if (url.endsWith("/cancel")) {
      return Response.json({ error: { message: "already succeeded" } }, { status: 400 });
    }
    if (init?.method !== "POST") {
      const id = url.split("/").pop()!;
      const amount = SHOP_PACKS.Welcome.cents;
      return Response.json({ id, client_secret: `${id}_secret`, status: "processing", amount });
    }
    nextIntent += 1;
    return Response.json({ id: `pi_direct_${nextIntent}`, client_secret: `pi_direct_${nextIntent}_secret` });
  });

  expect(
    (
      await handleStripeIntent(
        new Request("https://realms.test/api/shop/stripe/intent", {
          method: "POST",
          body: JSON.stringify({ chain: "0x1", game: 7, target: { kind: "pack", packId: "Welcome" } }),
        }),
        signedIn(OWNER),
        stripeWorld,
      )
    ).status,
  ).toBe(200);

  expect(
    (
      await handleStripeIntent(
        new Request("https://realms.test/api/shop/stripe/intent", {
          method: "POST",
          body: JSON.stringify({ chain: "0x1", game: 7, target: { kind: "pack", packId: "Welcome" } }),
        }),
        signedIn(OWNER),
        stripeWorld,
      )
    ).status,
  ).toBe(200);

  const firstStatus = await db
    .prepare(`SELECT "status" FROM "stripe_payment_intents" WHERE "intent_id" = 'pi_direct_1'`)
    .first<string>("status");
  expect(firstStatus).toBe("created");

  const payload1 = JSON.stringify({
    type: "payment_intent.succeeded",
    data: {
      object: { id: "pi_direct_1", amount_received: SHOP_PACKS.Welcome.cents, currency: "usd" },
    },
  });
  await handleStripeWebhook(
    new Request("https://realms.test/api/shop/stripe/webhook", {
      method: "POST",
      headers: { "stripe-signature": await signWebhook(payload1, CREDS.webhookSecret, NOW + 1) },
      body: payload1,
    }),
    stripeWorld,
  );
  expect(packCredits).toEqual([
    { chainId: "0x1", gameId: 7, realmsId: OWNER, id: "stripe:pi_direct_1", packId: "Welcome" },
  ]);

  const payload2 = JSON.stringify({
    type: "payment_intent.succeeded",
    data: {
      object: { id: "pi_direct_2", amount_received: SHOP_PACKS.Welcome.cents, currency: "usd" },
    },
  });
  await handleStripeWebhook(
    new Request("https://realms.test/api/shop/stripe/webhook", {
      method: "POST",
      headers: { "stripe-signature": await signWebhook(payload2, CREDS.webhookSecret, NOW + 2) },
      body: payload2,
    }),
    stripeWorld,
  );
  const refunds = (await (await handleShopRefunds(db)).json()) as {
    refunds: { rail: string; transactionHash: string; reason: string }[];
  };
  expect(refunds.refunds).toEqual([
    expect.objectContaining({
      rail: "stripe",
      transactionHash: "pi_direct_2",
      reason: "unfulfilled_already_claimed",
    }),
  ]);
});

it("sells a held Seal or claimed Welcome Pack again as a gift: the payment writes one code of its kind for the buyer and credits nothing", async () => {
  const { db, lordsWorld, receipts, packCredits, directSeals } = await setup({
    sealHeld: true,
    welcomePackClaimed: true,
  });
  const keys = { DB: db, OPERATOR_TOKEN: "operator-secret", BETTER_AUTH_SECRET: "hash-secret" };
  lordsWorld.mintGiftCode = giftCodeMinterOf(keys);
  const price = (query: string) =>
    handleFragmentPrice(
      new Request(`https://realms.test/api/shop/fragments?chain=0x1&game=7&${query}`),
      signedIn(OWNER),
      {
        db,
        access: async () => true,
        readEntitlements: lordsWorld.readEntitlements,
        readLordsQuote: async (cents) => lordsFor(cents),
        payee: { token: TOKEN, treasury: TREASURY, veLords: VELORDS },
        now: () => NOW,
      },
    );
  const pay = async (query: string, transactionHash: string) => {
    const quoted = (await (await price(query)).json()) as { target: unknown; quote: { id: string; lordsWei: string } };
    receipts.set(transactionHash, payingLords(BigInt(quoted.quote.lordsWei)));
    const paid = await handleFragmentPay(
      new Request("https://realms.test/api/shop/fragments/pay", {
        method: "POST",
        body: JSON.stringify({ quoteId: quoted.quote.id, transactionHash }),
      }),
      signedIn(OWNER),
      lordsWorld,
    );
    return { target: quoted.target, paid: (await paid.json()) as { giftEventId?: string } };
  };

  const repeatable = await price("targetKind=pack&packId=Expedition&gift=1");
  expect([repeatable.status, await repeatable.json()]).toEqual([400, { error: "invalid_target" }]);

  const sealGift = await pay("targetKind=seal&gift=1", "0xa1");
  expect(sealGift).toEqual({
    target: { kind: "seal", gift: true },
    paid: {
      state: "delivered",
      target: { kind: "seal", gift: true },
      giftEventId: expect.stringMatching(/^bought:0x1:7:\d+$/),
    },
  });
  const welcomeGift = await pay("targetKind=pack&packId=Welcome&gift=1", "0xa2");
  expect(welcomeGift).toEqual({
    target: { kind: "pack", packId: "Welcome", gift: true },
    paid: {
      state: "delivered",
      target: { kind: "pack", packId: "Welcome", gift: true },
      giftEventId: expect.stringMatching(/^bought:0x1:7:\d+$/),
    },
  });
  await db.prepare(`UPDATE "direct_shop_fulfillments" SET "status" = 'pending'`).run();
  await deliverDirectShopFulfillments(lordsWorld);

  expect([directSeals, packCredits]).toEqual([[], []]);
  const codes = await db
    .prepare(`SELECT "kind", "gifted_by" AS "giftedBy", "owner" FROM "seal_codes" ORDER BY "kind"`)
    .all<{ kind: string; giftedBy: string; owner: string | null }>();
  expect(codes.results).toEqual([
    { kind: "seal", giftedBy: OWNER, owner: null },
    { kind: "welcome-pack", giftedBy: OWNER, owner: null },
  ]);

  const listed = await handleGiftedSealCodes(new Request("https://realms.test/api/seal-code/gifted"), signedIn(OWNER), {
    db,
    secret: keys.OPERATOR_TOKEN,
    hashKey: keys.BETTER_AUTH_SECRET,
    buyerAccount: async () => WALLET,
    games: async () => [],
    fetchShard: fetch,
  });
  const { gifts } = (await listed.json()) as {
    gifts: { eventId: string; kind: string; code: string | null; redeemed: boolean }[];
  };
  expect(gifts.find(({ eventId }) => eventId === sealGift.paid.giftEventId)?.kind).toBe("seal");
  expect(gifts.find(({ eventId }) => eventId === welcomeGift.paid.giftEventId)?.kind).toBe("welcome-pack");
  expect(gifts.map(({ kind, redeemed }) => ({ kind, redeemed })).sort((a, b) => a.kind.localeCompare(b.kind))).toEqual([
    { kind: "seal", redeemed: false },
    { kind: "welcome-pack", redeemed: false },
  ]);
  expect(gifts.every(({ code }) => typeof code === "string" && code.length > 0)).toBe(true);
});

it("sells a held Seal again as a gift by card: the paid intent writes one Seal code for the buyer and grants no Seal", async () => {
  const { db, stripeWorld, directSeals } = await setup({ sealHeld: true, welcomePackClaimed: false });
  stripeWorld.mintGiftCode = giftCodeMinterOf({
    DB: db,
    OPERATOR_TOKEN: "operator-secret",
    BETTER_AUTH_SECRET: "hash-secret",
  });
  const intentFor = (target: object) =>
    handleStripeIntent(
      new Request("https://realms.test/api/shop/stripe/intent", {
        method: "POST",
        body: JSON.stringify({ chain: "0x1", game: 7, target }),
      }),
      signedIn(OWNER),
      stripeWorld,
    );

  const own = await intentFor({ kind: "seal" });
  expect([own.status, await own.json()]).toEqual([409, { error: "seal_already_held" }]);
  const gift = await intentFor({ kind: "seal", gift: true });
  expect([gift.status, await gift.json()]).toEqual([
    200,
    {
      intentId: "pi_direct_1",
      clientSecret: "pi_direct_1_secret",
      fragments: 0,
      cents: SEAL_PRICE_CENTS,
      target: { kind: "seal", gift: true },
    },
  ]);

  const payload = JSON.stringify({
    type: "payment_intent.succeeded",
    data: { object: { id: "pi_direct_1", amount_received: SEAL_PRICE_CENTS, currency: "usd" } },
  });
  const webhook = await handleStripeWebhook(
    new Request("https://realms.test/api/shop/stripe/webhook", {
      method: "POST",
      headers: { "stripe-signature": await signWebhook(payload, CREDS.webhookSecret, NOW) },
      body: payload,
    }),
    stripeWorld,
  );
  expect(webhook.status).toBe(200);
  expect(directSeals).toEqual([]);
  const codes = await db
    .prepare(`SELECT "kind", "gifted_by" AS "giftedBy", "owner" FROM "seal_codes"`)
    .all<{ kind: string; giftedBy: string; owner: string | null }>();
  expect(codes.results).toEqual([{ kind: "seal", giftedBy: OWNER, owner: null }]);

  const poll = await handleStripePayment(
    new Request("https://realms.test/api/shop/stripe/intent/pi_direct_1"),
    signedIn(OWNER),
    stripeWorld,
  );
  expect([poll.status, await poll.json()]).toEqual([
    200,
    {
      state: "delivered",
      target: { kind: "seal", gift: true },
      giftEventId: expect.stringMatching(/^bought:0x1:7:\d+$/),
    },
  ]);
});

it("a Seal bought as a gift by card leaves the buyer free to buy their own Seal", async () => {
  const { db, stripeWorld } = await setup({ sealHeld: false, welcomePackClaimed: false });
  stripeWorld.mintGiftCode = giftCodeMinterOf({
    DB: db,
    OPERATOR_TOKEN: "operator-secret",
    BETTER_AUTH_SECRET: "hash-secret",
  });
  const intentFor = (target: object) =>
    handleStripeIntent(
      new Request("https://realms.test/api/shop/stripe/intent", {
        method: "POST",
        body: JSON.stringify({ chain: "0x1", game: 7, target }),
      }),
      signedIn(OWNER),
      stripeWorld,
    );

  const gift = await intentFor({ kind: "seal", gift: true });
  expect(gift.status).toBe(200);
  const payload = JSON.stringify({
    type: "payment_intent.succeeded",
    data: { object: { id: "pi_direct_1", amount_received: SEAL_PRICE_CENTS, currency: "usd" } },
  });
  const webhook = await handleStripeWebhook(
    new Request("https://realms.test/api/shop/stripe/webhook", {
      method: "POST",
      headers: { "stripe-signature": await signWebhook(payload, CREDS.webhookSecret, NOW) },
      body: payload,
    }),
    stripeWorld,
  );
  expect(webhook.status).toBe(200);

  const own = await intentFor({ kind: "seal" });
  expect([own.status, await own.json()]).toEqual([
    200,
    {
      intentId: "pi_direct_2",
      clientSecret: "pi_direct_2_secret",
      fragments: 0,
      cents: SEAL_PRICE_CENTS,
      target: { kind: "seal" },
    },
  ]);
});

const GIFT_RAILS = [
  ["LORDS for Fragments", "lords", { kind: "fragments", usdCents: 100 }],
  ["LORDS for a pack", "lords", { kind: "pack", packId: "Expedition" }],
  ["a card for Fragments", "card", { kind: "fragments", usdCents: 100 }],
  ["a card for a Seal", "card", { kind: "seal" }],
  ["a card for a Seal given to a friend", "card", { kind: "seal", gift: true }],
] as const;

it.each(GIFT_RAILS)(
  "brings the first purchase gift once, on the next minute, to a payer by %s",
  async (_, rail, target) => {
    const { db, stripeWorld, lordsWorld, receipts } = await setup();
    const creditFirstPurchaseGift = vi.fn(async () => Response.json({ id: "0x3" }));
    const minuteWorld = { ...lordsWorld, creditFirstPurchaseGift };
    const mintGiftCode = async () => {};
    if (rail === "card") {
      const cents = "usdCents" in target ? target.usdCents : SEAL_PRICE_CENTS;
      await handleStripeIntent(
        new Request("https://realms.test/api/shop/stripe/intent", {
          method: "POST",
          body: JSON.stringify({ chain: "0x1", game: 7, target }),
        }),
        signedIn(OWNER),
        stripeWorld,
      );
      const payload = JSON.stringify({
        type: "payment_intent.succeeded",
        data: { object: { id: "pi_direct_1", amount_received: cents, currency: "usd" } },
      });
      await handleStripeWebhook(
        new Request("https://realms.test/api/shop/stripe/webhook", {
          method: "POST",
          headers: { "stripe-signature": await signWebhook(payload, CREDS.webhookSecret, NOW) },
          body: payload,
        }),
        { ...stripeWorld, mintGiftCode },
      );
    } else {
      const query =
        "packId" in target ? `targetKind=pack&packId=${target.packId}` : new URLSearchParams({ fragments: "100" });
      const priced = await handleFragmentPrice(
        new Request(`https://realms.test/api/shop/fragments?chain=0x1&game=7&${query}`),
        signedIn(OWNER),
        {
          db,
          access: async () => true,
          readEntitlements: lordsWorld.readEntitlements,
          readLordsQuote: async (cents) => lordsFor(cents),
          payee: { token: TOKEN, treasury: TREASURY, veLords: VELORDS },
          now: () => NOW,
        },
      );
      const { quote } = (await priced.json()) as { quote: { id: string; lordsWei: string } };
      receipts.set("0x777", payingLords(BigInt(quote.lordsWei)));
      await handleFragmentPay(
        new Request("https://realms.test/api/shop/fragments/pay", {
          method: "POST",
          body: JSON.stringify({ quoteId: quote.id, transactionHash: "0x777" }),
        }),
        signedIn(OWNER),
        lordsWorld,
      );
    }
    await settleFragmentPayments(minuteWorld);
    await settleFragmentPayments(minuteWorld);
    expect(creditFirstPurchaseGift.mock.calls).toEqual([[{ chainId: "0x1", gameId: 7, realmsId: OWNER }]]);
  },
);
