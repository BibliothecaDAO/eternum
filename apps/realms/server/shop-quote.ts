export const QUOTE_SECONDS = 180;
export const PRICE_MAX_AGE_SECONDS = 7_200;
export const UNSEEN_PAYMENT_SECONDS = 3_600;
const CLOCK_SKEW_SECONDS = 60;
const PRICE_MOVE_PERCENT = 5n;

export type TokenUnitsReader = (cents: number) => Promise<bigint>;

const priceMovedPastTolerance = (quoted: bigint, current: bigint): boolean =>
  current * 100n > quoted * (100n + PRICE_MOVE_PERCENT) || current * 100n < quoted * (100n - PRICE_MOVE_PERCENT);

export const reusableQuote = <Quote extends { expiresAt: number }>(
  open: Quote | null,
  unitsOf: (quote: Quote) => bigint,
  current: bigint,
  now: number,
): Quote | null => (open && now <= open.expiresAt && !priceMovedPastTolerance(unitsOf(open), current) ? open : null);

export const isInQuoteWindow = (paidAt: number, quote: { createdAt: number; expiresAt: number }): boolean =>
  paidAt >= quote.createdAt - CLOCK_SKEW_SECONDS && paidAt <= quote.expiresAt;

export async function isPaidInQuoteTime(input: {
  paidAt: number;
  createdAt: number;
  expiresAt: number;
  cents: number | null;
  quotedUnits: bigint;
  readUnits: TokenUnitsReader;
}): Promise<boolean> {
  if (isInQuoteWindow(input.paidAt, input)) return true;
  if (input.paidAt < input.createdAt - CLOCK_SKEW_SECONDS) return false;
  if (input.paidAt > input.expiresAt + UNSEEN_PAYMENT_SECONDS || input.cents === null) return false;
  const current = await input.readUnits(input.cents);
  return current * 100n <= input.quotedUnits * (100n + PRICE_MOVE_PERCENT);
}
