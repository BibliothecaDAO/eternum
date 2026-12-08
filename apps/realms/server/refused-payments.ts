import { json } from "./http";

export type RefusedPaymentRail = "lords" | "evm" | "solana" | "layerswap";

export const CLOSED_PAYMENT_OUTCOME = "unfulfilled_closed";

const kept = (reason: string, where: string) =>
  `SELECT k."rail", k."tx_hash" AS "transactionHash", ${reason} AS "reason", NULL AS "payer", NULL AS "token",
   NULL AS "wei", k."owner", k."refused_at" AS "receivedAt"
   FROM "refused_payments" k LEFT JOIN "store_receipts" r ON r."receipt" = k."receipt" WHERE ${where}`;

export const REFUSED_PAYMENT_REVIEWS = kept(`'refused'`, `r."receipt" IS NULL`);

export const CLOSED_PAYMENT_REFUNDS = kept(
  `r."outcome"`,
  `r."outcome" = '${CLOSED_PAYMENT_OUTCOME}' AND r."refund_transaction" IS NULL`,
);

export const keepRefusedPayment = (
  db: D1Database,
  payment: { receipt: string; rail: RefusedPaymentRail; txHash: string; owner: string | null; now: number },
) =>
  db
    .prepare(
      `INSERT INTO "refused_payments" ("receipt", "rail", "tx_hash", "owner", "refused_at") VALUES (?, ?, ?, ?, ?)
       ON CONFLICT ("receipt") DO NOTHING`,
    )
    .bind(payment.receipt, payment.rail, payment.txHash, payment.owner, payment.now);

const keptPayment = (db: D1Database, txHash: string) =>
  db
    .prepare(`SELECT "receipt", "rail" FROM "refused_payments" WHERE "tx_hash" = ?`)
    .bind(txHash)
    .first<{ receipt: string; rail: RefusedPaymentRail }>();

const keptReceipt = async (db: D1Database, txHash: string) => (await keptPayment(db, txHash))?.receipt ?? null;

const recordedReceipt = (db: D1Database, receipt: string) =>
  db
    .prepare(`SELECT "outcome", "refund_transaction" AS "refundTransaction" FROM "store_receipts" WHERE "receipt" = ?`)
    .bind(receipt)
    .first<{ outcome: string; refundTransaction: string | null }>();

const settledElsewhere = (outcome: string) => json({ error: "payment_settled", outcome }, 409);

export async function closeRefusedPayment(db: D1Database, txHash: string) {
  const receipt = await keptReceipt(db, txHash);
  if (!receipt) return null;
  await db
    .prepare(
      `INSERT INTO "store_receipts" ("receipt", "product", "received_at", "outcome")
       SELECT "receipt", "rail", unixepoch(), '${CLOSED_PAYMENT_OUTCOME}' FROM "refused_payments" WHERE "receipt" = ?
       ON CONFLICT ("receipt") DO NOTHING`,
    )
    .bind(receipt)
    .run();
  const recorded = await recordedReceipt(db, receipt);
  if (!recorded) return null;
  return recorded.outcome === CLOSED_PAYMENT_OUTCOME ? json({ closed: txHash }) : settledElsewhere(recorded.outcome);
}

export async function dismissRefusedPayment(db: D1Database, txHash: string) {
  const receipt = await keptReceipt(db, txHash);
  if (!receipt) return null;
  const dismissed = await db
    .prepare(
      `DELETE FROM "refused_payments" WHERE "receipt" = ?1
       AND NOT EXISTS (SELECT 1 FROM "store_receipts" WHERE "receipt" = ?1)`,
    )
    .bind(receipt)
    .run();
  if (dismissed.meta.changes === 1) return json({ dismissed: txHash });
  const recorded = await recordedReceipt(db, receipt);
  return recorded ? settledElsewhere(recorded.outcome) : null;
}

export async function recordRefusedPaymentRefund(
  db: D1Database,
  txHash: string,
  refundTransactionOn: (rail: RefusedPaymentRail) => string | null,
) {
  const kept = await keptPayment(db, txHash);
  if (!kept) return null;
  const { receipt } = kept;
  const refundTransaction = refundTransactionOn(kept.rail);
  if (!refundTransaction) return json({ error: "invalid_refund" }, 400);
  await db
    .prepare(
      `UPDATE "store_receipts" SET "refund_transaction" = ?
       WHERE "receipt" = ? AND "outcome" = '${CLOSED_PAYMENT_OUTCOME}' AND "refund_transaction" IS NULL`,
    )
    .bind(refundTransaction, receipt)
    .run();
  const recorded = await recordedReceipt(db, receipt);
  if (!recorded) return json({ error: "payment_open" }, 409);
  if (recorded.outcome !== CLOSED_PAYMENT_OUTCOME) return settledElsewhere(recorded.outcome);
  return recorded.refundTransaction === refundTransaction
    ? json({ refunded: txHash, refundTransaction })
    : json({ error: "already_refunded", refundTransaction: recorded.refundTransaction }, 409);
}
