import type { PaymentOutcome } from "./fragment-payments";
import { EXTERNAL_REFUND_TOKEN } from "./shop-quote";
import type { DirectShopTargetKind } from "./shop-targets";

const QUOTE_RAILS = ["evm", "layerswap"] as const;

export type QuoteRail = (typeof QUOTE_RAILS)[number];

export interface ExternalQuoteRow {
  id: string;
  owner: string | null;
  chainId: string;
  gameId: number;
  fragments: number;
  targetKind: DirectShopTargetKind;
  packId: string | null;
  gift: number;
  cents: number;
  rail: QuoteRail;
  networkChainId: number | null;
  token: string;
  treasury: string;
  units: string;
  expiresAt: number;
  createdAt: number;
  txHash: string | null;
  receipt: string | null;
  refused: number;
  payer: string | null;
  paidUnits: string | null;
  reportedTxHash: string | null;
  swapId: string | null;
  sourceAddress: string | null;
  refundToken: string;
}

export type RailQuote<Rail extends QuoteRail> = ExternalQuoteRow &
  (Rail extends "layerswap" ? { rail: "layerswap"; swapId: string } : { rail: Rail });

type AnyRailQuote = { [Rail in QuoteRail]: RailQuote<Rail> }[QuoteRail];

const COLUMNS = `q."id", q."owner", q."chain_id" AS "chainId", q."game_id" AS "gameId", q."fragments",
  q."target_kind" AS "targetKind", q."pack_id" AS "packId", q."gift", q."cents", q."rail",
  q."network_chain_id" AS "networkChainId", q."token", q."treasury", q."units", q."expires_at" AS "expiresAt",
  q."created_at" AS "createdAt", q."tx_hash" AS "txHash", q."receipt", q."refused", q."payer",
  q."paid_units" AS "paidUnits", q."reported_tx_hash" AS "reportedTxHash", q."swap_id" AS "swapId",
  q."source_address" AS "sourceAddress", ${EXTERNAL_REFUND_TOKEN} AS "refundToken"`;

const selectRailQuotes = (db: D1Database, rail: QuoteRail, condition: string, values: readonly unknown[]) =>
  db
    .prepare(`SELECT ${COLUMNS} FROM "external_payment_quotes" q WHERE q."rail" = ?1 AND ${condition}`)
    .bind(rail, ...values);

export const railQuote = <Rail extends QuoteRail>(
  db: D1Database,
  rail: Rail,
  condition: string,
  ...values: unknown[]
): Promise<RailQuote<Rail> | null> => selectRailQuotes(db, rail, condition, values).first<RailQuote<Rail>>();

export const railQuotes = async <Rail extends QuoteRail>(
  db: D1Database,
  rail: Rail,
  condition: string,
  ...values: unknown[]
): Promise<RailQuote<Rail>[]> => (await selectRailQuotes(db, rail, condition, values).all<RailQuote<Rail>>()).results;

export const quoteById = (db: D1Database, id: string): Promise<AnyRailQuote | null> =>
  db
    .prepare(
      `SELECT ${COLUMNS} FROM "external_payment_quotes" q
       WHERE q."rail" IN (${QUOTE_RAILS.map((rail) => `'${rail}'`).join(", ")}) AND q."id" = ?`,
    )
    .bind(id)
    .first<AnyRailQuote>();

export const quoteOutcome = (db: D1Database, quote: Pick<ExternalQuoteRow, "receipt">) =>
  quote.receipt
    ? db
        .prepare(`SELECT "outcome" FROM "store_receipts" WHERE "receipt" = ?`)
        .bind(quote.receipt)
        .first<PaymentOutcome>("outcome")
    : Promise.resolve(null);
