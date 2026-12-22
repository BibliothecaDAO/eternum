import { atomicFragmentReceiptStatements, type PaymentOutcome, type StoreProduct } from "./fragment-payments";
import type { ExternalQuoteRow } from "./external-quotes";
import { queueDirectFulfillmentStatements } from "./shop-targets";

type PurchasedQuote = Pick<
  ExternalQuoteRow,
  "id" | "owner" | "chainId" | "gameId" | "fragments" | "targetKind" | "packId" | "gift" | "createdAt"
>;

export const recordExternalPurchase = (
  db: D1Database,
  product: StoreProduct,
  quote: PurchasedQuote,
  paid: { payer: string | null; paidUnits: bigint },
  outcome: PaymentOutcome,
  receipt: string,
  now: number,
) =>
  db.batch([
    db
      .prepare(`UPDATE "external_payment_quotes" SET "payer" = ?, "paid_units" = ? WHERE "id" = ?`)
      .bind(paid.payer, paid.paidUnits.toString(), quote.id),
    ...(outcome === "fragments" && quote.owner
      ? atomicFragmentReceiptStatements(db, {
          receipt,
          product,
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
              `INSERT INTO "store_receipts" ("receipt", "product", "received_at", "owner", "outcome") VALUES (?, ?, ?, ?, ?)
               ON CONFLICT ("receipt") DO NOTHING`,
            )
            .bind(receipt, product, now, quote.owner, outcome),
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
