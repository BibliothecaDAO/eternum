import { FRAGMENTS_A_DAY } from "@bibliothecadao/types";
import { creditIdOf } from "@realms-world/identity/account";
import {
  evmPaymentRail,
  isRevertedPayment,
  isSettledPayment,
  lordsSplitPaidBy,
  transferOf,
  valuePlaneAddress,
  veLordsBurnerOf,
  type PaymentReceipt,
  type RAIL_PAY_TOKENS,
} from "@realms-world/chain";
import { giftLine, sealGiftLine } from "@realms-world/identity";

import type { IdentityAuth } from "./auth";
import { readDefaultWallet } from "./default-wallets";
import {
  creditFirstPurchaseGiftOf,
  creditFragmentsOf,
  creditPackOf,
  grantDirectSealOf,
  permanentRelayRefusalOutcome,
  type DirectSealGrant,
  type FragmentCredit,
  type PackCredit,
} from "./fragment-credit";
import {
  deliverFirstPurchaseGifts,
  queueFirstPurchaseGiftStatement,
  type FirstPurchaseGiftWorld,
} from "./first-purchase-gift";
import { layerswapRailOf, type IdentityEnv } from "./env";
import { normalizeEvmTxHash } from "./evm-payments";
import { externalPaymentWorldOf, settleExternalPayments } from "./external-payments";
import { json, readBody } from "./http";
import { isPaymentPendingOnL2, readPaymentReceipt, readRecentTransfers, type RecentTransfer } from "./l2";
import { readLinkedWallet } from "./linked-wallet";
import { ekuboQuote, type LordsQuoteReader } from "./lords-price";
import { boughtGiftEventId, giftCodeMinterOf, type BoughtGift } from "./seal-codes";
import { shopEntitlementsOf, type ReadShopEntitlements } from "./shop-game";
import { EXTERNAL_REFUND_TOKEN, isInPaymentWindow, isPaidInQuoteTime, UNSEEN_PAYMENT_SECONDS } from "./shop-quote";
import { claimUnreported, openQuotesOf, type UnreportedPayment, type UnreportedRail } from "./unreported-payments";
import {
  deliverDirectShopFulfillments,
  directTargetConflict,
  queueDirectFulfillmentStatements,
  STRIPE_RESERVATION_SECONDS,
  targetOfRow,
  type DirectShopTarget,
  type DirectShopTargetKind,
} from "./shop-targets";
import {
  CLOSED_PAYMENT_OUTCOME,
  CLOSED_PAYMENT_REFUNDS,
  closeRefusedPayment,
  dismissRefusedPayment,
  keepRefusedPayment,
  recordRefusedPaymentRefund,
  REFUSED_PAYMENT_REVIEWS,
} from "./refused-payments";
import { signedInRealmsId } from "./session";

export const DAY_SECONDS = 86_400;
export const PAYMENT_BODY_BYTES = 1024;

type RailPayTokens = typeof RAIL_PAY_TOKENS;

export type ExternalProduct = {
  [Rail in keyof RailPayTokens]: `${Rail}_${RailPayTokens[Rail][number]}`;
}[keyof RailPayTokens];

export type StoreProduct = "lords" | "stripe" | "layerswap" | ExternalProduct;

export interface LordsPayee {
  token: string;
  treasury: string;
  veLords: string;
}

export interface SettledReceipt {
  receipt: PaymentReceipt;
  timestamp: number;
}

export interface FragmentPaymentWorld {
  db: D1Database;
  readReceipt: (transactionHash: string) => Promise<SettledReceipt | null>;
  isTransactionSeen?: ((transactionHash: string) => Promise<boolean>) | undefined;
  readRecentTransfers: (token: string) => Promise<readonly RecentTransfer[]>;
  payersOf: (realmsId: string) => Promise<string[]>;
  creditFragments: (credit: FragmentCredit) => Promise<Response>;
  creditPack?: ((credit: PackCredit) => Promise<Response>) | undefined;
  creditFirstPurchaseGift?: FirstPurchaseGiftWorld["creditFirstPurchaseGift"];
  grantDirectSeal?: ((grant: DirectSealGrant) => Promise<Response>) | undefined;
  mintGiftCode?: ((gift: BoughtGift) => Promise<void>) | undefined;
  readEntitlements: ReadShopEntitlements;
  settleExternal?: (() => Promise<void>) | undefined;
  readLordsQuote: LordsQuoteReader;
  now: () => number;
}

export const lordsPayeeOf = (env: Pick<IdentityEnv, "ENVIRONMENT">): LordsPayee => {
  const treasury = valuePlaneAddress("treasury", env.ENVIRONMENT);
  return {
    token: valuePlaneAddress("lords", env.ENVIRONMENT),
    treasury,
    veLords: veLordsBurnerOf(env.ENVIRONMENT) ?? treasury,
  };
};

export const fragmentPaymentWorldOf = (
  env: Pick<
    IdentityEnv,
    | "DB"
    | "GUARDIAN"
    | "ENVIRONMENT"
    | "L2_RPC_URL"
    | "EVM_RPC_URL"
    | "VALUE_RELAY"
    | "OPERATOR_TOKEN"
    | "BETTER_AUTH_SECRET"
    | "LAYERSWAP_API_KEY"
    | "LAYERSWAP_WEBHOOK_SECRET"
  >,
): FragmentPaymentWorld => {
  const now = () => Math.floor(Date.now() / 1000);
  return {
    db: env.DB,
    readReceipt: (transactionHash) => readPaymentReceipt(env, transactionHash),
    isTransactionSeen: (transactionHash) => isPaymentPendingOnL2(env, transactionHash),
    readRecentTransfers: (token) => readRecentTransfers(env, token),
    payersOf: async (realmsId) =>
      [
        (await readDefaultWallet(env.DB, realmsId))?.address,
        (await readLinkedWallet(env.DB, realmsId))?.address,
      ].filter((address): address is string => Boolean(address)),
    creditFragments: creditFragmentsOf(env),
    creditPack: creditPackOf(env),
    creditFirstPurchaseGift: creditFirstPurchaseGiftOf(env),
    grantDirectSeal: grantDirectSealOf(env),
    mintGiftCode: giftCodeMinterOf(env),
    readEntitlements: shopEntitlementsOf(env, now),
    settleExternal:
      evmPaymentRail(env.ENVIRONMENT) || layerswapRailOf(env)
        ? () => settleExternalPayments(externalPaymentWorldOf(env))
        : undefined,
    readLordsQuote: ekuboQuote,
    now,
  };
};

interface Quote {
  id: string;
  owner: string | null;
  chainId: string;
  gameId: number;
  fragments: number;
  targetKind: DirectShopTargetKind;
  packId: string | null;
  gift: number;
  cents: number | null;
  lordsWei: string;
  token: string;
  treasury: string;
  treasuryWei: string;
  veLords: string;
  veLordsWei: string;
  expiresAt: number;
  createdAt: number;
  transactionHash: string | null;
  refused: number;
  payers: string | null;
  paidWei: string | null;
}

export type PaymentOutcome =
  | "fragments"
  | "pack"
  | "seal"
  | "unfulfilled_expired"
  | "unfulfilled_underpaid"
  | "unfulfilled_daily_cap"
  | "unfulfilled_deleted"
  | "unfulfilled_already_held"
  | "unfulfilled_already_claimed"
  | "unfulfilled_game_ended"
  | "unfulfilled_refused"
  | "unfulfilled_unquoted"
  | "refunded"
  | "disputed";

const QUOTE_COLUMNS = `"id", "owner", "chain_id" AS "chainId", "game_id" AS "gameId", "fragments",
  "target_kind" AS "targetKind", "pack_id" AS "packId", "gift", "cents", "lords_wei" AS "lordsWei",
  "token", "treasury", "treasury_wei" AS "treasuryWei", "ve_lords" AS "veLords", "ve_lords_wei" AS "veLordsWei",
  "expires_at" AS "expiresAt", "created_at" AS "createdAt", "transaction_hash" AS "transactionHash", "refused", "payers", "paid_wei" AS "paidWei"`;

export async function handleFragmentPay(request: Request, auth: IdentityAuth, world: FragmentPaymentWorld) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const owner = await signedInRealmsId(request, auth);
  if (typeof owner !== "string") return owner;
  const asked = await readPayment(request);
  if (!asked) return json({ error: "invalid_payment" }, 400);
  const quote = await quoteById(world.db, asked.quoteId);
  if (!quote || quote.owner !== owner) return json({ error: "unknown_quote" }, 404);
  if (quote.transactionHash === asked.transactionHash)
    return answerFor(world, await confirmedOrAsRecorded(world, quote));
  if (quote.transactionHash && !quote.refused) return json({ error: "quote_paid" }, 409);
  if (await quoteByTransaction(world.db, asked.transactionHash)) return json({ error: "transaction_used" }, 409);
  if (world.now() > quote.expiresAt) {
    if (!(await isSeenOnChain(world, asked.transactionHash))) return json({ error: "quote_expired" }, 410);
  }
  const payers = await world.payersOf(owner);
  if (!(await claimQuote(world.db, quote.id, asked.transactionHash, payers))) {
    const raced = await quoteById(world.db, quote.id);
    if (raced?.transactionHash === asked.transactionHash)
      return answerFor(world, await confirmedOrAsRecorded(world, raced));
    return json({ error: "quote_paid" }, 409);
  }
  const claimed = await quoteById(world.db, quote.id);
  return answerFor(world, await confirmedOrAsRecorded(world, claimed!));
}

export async function handleFragmentQuoteStatus(request: Request, auth: IdentityAuth, world: FragmentPaymentWorld) {
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  const owner = await signedInRealmsId(request, auth);
  if (typeof owner !== "string") return owner;
  const quote = await quoteById(world.db, decodeURIComponent(new URL(request.url).pathname.split("/").pop() ?? ""));
  if (!quote || quote.owner !== owner) return json({ error: "unknown_quote" }, 404);
  if (quote.transactionHash || quote.refused) return answerFor(world, await confirmedOrAsRecorded(world, quote));
  return isOverdue(world, quote) ? json({ error: "quote_expired" }, 410) : json({ state: "awaiting" }, 202);
}

export async function settleFragmentPayments(world: FragmentPaymentWorld) {
  await claimUnreported(lordsRail(world)).catch((error: unknown) => {
    console.warn("[shop] unreported LORDS payments wait for the next minute", error);
  });
  for (const quote of await unsettledQuotes(world.db)) {
    try {
      const confirmed = await confirmPayment(world, quote);
      if (confirmed.refused || !isOverdue(world, confirmed) || (await outcomeOf(world.db, confirmed))) continue;
      if (!(await isSeenOnChain(world, confirmed.transactionHash!))) await refuse(world.db, confirmed.id);
    } catch (error) {
      console.warn("[shop] a LORDS payment waits for the next minute", quote.transactionHash, error);
    }
  }
  await world.settleExternal?.().catch((error: unknown) => {
    console.error("[shop] external payments wait for the next minute", error);
  });
  await deliverFragmentCredits(world);
  await deliverDirectShopFulfillments(world);
  await deliverFirstPurchaseGifts(world);
}

const lordsRail = (world: FragmentPaymentWorld): UnreportedRail<Quote> => ({
  name: "LORDS",
  openQuotes: () =>
    openQuotesOf<Quote>(
      world.db,
      { table: "fragment_quotes", columns: QUOTE_COLUMNS, paidBy: "transaction_hash" },
      world.now(),
    ),
  recentPayments: async (waiting) => {
    const payments: UnreportedPayment<Quote>[] = [];
    for (const token of new Set(waiting.map((quote) => quote.token)))
      for (const [id, paid] of treasuryPayments(await world.readRecentTransfers(token), waiting))
        payments.push({ id, quoteFor: (open) => quotePaidBy(world, open, id, paid) });
    return payments;
  },
  isHeld: async (transactionHash) => (await quoteByTransaction(world.db, transactionHash)) !== null,
  claim: async (quote, transactionHash) =>
    claimQuote(world.db, quote.id, transactionHash, await world.payersOf(quote.owner!)),
});

interface TreasuryPayment {
  from: bigint;
  to: bigint;
  wei: bigint;
}

const treasuryPayments = (transfers: readonly RecentTransfer[], open: readonly Quote[]) => {
  const treasuries = new Set(open.map((quote) => BigInt(quote.treasury)));
  const payments = new Map<string, TreasuryPayment>();
  for (const event of transfers) {
    const transfer = transferOf(event);
    const transactionHash = transactionSpelling(event.transaction_hash);
    if (!transfer || !transactionHash || !treasuries.has(transfer.to)) continue;
    const held = payments.get(transactionHash);
    payments.set(transactionHash, held ? { ...held, wei: held.wei + transfer.wei } : transfer);
  }
  return payments;
};

const quotePaidBy = async (
  world: FragmentPaymentWorld,
  open: readonly Quote[],
  transactionHash: string,
  paid: TreasuryPayment,
) => {
  const priced = open.filter(
    (quote) => quote.owner && BigInt(quote.treasury) === paid.to && BigInt(quote.treasuryWei) === paid.wei,
  );
  if (priced.length === 0) return null;
  const settled = await world.readReceipt(transactionHash);
  if (!settled) return null;
  for (const owner of new Set(priced.map((quote) => quote.owner!))) {
    const payers = await world.payersOf(owner);
    if (!payers.some((payer) => BigInt(payer) === paid.from)) continue;
    const inWindow = priced
      .filter((candidate) => candidate.owner === owner && isInPaymentWindow(settled.timestamp, candidate))
      .sort((a, b) => b.createdAt - a.createdAt);
    const [quote] = inWindow;
    if (quote && inWindow.every((other) => isSamePurchase(other, quote))) return quote;
  }
  return null;
};

const isSamePurchase = (a: Quote, b: Quote) =>
  a.chainId === b.chainId &&
  a.gameId === b.gameId &&
  a.fragments === b.fragments &&
  a.targetKind === b.targetKind &&
  a.packId === b.packId &&
  a.gift === b.gift;

const QUOTE_OWES_REFUND = `r."outcome" LIKE 'unfulfilled%' AND r."outcome" <> '${CLOSED_PAYMENT_OUTCOME}'`;

export async function handleShopRefunds(db: D1Database) {
  const refunds = await db
    .prepare(
      `SELECT 'lords' AS "rail", q."transaction_hash" AS "transactionHash", r."outcome" AS "reason", q."payer", q."token",
       q."paid_wei" AS "wei", q."owner", r."received_at" AS "receivedAt"
       FROM "store_receipts" r JOIN "fragment_quotes" q ON r."receipt" = 'lords:' || q."transaction_hash"
       WHERE ${QUOTE_OWES_REFUND} AND q."refund_transaction" IS NULL
       UNION ALL
       SELECT q."rail" AS "rail", q."tx_hash" AS "transactionHash", r."outcome" AS "reason", q."payer", ${EXTERNAL_REFUND_TOKEN} AS "token",
       q."paid_units" AS "wei", q."owner", r."received_at" AS "receivedAt"
        FROM "store_receipts" r JOIN "external_payment_quotes" q ON r."receipt" = q."receipt"
        WHERE ${QUOTE_OWES_REFUND} AND r."outcome" <> 'unfulfilled_unquoted' AND q."refund_transaction" IS NULL
       UNION ALL
       SELECT 'stripe' AS "rail", s."intent_id" AS "transactionHash", r."outcome" AS "reason", s."owner" AS "payer", 'usd' AS "token",
       CAST(s."cents" AS TEXT) AS "wei", s."owner", r."received_at" AS "receivedAt"
       FROM "store_receipts" r JOIN "stripe_payment_intents" s ON r."receipt" = 'stripe:' || s."intent_id"
       WHERE r."outcome" LIKE 'unfulfilled%' AND s."refund_id" IS NULL
       UNION ALL
       ${CLOSED_PAYMENT_REFUNDS}
       ORDER BY "receivedAt"`,
    )
    .all();
  const reviews = await db
    .prepare(
      `SELECT q."rail", q."tx_hash" AS "transactionHash", r."outcome" AS "reason", q."payer", q."token",
       q."paid_units" AS "wei", q."owner", r."received_at" AS "receivedAt"
       FROM "store_receipts" r JOIN "external_payment_quotes" q ON r."receipt" = q."receipt"
       WHERE r."outcome" = 'unfulfilled_unquoted' AND q."refund_transaction" IS NULL
       UNION ALL
       ${REFUSED_PAYMENT_REVIEWS}
       ORDER BY "receivedAt"`,
    )
    .all();
  return json({ refunds: refunds.results, reviews: reviews.results });
}

export async function handleShopRefunded(request: Request, db: D1Database) {
  const refund = await readRefund(request);
  if (!refund) return json({ error: "invalid_refund" }, 400);
  if ("close" in refund) return actOnKept(refund.close, (txHash) => closeRefusedPayment(db, txHash));
  if ("dismiss" in refund) return actOnKept(refund.dismiss, (txHash) => dismissRefusedPayment(db, txHash));
  const starknet = await recordLordsRefund(db, refund);
  if (starknet) return starknet;
  const external = await recordExternalRefund(db, refund);
  if (external) return external;
  const stripe = await recordStripeRefund(db, refund);
  if (stripe) return stripe;
  return actOnKept(refund.transactionHash, (txHash) =>
    recordRefusedPaymentRefund(db, txHash, (rail) =>
      rail === "lords"
        ? transactionSpelling(refund.refundTransaction)
        : externalReferenceSpelling(refund.refundTransaction),
    ),
  );
}

async function actOnKept(reference: string, act: (txHash: string) => Promise<Response | null>) {
  for (const txHash of new Set([transactionSpelling(reference), externalReferenceSpelling(reference)])) {
    const answer = txHash ? await act(txHash) : null;
    if (answer) return answer;
  }
  return json({ error: "unknown_refund" }, 404);
}

async function recordLordsRefund(db: D1Database, refund: { transactionHash: string; refundTransaction: string }) {
  const txHash = transactionSpelling(refund.transactionHash);
  const refundTx = transactionSpelling(refund.refundTransaction);
  if (!txHash || !refundTx) return null;
  const owed = await db
    .prepare(
      `SELECT q."refund_transaction" AS "refundTransaction" FROM "fragment_quotes" q
       JOIN "store_receipts" r ON r."receipt" = 'lords:' || q."transaction_hash"
       WHERE q."transaction_hash" = ? AND ${QUOTE_OWES_REFUND}`,
    )
    .bind(txHash)
    .first<{ refundTransaction: string | null }>();
  if (!owed) return null;
  if (owed.refundTransaction && owed.refundTransaction !== refundTx)
    return json({ error: "already_refunded", refundTransaction: owed.refundTransaction }, 409);
  await db
    .prepare(
      `UPDATE "fragment_quotes" SET "refund_transaction" = ? WHERE "transaction_hash" = ? AND "refund_transaction" IS NULL`,
    )
    .bind(refundTx, txHash)
    .run();
  return json({ refunded: txHash, refundTransaction: refundTx });
}

async function recordExternalRefund(db: D1Database, refund: { transactionHash: string; refundTransaction: string }) {
  const refundTx = externalReferenceSpelling(refund.refundTransaction);
  if (!refundTx) return null;
  for (const txHash of new Set([
    externalReferenceSpelling(refund.transactionHash),
    transactionSpelling(refund.transactionHash),
  ])) {
    const answer = txHash ? await recordExternalRefundOf(db, txHash, refundTx) : null;
    if (answer) return answer;
  }
  return null;
}

async function recordExternalRefundOf(db: D1Database, txHash: string, refundTx: string) {
  const owed = await db
    .prepare(
      `SELECT q."refund_transaction" AS "refundTransaction" FROM "external_payment_quotes" q
       JOIN "store_receipts" r ON r."receipt" = q."receipt"
       WHERE q."tx_hash" = ? AND ${QUOTE_OWES_REFUND}`,
    )
    .bind(txHash)
    .first<{ refundTransaction: string | null }>();
  if (!owed) return null;
  if (owed.refundTransaction && owed.refundTransaction !== refundTx)
    return json({ error: "already_refunded", refundTransaction: owed.refundTransaction }, 409);
  await db
    .prepare(
      `UPDATE "external_payment_quotes" SET "refund_transaction" = ? WHERE "tx_hash" = ? AND "refund_transaction" IS NULL`,
    )
    .bind(refundTx, txHash)
    .run();
  return json({ refunded: txHash, refundTransaction: refundTx });
}

async function recordStripeRefund(db: D1Database, refund: { transactionHash: string; refundTransaction: string }) {
  const intentId = stripeIntentSpelling(refund.transactionHash);
  const refundId = stripeRefundSpelling(refund.refundTransaction);
  if (!intentId || !refundId) return null;
  const owed = await db
    .prepare(
      `SELECT s."refund_id" AS "refundId" FROM "stripe_payment_intents" s
       JOIN "store_receipts" r ON r."receipt" = 'stripe:' || s."intent_id"
       WHERE s."intent_id" = ? AND r."outcome" LIKE 'unfulfilled%'`,
    )
    .bind(intentId)
    .first<{ refundId: string | null }>();
  if (!owed) return null;
  if (owed.refundId && owed.refundId !== refundId)
    return json({ error: "already_refunded", refundTransaction: owed.refundId }, 409);
  await db
    .prepare(`UPDATE "stripe_payment_intents" SET "refund_id" = ? WHERE "intent_id" = ? AND "refund_id" IS NULL`)
    .bind(refundId, intentId)
    .run();
  return json({ refunded: intentId, refundTransaction: refundId });
}

const dailyFragmentsSumSql = (
  mode: "reserved" | "committed",
  params: { owner: string; dayStart: string; dayEnd: string; extra: string },
) => {
  const { owner, dayStart, dayEnd, extra } = params;
  if (mode === "committed") {
    return `(
  (SELECT coalesce(sum(q."fragments"), 0) FROM "fragment_quotes" q
   JOIN "store_receipts" r ON r."receipt" = 'lords:' || q."transaction_hash"
   WHERE q."owner" = ${owner} AND q."target_kind" = 'fragments' AND q."refused" = 0
   AND q."created_at" >= ${dayStart} AND q."created_at" < ${dayEnd}
   AND r."outcome" = 'fragments' AND r."receipt" <> ${extra})
  +
  (SELECT coalesce(sum(q."fragments"), 0) FROM "external_payment_quotes" q
   JOIN "store_receipts" r ON r."receipt" = q."receipt"
   WHERE q."owner" = ${owner} AND q."target_kind" = 'fragments' AND q."refused" = 0
   AND q."created_at" >= ${dayStart} AND q."created_at" < ${dayEnd}
   AND r."outcome" = 'fragments' AND r."receipt" <> ${extra})
  +
  (SELECT coalesce(sum(s."fragments"), 0) FROM "stripe_payment_intents" s
   JOIN "store_receipts" r ON r."receipt" = 'stripe:' || s."intent_id"
   WHERE s."owner" = ${owner} AND s."target_kind" = 'fragments'
   AND s."created_at" >= ${dayStart} AND s."created_at" < ${dayEnd}
   AND r."outcome" = 'fragments' AND r."receipt" <> ${extra})
)`;
  }
  return `(
  (SELECT coalesce(sum(q."fragments"), 0) FROM "fragment_quotes" q
   WHERE q."owner" = ${owner} AND q."target_kind" = 'fragments' AND q."transaction_hash" IS NOT NULL AND q."refused" = 0
   AND q."created_at" >= ${dayStart} AND q."created_at" < ${dayEnd}
   AND NOT EXISTS (SELECT 1 FROM "store_receipts" r
     WHERE r."receipt" = 'lords:' || q."transaction_hash" AND r."outcome" <> 'fragments'))
  +
  (SELECT coalesce(sum(q."fragments"), 0) FROM "external_payment_quotes" q
   WHERE q."owner" = ${owner} AND q."target_kind" = 'fragments' AND q."receipt" IS NOT NULL AND q."refused" = 0
   AND q."created_at" >= ${dayStart} AND q."created_at" < ${dayEnd}
   AND NOT EXISTS (SELECT 1 FROM "store_receipts" r
     WHERE r."receipt" = q."receipt" AND r."outcome" <> 'fragments'))
  +
  (SELECT coalesce(sum(s."fragments"), 0) FROM "stripe_payment_intents" s
   WHERE s."owner" = ${owner} AND s."target_kind" = 'fragments'
   AND s."created_at" >= ${dayStart} AND s."created_at" < ${dayEnd}
   AND ((s."status" = 'succeeded' AND NOT EXISTS (SELECT 1 FROM "store_receipts" r
     WHERE r."receipt" = 'stripe:' || s."intent_id" AND r."outcome" <> 'fragments'))
     OR (s."status" = 'created' AND s."created_at" > ${extra})))
)`;
};

export const reservedFragmentsOnDaySql = (
  ownerParam: string,
  dayStartParam: string,
  dayEndParam: string,
  pendingCutoffParam: string,
) =>
  dailyFragmentsSumSql("reserved", {
    owner: ownerParam,
    dayStart: dayStartParam,
    dayEnd: dayEndParam,
    extra: pendingCutoffParam,
  });

export const fragmentsReservedOn = async (db: D1Database, owner: string, moment: number) => {
  const dayStart = moment - (moment % DAY_SECONDS);
  const reserved = await db
    .prepare(`SELECT ${reservedFragmentsOnDaySql("?1", "?2", "?3", "?4")} AS "reserved"`)
    .bind(owner, dayStart, dayStart + DAY_SECONDS, moment - STRIPE_RESERVATION_SECONDS)
    .first<number>("reserved");
  return reserved ?? 0;
};

const confirmedOrAsRecorded = (world: FragmentPaymentWorld, quote: Quote) =>
  confirmPayment(world, quote).catch((error: unknown) => {
    console.warn("[shop] a LORDS payment is confirmed on the next minute", quote.transactionHash, error);
    return quote;
  });

async function confirmPayment(world: FragmentPaymentWorld, quote: Quote): Promise<Quote> {
  if (!quote.transactionHash || quote.refused || (await outcomeOf(world.db, quote))) return quote;
  const settled = await world.readReceipt(quote.transactionHash);
  if (!settled) return quote;
  if (isRevertedPayment(settled.receipt)) return refuse(world.db, quote.id).then(() => ({ ...quote, refused: 1 }));
  if (!isSettledPayment(settled.receipt)) return quote;
  const paid = paymentOf(quote, settled.receipt);
  if (!paid && !paysTreasury(quote, settled.receipt))
    return refuse(world.db, quote.id).then(() => ({ ...quote, refused: 1 }));
  if (!paid) {
    await world.db.batch([
      keepRefusedPayment(world.db, {
        rail: "lords",
        txHash: quote.transactionHash,
        receipt: `lords:${quote.transactionHash}`,
        owner: quote.owner,
        now: world.now(),
      }),
      refusal(world.db, quote.id),
    ]);
    return { ...quote, refused: 1 };
  }
  const outcome = await purchaseOutcome(world, quote, paid, settled.timestamp);
  await recordPurchase(world.db, quote, paid, outcome, world.now());
  const receipt = `lords:${quote.transactionHash}`;
  if (outcome === "fragments") await deliverFragmentCredits(world, receipt);
  if (outcome === "pack" || outcome === "seal") await deliverDirectShopFulfillments(world, receipt);
  return { ...quote, paidWei: paid.wei.toString() };
}

interface VerifiedLordsPayment {
  payer: string;
  wei: bigint;
  treasuryWei: bigint;
  veLordsWei: bigint;
}

const paysTreasury = (quote: Quote, receipt: PaymentReceipt) =>
  (receipt.events ?? []).some((event) => {
    const transfer = transferOf(event);
    return transfer?.to === BigInt(quote.treasury) && transfer.wei > 0n;
  });

function paymentOf(quote: Quote, receipt: PaymentReceipt): VerifiedLordsPayment | null {
  for (const payer of (quote.payers ?? "").split(",").filter(Boolean)) {
    const split = lordsSplitPaidBy(receipt, {
      token: quote.token,
      treasury: quote.treasury,
      veLords: quote.veLords,
      payers: [payer],
    });
    if (split.totalWei > 0n) {
      return { payer, wei: split.totalWei, treasuryWei: split.treasuryWei, veLordsWei: split.veLordsWei };
    }
  }
  return null;
}

export async function settlePurchaseOutcome(
  db: D1Database,
  input: {
    owner: string | null;
    createdAt: number;
    expired: boolean;
    paidEnough: boolean;
    targetKind?: DirectShopTargetKind | undefined;
    packId?: string | null | undefined;
    gift?: boolean | undefined;
    chainId?: string | undefined;
    gameId?: number | undefined;
    receipt?: string | undefined;
    readEntitlements: ReadShopEntitlements;
  },
): Promise<PaymentOutcome> {
  if (!input.owner) return "unfulfilled_deleted";
  if (input.expired) return "unfulfilled_expired";
  if (!input.paidEnough) return "unfulfilled_underpaid";
  const targetKind = input.targetKind ?? "fragments";
  if (targetKind === "pack" || targetKind === "seal") {
    if (input.chainId !== undefined && input.gameId !== undefined) {
      const conflict = await directTargetConflict(db, {
        owner: input.owner,
        game: { chainId: input.chainId, gameId: input.gameId },
        targetKind,
        packId: input.packId ?? null,
        gift: input.gift === true,
        now: input.createdAt,
        includeInFlight: false,
        excludeReceipt: input.receipt,
        readEntitlements: input.readEntitlements,
      });
      if (conflict === "seal_already_held") return "unfulfilled_already_held";
      if (conflict === "pack_already_claimed") return "unfulfilled_already_claimed";
    }
    return targetKind;
  }
  return "fragments";
}

async function purchaseOutcome(
  world: FragmentPaymentWorld,
  quote: Quote,
  paid: VerifiedLordsPayment,
  paidAt: number,
): Promise<PaymentOutcome> {
  return settlePurchaseOutcome(world.db, {
    owner: quote.owner,
    createdAt: quote.createdAt,
    expired: !(await isPaidInQuoteTime({
      paidAt,
      createdAt: quote.createdAt,
      expiresAt: quote.expiresAt,
      cents: quote.cents,
      quotedUnits: BigInt(quote.lordsWei),
      readUnits: world.readLordsQuote,
    })),
    paidEnough: paid.treasuryWei >= BigInt(quote.treasuryWei) && paid.veLordsWei >= BigInt(quote.veLordsWei),
    targetKind: quote.targetKind,
    packId: quote.packId,
    gift: quote.gift === 1,
    chainId: quote.chainId,
    gameId: quote.gameId,
    receipt: `lords:${quote.transactionHash}`,
    readEntitlements: world.readEntitlements,
  });
}

export function atomicFragmentReceiptStatements(
  db: D1Database,
  input: {
    receipt: string;
    product: StoreProduct;
    owner: string;
    fragments: number;
    chainId: string;
    gameId: number;
    createdAt: number;
    now: number;
    guard?: { sql: string; params: readonly unknown[] } | undefined;
  },
): D1PreparedStatement[] {
  const dayStart = input.createdAt - (input.createdAt % DAY_SECONDS);
  const dayEnd = dayStart + DAY_SECONDS;
  const committed = dailyFragmentsSumSql("committed", {
    owner: "?4",
    dayStart: "?5",
    dayEnd: "?6",
    extra: "?1",
  });
  const whereClause = input.guard ? `WHERE ${input.guard.sql}` : "";
  return [
    db
      .prepare(
        `INSERT INTO "store_receipts" ("receipt", "product", "received_at", "owner", "outcome")
         SELECT ?1, ?2, ?3, ?4,
           CASE WHEN (${committed}) + ?7 <= ?8 THEN 'fragments' ELSE 'unfulfilled_daily_cap' END
         ${whereClause}
         ON CONFLICT ("receipt") DO NOTHING`,
      )
      .bind(
        input.receipt,
        input.product,
        input.now,
        input.owner,
        dayStart,
        dayEnd,
        input.fragments,
        FRAGMENTS_A_DAY,
        ...(input.guard?.params ?? []),
      ),
    db
      .prepare(
        `INSERT INTO "fragment_credits" ("receipt", "owner", "fragments", "created_at", "chain_id", "game_id")
         SELECT ?1, ?2, ?3, ?4, ?5, ?6
         WHERE EXISTS (SELECT 1 FROM "store_receipts" WHERE "receipt" = ?1 AND "outcome" = 'fragments')
         ON CONFLICT ("receipt") DO NOTHING`,
      )
      .bind(input.receipt, input.owner, input.fragments, input.now, input.chainId, input.gameId),
    queueFirstPurchaseGiftStatement(db, input),
  ];
}

const recordPurchase = (
  db: D1Database,
  quote: Quote,
  paid: { payer: string; wei: bigint },
  outcome: PaymentOutcome,
  now: number,
) => {
  const receipt = `lords:${quote.transactionHash}`;
  return db.batch([
    db
      .prepare(`UPDATE "fragment_quotes" SET "payer" = ?, "paid_wei" = ? WHERE "id" = ?`)
      .bind(paid.payer, paid.wei.toString(), quote.id),
    ...(outcome === "fragments" && quote.owner
      ? atomicFragmentReceiptStatements(db, {
          receipt,
          product: "lords",
          owner: quote.owner,
          fragments: quote.fragments,
          chainId: quote.chainId,
          gameId: quote.gameId,
          createdAt: quote.createdAt,
          now,
        })
      : [
          db
            .prepare(
              `INSERT INTO "store_receipts" ("receipt", "product", "received_at", "owner", "outcome") VALUES (?, 'lords', ?, ?, ?)
               ON CONFLICT ("receipt") DO NOTHING`,
            )
            .bind(receipt, now, quote.owner, outcome),
          ...((outcome === "pack" || outcome === "seal") && quote.owner
            ? [
                ...queueDirectFulfillmentStatements(db, {
                  receipt,
                  owner: quote.owner,
                  chainId: quote.chainId,
                  gameId: quote.gameId,
                  targetKind: outcome,
                  packId: quote.packId,
                  gift: quote.gift === 1,
                  now,
                }),
              ]
            : []),
        ]),
  ]);
};

export async function deliverFragmentCredits(
  world: Pick<FragmentPaymentWorld, "db" | "creditFragments" | "now">,
  only?: string,
) {
  const pending = await world.db
    .prepare(
      `SELECT "receipt", "owner", "fragments", "chain_id" AS "chainId", "game_id" AS "gameId" FROM "fragment_credits"
       WHERE "status" = 'pending' AND "chain_id" IS NOT NULL AND (?1 IS NULL OR "receipt" = ?1) ORDER BY "created_at"`,
    )
    .bind(only ?? null)
    .all<{ receipt: string; owner: string; fragments: number; chainId: string; gameId: number }>();
  for (const credit of pending.results) {
    const sent = await world
      .creditFragments({
        chainId: credit.chainId,
        gameId: credit.gameId,
        realmsId: credit.owner,
        id: credit.receipt,
        amount: credit.fragments,
      })
      .catch(() => null);
    if (sent?.ok) {
      await world.db
        .prepare(`UPDATE "fragment_credits" SET "status" = 'delivered', "delivered_at" = ? WHERE "receipt" = ?`)
        .bind(world.now(), credit.receipt)
        .run();
    } else if (sent) {
      const outcome = await permanentRelayRefusalOutcome("fragments", sent);
      if (outcome) {
        await world.db.batch([
          world.db.prepare(`DELETE FROM "fragment_credits" WHERE "receipt" = ?`).bind(credit.receipt),
          world.db
            .prepare(`UPDATE "store_receipts" SET "outcome" = ? WHERE "receipt" = ?`)
            .bind(outcome, credit.receipt),
        ]);
      }
    }
  }
}

const giftCodeOfDelivery = async (
  receipt: string,
  fulfillment: { chainId: string; gameId: number; gift: number },
): Promise<{ giftEventId?: string }> =>
  fulfillment.gift === 1 ? { giftEventId: await boughtGiftEventId({ receipt, ...fulfillment }) } : {};

const ownDeliveryLine = (
  receipt: string,
  outcome: "pack" | "seal",
  fulfillment: { gameId: number; gift: number },
): { giftLine?: string } => {
  if (fulfillment.gift === 1) return {};
  return {
    giftLine: outcome === "seal" ? sealGiftLine(fulfillment.gameId) : giftLine(fulfillment.gameId, creditIdOf(receipt)),
  };
};

export async function paymentStatusResponse(
  db: D1Database,
  input: {
    receipt: string | null;
    refused: boolean;
    fragments: number;
    target?: DirectShopTarget | undefined;
    refund: { token: string; wei: string | null };
    progress?: { confirmations: number; needed: number } | undefined;
  },
): Promise<Response> {
  const outcome = input.receipt
    ? await db
        .prepare(`SELECT "outcome" FROM "store_receipts" WHERE "receipt" = ?`)
        .bind(input.receipt)
        .first<PaymentOutcome>("outcome")
    : null;
  if (outcome) {
    if (outcome === "fragments") {
      const credit = await db
        .prepare(
          `SELECT c."status", c."game_id" AS "gameId", r."received_at" AS "confirmedAt", c."delivered_at" AS "creditedAt"
           FROM "fragment_credits" c JOIN "store_receipts" r ON r."receipt" = c."receipt" WHERE c."receipt" = ?`,
        )
        .bind(input.receipt!)
        .first<{ status: string; gameId: number; confirmedAt: number; creditedAt: number | null }>();
      return credit?.status === "delivered"
        ? json(
            {
              state: "delivered",
              fragments: input.fragments,
              stages: { confirmedAt: credit.confirmedAt, creditedAt: credit.creditedAt },
              giftLine: giftLine(credit.gameId, creditIdOf(input.receipt!)),
            },
            200,
          )
        : json({ state: "delivering", fragments: input.fragments }, 202);
    }
    if (outcome === "pack" || outcome === "seal") {
      const fulfillment = await db
        .prepare(
          `SELECT "status", "chain_id" AS "chainId", "game_id" AS "gameId", "gift" FROM "direct_shop_fulfillments" WHERE "receipt" = ?`,
        )
        .bind(input.receipt!)
        .first<{ status: string; chainId: string; gameId: number; gift: number }>();
      if (fulfillment?.status === "refused") return json({ error: "refund_due", refund: input.refund }, 409);
      if (fulfillment?.status !== "delivered") return json({ state: "delivering", target: input.target }, 202);
      return json(
        {
          state: "delivered",
          target: input.target,
          ...(await giftCodeOfDelivery(input.receipt!, fulfillment)),
          ...ownDeliveryLine(input.receipt!, outcome, fulfillment),
        },
        200,
      );
    }
    return json({ error: "refund_due", refund: input.refund }, 409);
  }
  if (input.refused) return json({ error: "payment_refused" }, 409);
  return json({ state: "delivering", ...(input.progress ? { progress: input.progress } : {}) }, 202);
}

const answerFor = (world: FragmentPaymentWorld, quote: Quote) =>
  paymentStatusResponse(world.db, {
    receipt: quote.transactionHash ? `lords:${quote.transactionHash}` : null,
    refused: Boolean(quote.refused),
    fragments: quote.fragments,
    target: quote.targetKind !== "fragments" ? targetOfRow(quote) : undefined,
    refund: { token: quote.token, wei: quote.paidWei },
  });

const outcomeOf = (db: D1Database, quote: Quote) =>
  db
    .prepare(`SELECT "outcome" FROM "store_receipts" WHERE "receipt" = ?`)
    .bind(`lords:${quote.transactionHash}`)
    .first<PaymentOutcome>("outcome");

const quoteById = (db: D1Database, id: string) =>
  db.prepare(`SELECT ${QUOTE_COLUMNS} FROM "fragment_quotes" WHERE "id" = ?`).bind(id).first<Quote>();

const quoteByTransaction = (db: D1Database, transactionHash: string) =>
  db
    .prepare(`SELECT ${QUOTE_COLUMNS} FROM "fragment_quotes" WHERE "transaction_hash" = ?`)
    .bind(transactionHash)
    .first<Quote>();

const unsettledQuotes = async (db: D1Database) =>
  (
    await db
      .prepare(
        `SELECT ${QUOTE_COLUMNS} FROM "fragment_quotes" q WHERE "transaction_hash" IS NOT NULL AND "refused" = 0
         AND NOT EXISTS (SELECT 1 FROM "store_receipts" r WHERE r."receipt" = 'lords:' || q."transaction_hash")`,
      )
      .all<Quote>()
  ).results;

const claimQuote = async (db: D1Database, id: string, transactionHash: string, payers: readonly string[]) =>
  (
    await db
      .prepare(
        `UPDATE "fragment_quotes" SET "transaction_hash" = ?, "refused" = 0, "payers" = ? WHERE "id" = ?
         AND ("transaction_hash" IS NULL OR "refused" = 1)`,
      )
      .bind(transactionHash, payers.join(","), id)
      .run()
  ).meta.changes === 1;

const refusal = (db: D1Database, id: string) =>
  db.prepare(`UPDATE "fragment_quotes" SET "refused" = 1, "transaction_hash" = NULL WHERE "id" = ?`).bind(id);

const refuse = (db: D1Database, id: string) => refusal(db, id).run();

const isOverdue = (world: FragmentPaymentWorld, quote: Quote) => world.now() > quote.expiresAt + UNSEEN_PAYMENT_SECONDS;

const isSeenOnChain = async (world: FragmentPaymentWorld, transactionHash: string) =>
  (await world.readReceipt(transactionHash)) !== null || ((await world.isTransactionSeen?.(transactionHash)) ?? false);

const readPayment = async (request: Request) => {
  try {
    const body = JSON.parse(await readBody(request, PAYMENT_BODY_BYTES)) as Record<string, unknown>;
    const transactionHash = transactionSpelling(body.transactionHash);
    return typeof body.quoteId === "string" && transactionHash ? { quoteId: body.quoteId, transactionHash } : null;
  } catch {
    return null;
  }
};

const readRefund = async (request: Request) => {
  try {
    const body = JSON.parse(await readBody(request, PAYMENT_BODY_BYTES)) as Record<string, unknown>;
    const close = refundReferenceSpelling(body.close);
    if (close) return { close };
    const dismiss = refundReferenceSpelling(body.dismiss);
    if (dismiss) return { dismiss };
    const transactionHash = refundReferenceSpelling(body.transactionHash);
    const refundTransaction = refundReferenceSpelling(body.refundTransaction);
    return transactionHash && refundTransaction ? { transactionHash, refundTransaction } : null;
  } catch {
    return null;
  }
};

export const transactionSpelling = (value: unknown) =>
  typeof value === "string" && /^0x[0-9a-fA-F]{1,64}$/.test(value) ? `0x${BigInt(value).toString(16)}` : null;

const solanaSignatureSpelling = (value: unknown): string | null =>
  typeof value === "string" && /^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(value) ? value : null;

const externalReferenceSpelling = (value: unknown) => normalizeEvmTxHash(value) ?? solanaSignatureSpelling(value);

export const stripeIntentSpelling = (value: unknown) =>
  typeof value === "string" && /^pi_[A-Za-z0-9_]+$/.test(value) ? value : null;

const stripeRefundSpelling = (value: unknown) =>
  typeof value === "string" && /^re_[A-Za-z0-9_]+$/.test(value) ? value : null;

const stripeReferenceSpelling = (value: unknown) => stripeIntentSpelling(value) ?? stripeRefundSpelling(value);

const refundReferenceSpelling = (value: unknown) =>
  externalReferenceSpelling(value) ?? transactionSpelling(value) ?? stripeReferenceSpelling(value);
