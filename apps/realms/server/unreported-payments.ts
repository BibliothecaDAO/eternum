import { UNSEEN_PAYMENT_SECONDS } from "./shop-quote";

export interface UnreportedPayment<Quote> {
  readonly id: string;
  readonly quoteFor: (waiting: readonly Quote[]) => Promise<Quote | null>;
}

export interface UnreportedRail<Quote> {
  readonly name: string;
  readonly openQuotes: () => Promise<Quote[]>;
  readonly recentPayments: (waiting: readonly Quote[]) => Promise<readonly UnreportedPayment<Quote>[]>;
  readonly isHeld: (paymentId: string) => Promise<boolean>;
  readonly claim: (quote: Quote, paymentId: string) => Promise<boolean>;
  readonly markRead?: () => Promise<void>;
}

export async function claimUnreported<Quote>(rail: UnreportedRail<Quote>): Promise<void> {
  const waiting = await rail.openQuotes();
  if (waiting.length === 0) return;
  let unread = 0;
  for (const payment of await rail.recentPayments(waiting)) {
    if (waiting.length === 0) break;
    try {
      if (await rail.isHeld(payment.id)) continue;
      const quote = await payment.quoteFor(waiting);
      if (quote && (await rail.claim(quote, payment.id))) waiting.splice(waiting.indexOf(quote), 1);
    } catch (error) {
      unread += 1;
      console.warn(`[shop] an unreported ${rail.name} payment waits for the next minute`, payment.id, error);
    }
  }
  if (unread === 0) await rail.markRead?.();
}

export const openQuoteCondition = (paidBy: string, now: number) => ({
  condition: `"${paidBy}" IS NULL AND "owner" IS NOT NULL AND "expires_at" >= ?`,
  since: now - UNSEEN_PAYMENT_SECONDS,
});

export const openQuotesOf = async <Quote>(
  db: D1Database,
  quotes: { table: string; columns: string; paidBy: string },
  now: number,
): Promise<Quote[]> => {
  const open = openQuoteCondition(quotes.paidBy, now);
  return (
    await db
      .prepare(`SELECT ${quotes.columns} FROM "${quotes.table}" WHERE ${open.condition}`)
      .bind(open.since)
      .all<Quote>()
  ).results;
};
