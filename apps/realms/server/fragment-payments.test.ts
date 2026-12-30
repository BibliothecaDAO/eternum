import { expect, it } from "vitest";
import { creditIdOf } from "@realms-world/identity/account";
import { splitLordsPayment, veLordsBurnerOf } from "@realms-world/chain";

import type { IdentityAuth } from "./auth";
import type { FragmentCredit } from "./fragment-credit";
import type { RecentTransfer } from "./l2";
import { handleFragmentPrice } from "./fragment-price";
import {
  lordsPayeeOf,
  handleFragmentPay,
  handleFragmentQuoteStatus,
  handleShopRefunded,
  handleShopRefunds,
  settleFragmentPayments,
  type FragmentPaymentWorld,
  type SettledReceipt,
} from "./fragment-payments";
import { UNSEEN_PAYMENT_SECONDS } from "./shop-quote";
import { createTestD1 } from "../../../packages/value-ledger/test-support/d1";
import { seedSettledFragments } from "./fixtures/settled-fragments";
import { migrationStatements } from "./workerd-harness";
import { giftLine } from "@realms-world/identity";

const OWNER = "0xa1";
const OTHER = "0xb2";
const WALLET = "0xb0b";
const TOKEN = "0x55";
const TREASURY = "0x7a";
const VELORDS = "0x91b";
const BURNER = "0xb0e";
const TRANSFER = "0x99cd8bde557814842a3121e8ddfd433a539b8c9f14bf31ebf108d12e6196e9";
const NOW = 1_000_000;
const deliveredFragments = (fragments: number, line: unknown = expect.stringMatching(/^gift-\d+-[0-9a-f]{24}$/)) => ({
  state: "delivered",
  fragments,
  giftLine: line,
  stages: { confirmedAt: expect.any(Number), creditedAt: expect.any(Number) },
});
const paidLine = (receipt: string) => giftLine(7, creditIdOf(receipt));
const WEI_PER_LORDS = 10n ** 18n;

interface Offer {
  id: string;
  lordsWei: string;
  treasuryWei: string;
  veLords: string;
  veLordsWei: string;
  expiresAt: number;
}

const migrated = async () => {
  const db = createTestD1();
  await db.batch(migrationStatements().map((sql) => db.prepare(sql)));
  for (const realmsId of [OWNER, OTHER])
    await db
      .prepare(
        `INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt", "realmsId")
         VALUES (?1, ?1, ?1 || '@realms.test', 1, 1, 1, ?1)`,
      )
      .bind(realmsId)
      .run();
  return db;
};

const signedIn = (realmsId: string) =>
  ({ api: { getSession: async () => ({ user: { realmsId } }) } }) as unknown as IdentityAuth;

const paying = (wei: bigint, from = WALLET, status = "SUCCEEDED", share = VELORDS): SettledReceipt["receipt"] => {
  const split = splitLordsPayment({ treasury: TREASURY, veLords: VELORDS }, wei);
  return {
    execution_status: status,
    finality_status: "ACCEPTED_ON_L2",
    events: [
      {
        from_address: TOKEN,
        keys: [TRANSFER, from, TREASURY],
        data: [`0x${split.treasuryWei.toString(16)}`, "0x0"],
      },
      {
        from_address: TOKEN,
        keys: [TRANSFER, from, share],
        data: [`0x${split.veLordsWei.toString(16)}`, "0x0"],
      },
    ],
  };
};

const ROUTER = "0x4270219d365d6b017231b52e92b3fb5d7c8378b05e9abc97724537a80e93b0f";

const swappedThenSent = (wei: bigint, sentBy: string): SettledReceipt["receipt"] => {
  const split = splitLordsPayment({ treasury: TREASURY, veLords: VELORDS }, wei);
  return {
    execution_status: "SUCCEEDED",
    finality_status: "ACCEPTED_ON_L2",
    events: [
      { from_address: TOKEN, keys: [TRANSFER], data: [ROUTER, WALLET, `0x${wei.toString(16)}`, "0x0"] },
      { from_address: TOKEN, keys: [TRANSFER], data: [sentBy, TREASURY, `0x${split.treasuryWei.toString(16)}`, "0x0"] },
      { from_address: TOKEN, keys: [TRANSFER], data: [sentBy, VELORDS, `0x${split.veLordsWei.toString(16)}`, "0x0"] },
    ],
  };
};

const shop = async () => {
  const db = await migrated();
  const receipts = new Map<string, SettledReceipt>();
  const recent: RecentTransfer[] = [];
  const credits: FragmentCredit[] = [];
  let relayUp = true;
  const market = { lordsPerDollar: 50 };
  const payee = { token: TOKEN, treasury: TREASURY, veLords: VELORDS };
  const readLordsQuote = async (cents: number) =>
    (BigInt(cents) * BigInt(market.lordsPerDollar) * WEI_PER_LORDS) / 100n;
  const world: FragmentPaymentWorld = {
    db,
    readEntitlements: async () => ({ sealHeld: false, claimedPacks: new Set() }),
    readReceipt: async (hash) => receipts.get(hash) ?? null,
    readRecentTransfers: async () => recent,
    readLordsQuote,
    payersOf: async (realmsId) => (realmsId === OWNER ? [WALLET] : []),
    creditFragments: async (credit) => {
      if (!relayUp) return new Response(null, { status: 503 });
      credits.push(credit);
      return Response.json({ id: "0x1" });
    },
    now: () => NOW,
  };
  const quote = async (fragments: number, realmsId = OWNER) => {
    const response = await handleFragmentPrice(
      new Request(`https://realms.test/api/shop/fragments?chain=0x1&game=7&fragments=${fragments}`),
      signedIn(realmsId),
      {
        db,
        access: async () => true,
        readEntitlements: async () => ({ sealHeld: false, claimedPacks: new Set() }),
        readLordsQuote,
        payee,
        now: () => world.now(),
      },
    );
    return [response.status, await response.json()] as [number, { quote: Offer } & Record<string, unknown>];
  };
  const pay = async (quoteId: string, transactionHash: string, realmsId = OWNER) => {
    const response = await handleFragmentPay(
      new Request("https://realms.test/api/shop/fragments/pay", {
        method: "POST",
        body: JSON.stringify({ quoteId, transactionHash }),
      }),
      signedIn(realmsId),
      world,
    );
    return [response.status, await response.json()];
  };
  const status = async (transactionHash: string, realmsId = OWNER) => {
    const paid = await db
      .prepare(`SELECT "id" FROM "fragment_quotes" WHERE "transaction_hash" = ?`)
      .bind(transactionHash)
      .first<{ id: string }>();
    const response = await handleFragmentQuoteStatus(
      new Request(`https://realms.test/api/shop/fragments/quote/${paid?.id}`),
      signedIn(realmsId),
      world,
    );
    return [response.status, await response.json()];
  };
  const settle = (receipt: SettledReceipt["receipt"], timestamp = NOW) => ({ receipt, timestamp });
  return {
    db,
    world,
    market,
    payee,
    receipts,
    recent,
    credits,
    quote,
    pay,
    status,
    settle,
    relay: (up: boolean) => {
      relayUp = up;
    },
  };
};

it("quotes Fragments as a 95/5 treasury and veLords LORDS split, held for three minutes", async () => {
  const { quote } = await shop();
  const [status, body] = await quote(1_000);
  const split = splitLordsPayment({ treasury: TREASURY, veLords: VELORDS }, 500n * WEI_PER_LORDS);
  expect(status).toBe(200);
  expect(body).toEqual({
    fragments: 1_000,
    cents: 1_000,
    quote: {
      id: expect.any(String),
      lordsWei: (500n * WEI_PER_LORDS).toString(),
      token: TOKEN,
      treasury: TREASURY,
      treasuryWei: split.treasuryWei.toString(),
      veLords: VELORDS,
      veLordsWei: split.veLordsWei.toString(),
      expiresAt: NOW + 180,
    },
  });
});

it("names the Lords Burner as production's share, and keeps the whole payment in the treasury where no burner is named", () => {
  expect(lordsPayeeOf({ ENVIRONMENT: "production" }).veLords).toBe(veLordsBurnerOf("production"));
  const staging = lordsPayeeOf({ ENVIRONMENT: "staging" });
  expect(staging.veLords).toBe(staging.treasury);
});

it("credits a quote issued with the reward pool against the pool after new quotes name the burner, and new quotes against the burner", async () => {
  const { quote, pay, payee, receipts, credits, settle } = await shop();
  const [, { quote: before }] = await quote(1_000);
  payee.veLords = BURNER;
  const [, { quote: after }] = await quote(1_000);
  const [, { quote: misdirected }] = await quote(1_000);
  expect([before.veLords, after.veLords]).toEqual([VELORDS, BURNER]);
  receipts.set("0xd1d", settle(paying(BigInt(before.lordsWei), WALLET, "SUCCEEDED", VELORDS)));
  receipts.set("0x9e0", settle(paying(BigInt(after.lordsWei), WALLET, "SUCCEEDED", BURNER)));
  receipts.set("0x9e1", settle(paying(BigInt(misdirected.lordsWei), WALLET, "SUCCEEDED", VELORDS)));
  expect(await pay(before.id, "0xd1d")).toEqual([200, deliveredFragments(1_000)]);
  expect(await pay(after.id, "0x9e0")).toEqual([200, deliveredFragments(1_000)]);
  expect(await pay(misdirected.id, "0x9e1")).toEqual([
    409,
    { error: "refund_due", refund: { token: TOKEN, wei: misdirected.treasuryWei } },
  ]);
  expect(credits).toHaveLength(2);
});

it("quotes and credits the whole payment to the treasury where no burner is named", async () => {
  const { quote, pay, payee, receipts, credits, settle } = await shop();
  payee.veLords = TREASURY;
  const [, { quote: offer }] = await quote(1_000);
  expect(offer).toMatchObject({ treasuryWei: offer.lordsWei, veLords: TREASURY, veLordsWei: "0" });
  receipts.set(
    "0x7ea",
    settle({
      execution_status: "SUCCEEDED",
      finality_status: "ACCEPTED_ON_L2",
      events: [
        {
          from_address: TOKEN,
          keys: [TRANSFER, WALLET, TREASURY],
          data: [`0x${BigInt(offer.lordsWei).toString(16)}`, "0x0"],
        },
      ],
    }),
  );
  expect(await pay(offer.id, "0x7ea")).toEqual([200, deliveredFragments(1_000)]);
  expect(credits).toHaveLength(1);
});

it("gives every checkout its own quote", async () => {
  const { quote } = await shop();
  const [, { quote: phone }] = await quote(1_000);
  const [, { quote: desktop }] = await quote(1_000);
  expect(phone.id).not.toBe(desktop.id);
});

it("credits a payment landed after its quote expired while the market moved it no more than 5%", async () => {
  const { quote, pay, receipts, credits, settle, market } = await shop();
  const [, { quote: offer }] = await quote(100);
  market.lordsPerDollar = 52;
  receipts.set("0x71", settle(paying(BigInt(offer.lordsWei)), offer.expiresAt + 120));
  expect(await pay(offer.id, "0x71")).toEqual([200, deliveredFragments(100)]);
  expect(credits).toHaveLength(1);
});

it("refuses as underpaid when a Starknet tx sends 100% to treasury without the 5% veLords transfer", async () => {
  const { quote, pay, receipts, credits, settle } = await shop();
  const [, { quote: offer }] = await quote(1_000);
  receipts.set(
    "0x555",
    settle({
      execution_status: "SUCCEEDED",
      finality_status: "ACCEPTED_ON_L2",
      events: [
        {
          from_address: TOKEN,
          keys: [TRANSFER, WALLET, TREASURY],
          data: [`0x${BigInt(offer.lordsWei).toString(16)}`, "0x0"],
        },
      ],
    }),
  );
  expect(await pay(offer.id, "0x555")).toEqual([
    409,
    { error: "refund_due", refund: { token: TOKEN, wei: offer.lordsWei } },
  ]);
  expect(credits).toEqual([]);
});

it("delivers a paid quote's Fragments to its game once, under the payment's own id", async () => {
  const { quote, pay, status, receipts, credits, settle } = await shop();
  const [, { quote: offer }] = await quote(1_000);
  receipts.set("0xabc", settle(paying(BigInt(offer.lordsWei))));
  expect(await pay(offer.id, "0xabc")).toEqual([200, deliveredFragments(1_000, paidLine("lords:0xabc"))]);
  expect(await pay(offer.id, "0xABC")).toEqual([200, deliveredFragments(1_000)]);
  expect(await status("0xabc")).toEqual([200, deliveredFragments(1_000)]);
  expect(credits).toEqual([{ chainId: "0x1", gameId: 7, realmsId: OWNER, id: "lords:0xabc", amount: 1_000 }]);
});

it("keeps delivering a payment the chain has not settled or the relay did not take, on the minute, and answers when each happened", async () => {
  const { quote, pay, receipts, credits, settle, relay, world } = await shop();
  const [, { quote: offer }] = await quote(500);
  expect(await pay(offer.id, "0x1")).toEqual([202, { state: "delivering" }]);
  receipts.set("0x1", settle(paying(BigInt(offer.lordsWei))));
  relay(false);
  await settleFragmentPayments(world);
  expect(await pay(offer.id, "0x1")).toEqual([202, { state: "delivering", fragments: 500 }]);
  relay(true);
  world.now = () => NOW + 60;
  await settleFragmentPayments(world);
  await settleFragmentPayments(world);
  expect(await pay(offer.id, "0x1")).toEqual([
    200,
    {
      state: "delivered",
      fragments: 500,
      giftLine: paidLine("lords:0x1"),
      stages: { confirmedAt: NOW, creditedAt: NOW + 60 },
    },
  ]);
  expect(credits.map(({ id }) => id)).toEqual(["lords:0x1"]);
});

it("delivers a swap's LORDS the wallet then sent to the treasury, and refuses LORDS the swap's router sent there itself", async () => {
  const { quote, pay, receipts, credits, settle } = await shop();
  const [, { quote: offer }] = await quote(1_000);
  receipts.set("0x5a", settle(swappedThenSent(BigInt(offer.lordsWei), ROUTER)));
  expect(await pay(offer.id, "0x5a")).toEqual([409, { error: "payment_refused" }]);
  expect(credits).toEqual([]);
  receipts.set("0x5b", settle(swappedThenSent(BigInt(offer.lordsWei), WALLET)));
  expect(await pay(offer.id, "0x5b")).toEqual([200, deliveredFragments(1_000)]);
  expect(credits.map(({ id, amount }) => [id, amount])).toEqual([["lords:0x5b", 1_000]]);
});

const operatorPost = async (db: D1Database, body: Record<string, string>) => {
  const response = await handleShopRefunded(
    new Request("https://realms.test/api/operator/shop/refunds", { method: "POST", body: JSON.stringify(body) }),
    db,
  );
  return [response.status, await response.json()];
};

const refundOf = (db: D1Database, transactionHash: string, refundTransaction: string) =>
  operatorPost(db, { transactionHash, refundTransaction });

const delivered = [409, { error: "payment_settled", outcome: "fragments" }];

const closing = (db: D1Database, transaction: string) => operatorPost(db, { close: transaction });

const listed = async (db: D1Database, list: "refunds" | "reviews") =>
  ((await (await handleShopRefunds(db)).json()) as Record<typeof list, Record<string, unknown>[]>)[list].map(
    ({ rail, transactionHash, reason, owner }) => [rail, transactionHash, reason, owner],
  );

const reviewsOf = (db: D1Database) => listed(db, "reviews");
const refundsOf = (db: D1Database) => listed(db, "refunds");

it("keeps a refused transfer for review until it is closed, then owes its refund until one is recorded, and no quote is paid with it", async () => {
  const { db, quote, pay, receipts, credits, settle } = await shop();
  const [, { quote: first }] = await quote(100);
  const [, { quote: second }] = await quote(100);
  receipts.set("0xab", settle(paying(BigInt(first.lordsWei), "0xe5e")));
  expect(await pay(first.id, "0xab")).toEqual([409, { error: "payment_refused" }]);
  expect(await reviewsOf(db)).toEqual([["lords", "0xab", "refused", OWNER]]);
  receipts.delete("0xab");
  expect(await pay(second.id, "0xab")).toEqual([202, { state: "delivering" }]);
  expect(await reviewsOf(db)).toEqual([["lords", "0xab", "refused", OWNER]]);
  expect(await refundOf(db, "0xab", "0xf2")).toEqual([409, { error: "payment_open" }]);
  expect(await closing(db, "0x00ab")).toEqual([200, { closed: "0xab" }]);
  expect(await closing(db, "0xab")).toEqual([200, { closed: "0xab" }]);
  expect(await operatorPost(db, { dismiss: "0xab" })).toEqual([
    409,
    { error: "payment_settled", outcome: "unfulfilled_closed" },
  ]);
  expect(await closing(db, "0xac")).toEqual([404, { error: "unknown_refund" }]);
  expect(await reviewsOf(db)).toEqual([]);
  expect(await refundsOf(db)).toEqual([["lords", "0xab", "unfulfilled_closed", OWNER]]);
  receipts.set("0xab", settle(paying(BigInt(second.lordsWei))));
  const closedToQuotes = [409, { error: "refund_due", refund: { token: TOKEN, wei: null } }];
  expect(await pay(second.id, "0xab")).toEqual(closedToQuotes);
  expect(await refundsOf(db)).toEqual([["lords", "0xab", "unfulfilled_closed", OWNER]]);
  expect(await refundOf(db, "0xab", "0xf2")).toEqual([200, { refunded: "0xab", refundTransaction: "0xf2" }]);
  expect(await refundOf(db, "0x00ab", "0x00f2")).toEqual([200, { refunded: "0xab", refundTransaction: "0xf2" }]);
  expect(await refundOf(db, "0xab", "0xf3")).toEqual([409, { error: "already_refunded", refundTransaction: "0xf2" }]);
  expect([await reviewsOf(db), await refundsOf(db)]).toEqual([[], []]);
  expect(await pay(second.id, "0xab")).toEqual(closedToQuotes);
  expect(credits).toEqual([]);
});

it("never lists or closes a delivered payment whose quote a stale read of an earlier payment freed", async () => {
  const { db, quote, pay, receipts, settle, credits, world } = await shop();
  const [, { quote: first }] = await quote(100);
  const [, { quote: second }] = await quote(100);
  receipts.set("0xb2", settle(paying(BigInt(first.lordsWei), "0xe5e")));
  expect(await pay(first.id, "0xb2")).toEqual([409, { error: "payment_refused" }]);
  expect(await pay(second.id, "0xa1")).toEqual([202, { state: "delivering" }]);
  receipts.set("0xb2", settle(paying(BigInt(second.lordsWei))));
  const read = world.readReceipt;
  world.readReceipt = async (hash) => {
    if (hash !== "0xa1") return read(hash);
    world.readReceipt = read;
    receipts.set("0xa1", settle(paying(1n, "0xe5e")));
    expect(await pay(second.id, "0xa1")).toEqual([409, { error: "payment_refused" }]);
    expect(await pay(second.id, "0xb2")).toEqual([200, deliveredFragments(100)]);
    return read(hash);
  };
  await settleFragmentPayments(world);
  expect(credits.map(({ id }) => id)).toEqual(["lords:0xb2"]);
  expect(await reviewsOf(db)).toEqual([["lords", "0xa1", "refused", OWNER]]);
  expect(await closing(db, "0xb2")).toEqual(delivered);
});

it("never lists or closes a payment delivered on a second claim of the same quote, when a read of its first frees it", async () => {
  const { db, quote, pay, receipts, settle, credits, world } = await shop();
  const [, { quote: offer }] = await quote(100);
  let payers = ["0xe5e"];
  world.payersOf = async () => payers;
  expect(await pay(offer.id, "0xa1")).toEqual([202, { state: "delivering" }]);
  const read = world.readReceipt;
  world.readReceipt = async (hash) => {
    world.readReceipt = read;
    receipts.set(hash, settle(paying(BigInt(offer.lordsWei))));
    expect(await pay(offer.id, hash)).toEqual([409, { error: "payment_refused" }]);
    payers = [WALLET];
    expect(await pay(offer.id, hash)).toEqual([200, deliveredFragments(100)]);
    return read(hash);
  };
  await settleFragmentPayments(world);
  expect(credits.map(({ id }) => id)).toEqual(["lords:0xa1"]);
  expect(await reviewsOf(db)).toEqual([]);
  expect(await closing(db, "0xa1")).toEqual(delivered);
});

it("delivers nothing on a payment the operator closes while its quote is being confirmed", async () => {
  const { db, quote, pay, receipts, settle, credits, world } = await shop();
  const [, { quote: first }] = await quote(100);
  const [, { quote: second }] = await quote(100);
  receipts.set("0xb3", settle(paying(BigInt(first.lordsWei), "0xe5e")));
  expect(await pay(first.id, "0xb3")).toEqual([409, { error: "payment_refused" }]);
  const read = world.readReceipt;
  world.readReceipt = async () => {
    expect(await closing(db, "0xb3")).toEqual([200, { closed: "0xb3" }]);
    world.readReceipt = read;
    return settle(paying(BigInt(second.lordsWei)));
  };
  expect((await pay(second.id, "0xb3"))[0]).toBe(409);
  expect(credits).toEqual([]);
  expect(await refundsOf(db)).toEqual([["lords", "0xb3", "unfulfilled_closed", OWNER]]);
});

const keptRow = (db: D1Database) =>
  db
    .prepare(
      `INSERT INTO "refused_payments" ("receipt", "rail", "tx_hash", "owner", "refused_at") VALUES ('lords:0xa', 'lords', '0xa', NULL, 1)`,
    )
    .run();

const receiptRow = (db: D1Database, outcome: string, refund: string | null = null) =>
  db
    .prepare(
      `INSERT INTO "store_receipts" ("receipt", "product", "received_at", "outcome", "refund_transaction") VALUES ('lords:0xa', 'lords', 1, ?, ?)`,
    )
    .bind(outcome, refund)
    .run();

it("holds a kept payment in one state: its tables and its lists refuse every other", async () => {
  const { db, quote } = await shop();
  await keptRow(db);
  await expect(keptRow(db)).rejects.toThrow("UNIQUE");
  expect(await refundOf(db, "0xa", "0xf")).toEqual([409, { error: "payment_open" }]);
  for (const outcome of ["fragments", "pack", "seal", "unfulfilled_expired"])
    await expect(receiptRow(db, outcome, "0xf")).rejects.toThrow("CHECK");

  await receiptRow(db, "fragments");
  await expect(receiptRow(db, "unfulfilled_closed")).rejects.toThrow("UNIQUE");
  expect([await reviewsOf(db), await refundsOf(db)]).toEqual([[], []]);
  expect(await closing(db, "0xa")).toEqual(delivered);
  expect(await operatorPost(db, { dismiss: "0xa" })).toEqual(delivered);
  expect(await refundOf(db, "0xa", "0xf")).toEqual(delivered);

  await db.prepare(`DELETE FROM "store_receipts"`).run();
  const [, { quote: offer }] = await quote(100);
  await db.prepare(`UPDATE "fragment_quotes" SET "transaction_hash" = '0xa' WHERE "id" = ?`).bind(offer.id).run();
  expect(await closing(db, "0xa")).toEqual([200, { closed: "0xa" }]);
  expect(await refundsOf(db)).toEqual([["lords", "0xa", "unfulfilled_closed", null]]);
  expect(await refundOf(db, "0xa", "0xf")).toEqual([200, { refunded: "0xa", refundTransaction: "0xf" }]);
  expect(await refundsOf(db)).toEqual([]);
  expect((await db.prepare(`SELECT "refund_transaction" AS "refund" FROM "fragment_quotes"`).all()).results).toEqual([
    { refund: null },
  ]);
  await expect(db.prepare(`UPDATE "store_receipts" SET "outcome" = 'fragments'`).run()).rejects.toThrow("CHECK");

  await db.prepare(`DELETE FROM "store_receipts"`).run();
  await receiptRow(db, "unfulfilled_underpaid");
  expect([await reviewsOf(db), await refundsOf(db)]).toEqual([[], [["lords", "0xa", "unfulfilled_underpaid", OWNER]]]);
  expect(await refundOf(db, "0xa", "0xf")).toEqual([200, { refunded: "0xa", refundTransaction: "0xf" }]);
  expect((await db.prepare(`SELECT "refund_transaction" AS "refund" FROM "store_receipts"`).all()).results).toEqual([
    { refund: null },
  ]);
  expect(await refundsOf(db)).toEqual([]);
});

it("keeps no succeeded transaction that never paid the treasury", async () => {
  const { db, quote, pay, receipts, settle } = await shop();
  const [, { quote: offer }] = await quote(100);
  const transfer = (from: string, to: string) => ({
    ...paying(BigInt(offer.lordsWei)).events![0]!,
    keys: [TRANSFER, from, to],
  });
  for (const [hash, event] of [
    ["0xab", transfer(WALLET, ROUTER)],
    ["0xac", transfer(ROUTER, VELORDS)],
    ["0xad", transfer(TREASURY, WALLET)],
  ] as const) {
    receipts.set(hash, settle({ ...paying(BigInt(offer.lordsWei)), events: [event] }));
    expect(await pay(offer.id, hash)).toEqual([409, { error: "payment_refused" }]);
  }
  expect(await reviewsOf(db)).toEqual([]);
  receipts.set("0xae", settle({ ...paying(1n), events: [{ ...transfer(ROUTER, TREASURY), from_address: "0xbee" }] }));
  expect(await pay(offer.id, "0xae")).toEqual([409, { error: "payment_refused" }]);
  expect(await reviewsOf(db)).toEqual([["lords", "0xae", "refused", OWNER]]);
  expect(await operatorPost(db, { dismiss: "0xae" })).toEqual([200, { dismissed: "0xae" }]);
  expect(await closing(db, "0xae")).toEqual([404, { error: "unknown_refund" }]);
  expect(await reviewsOf(db)).toEqual([]);
  receipts.set("0xae", settle(paying(BigInt(offer.lordsWei))));
  expect(await pay(offer.id, "0xae")).toEqual([200, deliveredFragments(100)]);
});

it("never drops a payment its chain shows, however late it settles, and frees a quote whose payment never shows", async () => {
  const { db, quote, pay, receipts, settle, world } = await shop();
  const [, { quote: shown }] = await quote(100);
  const [, { quote: absent }] = await quote(100);
  expect(await pay(shown.id, "0xab")).toEqual([202, { state: "delivering" }]);
  expect(await pay(absent.id, "0xac")).toEqual([202, { state: "delivering" }]);
  world.isTransactionSeen = async (hash) => hash === "0xab";
  world.now = () => shown.expiresAt + 3_601;
  await settleFragmentPayments(world);
  expect(
    (await db.prepare(`SELECT "id", "transaction_hash" AS "hash" FROM "fragment_quotes" ORDER BY "hash"`).all())
      .results,
  ).toEqual([
    { id: absent.id, hash: null },
    { id: shown.id, hash: "0xab" },
  ]);
  receipts.set("0xab", settle(paying(BigInt(shown.lordsWei), "0xe5e"), shown.expiresAt + 3_600));
  await settleFragmentPayments(world);
  expect(await reviewsOf(db)).toEqual([["lords", "0xab", "refused", OWNER]]);
});

it("refuses a payment that reverted or that no wallet of the account sent, and takes another transaction for the quote", async () => {
  const { db, quote, pay, receipts, credits, settle } = await shop();
  const [, { quote: offer }] = await quote(100);
  const wei = BigInt(offer.lordsWei);
  receipts.set("0x2", settle(paying(wei, "0xe5e")));
  receipts.set("0x3", settle(paying(wei, WALLET, "REVERTED")));
  receipts.set("0x4", settle(paying(wei)));
  expect(await pay(offer.id, "0x2")).toEqual([409, { error: "payment_refused" }]);
  expect(await pay(offer.id, "0x3")).toEqual([409, { error: "payment_refused" }]);
  expect(await pay(offer.id, "0x4")).toEqual([200, deliveredFragments(100)]);
  expect(await pay(offer.id, "0x5")).toEqual([409, { error: "quote_paid" }]);
  expect(credits).toHaveLength(1);
  expect(await reviewsOf(db)).toEqual([["lords", "0x2", "refused", OWNER]]);
});

it("owes a refund for less than the quote or a payment after it expired, and the operator's list names it", async () => {
  const { db, quote, pay, receipts, credits, settle, market } = await shop();
  const [, { quote: short }] = await quote(100);
  const [, { quote: late }] = await quote(100);
  receipts.set("0x6", settle(paying(BigInt(short.lordsWei) - 1n)));
  receipts.set("0x7", settle(paying(BigInt(late.lordsWei)), late.expiresAt + 1));
  market.lordsPerDollar += 10;
  expect(await pay(short.id, "0x6")).toEqual([
    409,
    { error: "refund_due", refund: { token: TOKEN, wei: (BigInt(short.lordsWei) - 1n).toString() } },
  ]);
  expect(await pay(late.id, "0x7")).toEqual([
    409,
    { error: "refund_due", refund: { token: TOKEN, wei: late.lordsWei } },
  ]);
  expect(credits).toEqual([]);
  const refunds = (await (await handleShopRefunds(db)).json()) as { refunds: Record<string, unknown>[] };
  expect(refunds.refunds.map(({ transactionHash, reason, payer }) => [transactionHash, reason, payer])).toEqual([
    ["0x6", "unfulfilled_underpaid", WALLET],
    ["0x7", "unfulfilled_expired", WALLET],
  ]);
});

it("answers an expired quote with nothing paid, and gives up on a payment never seen an hour past its expiry", async () => {
  const { quote, pay, world } = await shop();
  const [, { quote: offer }] = await quote(100);
  const [, { quote: other }] = await quote(100);
  expect(await pay(other.id, "0x9")).toEqual([202, { state: "delivering" }]);
  world.now = () => NOW + 601;
  expect(await pay(offer.id, "0x8")).toEqual([410, { error: "quote_expired" }]);
  world.now = () => NOW + 600 + 3_601;
  await settleFragmentPayments(world);
  expect(await pay(other.id, "0x9")).toEqual([410, { error: "quote_expired" }]);
});

it("counts a refunded payment against no daily limit, and lists a payment whose account was deleted for refund", async () => {
  const { db, quote, pay, receipts, settle, world } = await shop();
  await seedSettledFragments(db, OWNER, 9_000, NOW);
  const [, { quote: short }] = await quote(1_000);
  receipts.set("0xc", settle(paying(BigInt(short.lordsWei) - 1n)));
  await pay(short.id, "0xc");
  expect((await quote(1_000))[0]).toBe(200);
  const [, { quote: offer }] = await quote(100);
  expect(await pay(offer.id, "0xd")).toEqual([202, { state: "delivering" }]);
  await db.prepare(`UPDATE "fragment_quotes" SET "owner" = NULL WHERE "id" = ?`).bind(offer.id).run();
  receipts.set("0xd", settle(paying(BigInt(offer.lordsWei))));
  await settleFragmentPayments(world);
  const refunds = (await (await handleShopRefunds(db)).json()) as { refunds: Record<string, unknown>[] };
  expect(refunds.refunds.map(({ transactionHash, reason }) => [transactionHash, reason])).toEqual([
    ["0xc", "unfulfilled_underpaid"],
    ["0xd", "unfulfilled_deleted"],
  ]);
});

it("lets the payer claim a transfer someone else claimed first without paying it", async () => {
  const { db, quote, pay, receipts, settle } = await shop();
  const [, { quote: theirs }] = await quote(100, OTHER);
  const [, { quote: mine }] = await quote(100);
  receipts.set("0x10", settle(paying(BigInt(mine.lordsWei))));
  expect(await pay(theirs.id, "0x10", OTHER)).toEqual([409, { error: "payment_refused" }]);
  expect(await pay(mine.id, "0x10")).toEqual([200, deliveredFragments(100)]);
  expect(await reviewsOf(db)).toEqual([]);
  expect(await closing(db, "0x10")).toEqual(delivered);
  expect(await refundOf(db, "0x10", "0xf4")).toEqual(delivered);
});

it("delivers a transfer whose block opened before the quote was made", async () => {
  const { quote, pay, receipts, settle } = await shop();
  const [, { quote: offer }] = await quote(100);
  receipts.set("0xe", settle(paying(BigInt(offer.lordsWei)), NOW - 2));
  expect(await pay(offer.id, "0xe")).toEqual([200, deliveredFragments(100)]);
});

it("takes a refund off the operator's list once its transfer is recorded, the same one twice and no other", async () => {
  const { db, quote, pay, receipts, settle } = await shop();
  const [, { quote: short }] = await quote(100);
  const [, { quote: paid }] = await quote(100);
  receipts.set("0x21", settle(paying(BigInt(short.lordsWei) - 1n)));
  receipts.set("0x22", settle(paying(BigInt(paid.lordsWei))));
  await pay(short.id, "0x21");
  await pay(paid.id, "0x22");
  const record = async (body: unknown) => {
    const response = await handleShopRefunded(
      new Request("https://realms.test/api/operator/shop/refunds", { method: "POST", body: JSON.stringify(body) }),
      db,
    );
    return [response.status, await response.json()];
  };
  const listed = async () =>
    ((await (await handleShopRefunds(db)).json()) as { refunds: { transactionHash: string }[] }).refunds.map(
      ({ transactionHash }) => transactionHash,
    );
  expect(await listed()).toEqual(["0x21"]);
  expect(await record({ transactionHash: "0x21" })).toEqual([400, { error: "invalid_refund" }]);
  expect(await record({ transactionHash: "0x22", refundTransaction: "0xf0" })).toEqual([
    404,
    { error: "unknown_refund" },
  ]);
  expect(await record({ transactionHash: "0x99", refundTransaction: "0xf0" })).toEqual([
    404,
    { error: "unknown_refund" },
  ]);
  expect(await listed()).toEqual(["0x21"]);
  const recorded = [200, { refunded: "0x21", refundTransaction: "0xf0" }];
  expect(await record({ transactionHash: "0x21", refundTransaction: "0xF0" })).toEqual(recorded);
  expect(await record({ transactionHash: "0x21", refundTransaction: "0xf0" })).toEqual(recorded);
  expect(await record({ transactionHash: "0x21", refundTransaction: "0xf1" })).toEqual([
    409,
    { error: "already_refunded", refundTransaction: "0xf0" },
  ]);
  expect(await listed()).toEqual([]);
});

it("counts a quote against the day it was made, however late its payment is reported", async () => {
  const { db, quote, pay, receipts, settle, world } = await shop();
  await seedSettledFragments(db, OWNER, 9_000, NOW);
  const [, { quote: first }] = await quote(1_000);
  const [, { quote: second }] = await quote(1_000);
  receipts.set("0xf1", settle(paying(BigInt(first.lordsWei)), NOW + 10));
  receipts.set("0xf2", settle(paying(BigInt(second.lordsWei)), NOW + 10));
  world.now = () => NOW + 40_000;
  expect(await pay(first.id, "0xf1")).toEqual([200, deliveredFragments(1_000)]);
  expect(await pay(second.id, "0xf2")).toEqual([
    409,
    { error: "refund_due", refund: { token: TOKEN, wei: second.lordsWei } },
  ]);
});

it("sells at most 10,000 Fragments an account a day", async () => {
  const { db, quote, pay, receipts, settle } = await shop();
  await seedSettledFragments(db, OWNER, 8_500, NOW);
  const [, { quote: big }] = await quote(1_000);
  receipts.set("0xa", settle(paying(BigInt(big.lordsWei))));
  await pay(big.id, "0xa");
  expect(await quote(1_000)).toEqual([429, { error: "daily_cap", remaining: 500 }]);
  expect((await quote(500))[0]).toBe(200);
  expect((await quote(1_000, OTHER))[0]).toBe(200);
});

it("keeps a quote and its payment to the account that asked, and a transaction to one quote", async () => {
  const { quote, pay, status, receipts, settle } = await shop();
  const [, { quote: mine }] = await quote(100);
  const [, { quote: second }] = await quote(100);
  receipts.set("0xb", settle(paying(BigInt(mine.lordsWei))));
  expect(await pay(mine.id, "0xb", OTHER)).toEqual([404, { error: "unknown_quote" }]);
  await pay(mine.id, "0xb");
  expect(await status("0xb", OTHER)).toEqual([404, { error: "unknown_quote" }]);
  expect(await pay(second.id, "0xb")).toEqual([409, { error: "transaction_used" }]);
});

it("accepts a pending L2 LORDS transaction past quote expiry and records unfulfilled_expired once finalized late", async () => {
  const { db, quote, pay, status, receipts, credits, settle, world, market } = await shop();
  const [, { quote: offer }] = await quote(500);
  market.lordsPerDollar = 60;
  world.now = () => offer.expiresAt + 15;
  world.isTransactionSeen = async (txHash) => txHash === "0x701";

  expect(await pay(offer.id, "0x701")).toEqual([202, { state: "delivering" }]);

  receipts.set("0x701", settle(paying(BigInt(offer.lordsWei)), offer.expiresAt + 5));
  await settleFragmentPayments(world);

  expect(credits).toEqual([]);
  expect(await status("0x701")).toEqual([409, { error: "refund_due", refund: { token: TOKEN, wei: offer.lordsWei } }]);
  const refunds = (await (await handleShopRefunds(db)).json()) as {
    refunds: { rail: string; transactionHash: string; reason: string; wei: string }[];
  };
  expect(refunds.refunds).toEqual([
    expect.objectContaining({
      rail: "lords",
      transactionHash: "0x701",
      reason: "unfulfilled_expired",
      wei: offer.lordsWei,
    }),
  ]);
});

it("refunds a LORDS payment made before its quote, or more than an hour past its expiry", async () => {
  const { quote, pay, receipts, credits, settle, world } = await shop();
  const [, { quote: early }] = await quote(100);
  const [, { quote: late }] = await quote(100);
  receipts.set("0x81", settle(paying(BigInt(early.lordsWei)), NOW - 61));
  receipts.set("0x82", settle(paying(BigInt(late.lordsWei)), late.expiresAt + 3_601));
  expect(await pay(early.id, "0x81")).toEqual([
    409,
    { error: "refund_due", refund: { token: TOKEN, wei: early.lordsWei } },
  ]);
  world.now = () => late.expiresAt + 3_700;
  world.isTransactionSeen = async () => true;
  expect(await pay(late.id, "0x82")).toEqual([
    409,
    { error: "refund_due", refund: { token: TOKEN, wei: late.lordsWei } },
  ]);
  expect(credits).toEqual([]);
});

it("keeps delivering Fragments on the minute when the external rails fail to settle", async () => {
  const { quote, pay, receipts, credits, settle, relay, world } = await shop();
  const [, { quote: offer }] = await quote(100);
  receipts.set("0x91", settle(paying(BigInt(offer.lordsWei))));
  relay(false);
  expect(await pay(offer.id, "0x91")).toEqual([202, { state: "delivering", fragments: 100 }]);
  relay(true);
  world.settleExternal = () => Promise.reject(new Error("evm_rpc_http_503"));
  const quiet = console.error;
  console.error = () => undefined;
  try {
    await settleFragmentPayments(world);
  } finally {
    console.error = quiet;
  }
  expect(credits).toHaveLength(1);
});

it("credits a LORDS payment as soon as its status is read after it lands, without waiting for the minute", async () => {
  const { quote, pay, status, receipts, credits, settle } = await shop();
  const [, { quote: offer }] = await quote(100);
  expect(await pay(offer.id, "0xa1")).toEqual([202, { state: "delivering" }]);
  receipts.set("0xa1", settle(paying(BigInt(offer.lordsWei))));
  expect(await status("0xa1")).toEqual([200, deliveredFragments(100)]);
  expect(credits).toHaveLength(1);
});

const unreported = (hash: string, receipt: SettledReceipt["receipt"]): RecentTransfer[] =>
  (receipt.events ?? []).map((event) => ({ ...event, transaction_hash: hash }));

it("credits a paid quote its client never reported, once, on the minute, and answers the client that reports it later", async () => {
  const { quote, pay, status, world, receipts, recent, credits, settle } = await shop();
  const [, { quote: offer }] = await quote(100);
  const receipt = paying(BigInt(offer.lordsWei));
  receipts.set("0xe", settle(receipt));
  recent.push(...unreported("0xe", receipt));
  await settleFragmentPayments(world);
  await settleFragmentPayments(world);
  expect(credits).toHaveLength(1);
  expect(await status("0xe")).toEqual([200, deliveredFragments(100)]);
  expect(await pay(offer.id, "0xe")).toEqual([200, deliveredFragments(100)]);
  expect(credits).toHaveLength(1);
});

it("claims no quote for a transfer from a wallet the account does not hold, or for an amount no open quote asked", async () => {
  const { quote, status, world, receipts, recent, credits, settle } = await shop();
  const [, { quote: offer }] = await quote(100);
  const stranger = paying(BigInt(offer.lordsWei), OTHER);
  const short = paying(BigInt(offer.lordsWei) - WEI_PER_LORDS);
  receipts.set("0xa", settle(stranger));
  receipts.set("0xb", settle(short));
  recent.push(...unreported("0xa", stranger), ...unreported("0xb", short));
  await settleFragmentPayments(world);
  expect(credits).toEqual([]);
  expect((await status("0xa"))[0]).toBe(404);
  expect((await status("0xb"))[0]).toBe(404);
});

it("claims none of an account's open quotes for different purchases at one price, as the chain cannot say which was paid", async () => {
  const { db, quote, status, world, receipts, recent, credits, settle } = await shop();
  const [, { quote: fragments }] = await quote(100);
  const [, { quote: pack }] = await quote(100);
  await db
    .prepare(`UPDATE "fragment_quotes" SET "target_kind" = 'pack', "pack_id" = 'Welcome' WHERE "id" = ?`)
    .bind(pack.id)
    .run();
  const receipt = paying(BigInt(fragments.lordsWei));
  receipts.set("0xe", settle(receipt));
  recent.push(...unreported("0xe", receipt));
  await settleFragmentPayments(world);
  expect((await status("0xe"))[0]).toBe(404);
  expect(credits).toEqual([]);
});

it("claims one of an account's open quotes for the same purchase at one price, once", async () => {
  const { quote, status, world, receipts, recent, credits, settle } = await shop();
  const [, { quote: first }] = await quote(100);
  await quote(100);
  const receipt = paying(BigInt(first.lordsWei));
  receipts.set("0xe", settle(receipt));
  recent.push(...unreported("0xe", receipt));
  await settleFragmentPayments(world);
  await settleFragmentPayments(world);
  expect(await status("0xe")).toEqual([200, deliveredFragments(100)]);
  expect(credits).toHaveLength(1);
});

it("answers a quote no payment has reached as awaiting, and as expired once its payment window has closed", async () => {
  const { quote, world } = await shop();
  const [, { quote: offer }] = await quote(100);
  const ask = async () => {
    const response = await handleFragmentQuoteStatus(
      new Request(`https://realms.test/api/shop/fragments/quote/${offer.id}`),
      signedIn(OWNER),
      world,
    );
    return [response.status, await response.json()];
  };
  expect(await ask()).toEqual([202, { state: "awaiting" }]);
  world.now = () => offer.expiresAt + UNSEEN_PAYMENT_SECONDS + 1;
  expect(await ask()).toEqual([410, { error: "quote_expired" }]);
});
