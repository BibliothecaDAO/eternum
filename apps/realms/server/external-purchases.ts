import { atomicFragmentReceiptStatements, type PaymentOutcome, type StoreProduct } from "./fragment-payments";
import { queueDirectFulfillmentStatement, type DirectShopTargetKind } from "./shop-targets";

interface PurchasedQuote {
  id: string;
  owner: string | null;
  chainId: string;
  gameId: number;
  fragments: number;
  targetKind: DirectShopTargetKind;
  packId: string | null;
  gift: number;
  createdAt: number;
}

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
                queueDirectFulfillmentStatement(db, {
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
