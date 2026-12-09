import { LAYERSWAP_DESTINATION } from "@realms-world/chain";

export const QUOTE_SECONDS = 180;
export const SOLANA_BLOCKHASH_SECONDS = 60;
export const PRICE_MAX_AGE_SECONDS = 7_200;
export const UNSEEN_PAYMENT_SECONDS = 3_600;
const CLOCK_SKEW_SECONDS = 60;
const PRICE_MOVE_PERCENT = 5n;

export const EXTERNAL_REFUND_TOKEN = `CASE WHEN q."rail" = 'layerswap'
  THEN q."source_network" || ':${LAYERSWAP_DESTINATION.token}' ELSE q."token" END`;

export type TokenUnitsReader = (cents: number) => Promise<bigint>;

export const isInPaymentWindow = (paidAt: number, quote: { createdAt: number; expiresAt: number }): boolean =>
  paidAt >= quote.createdAt - CLOCK_SKEW_SECONDS && paidAt <= quote.expiresAt + UNSEEN_PAYMENT_SECONDS;

export async function isPaidInQuoteTime(input: {
  paidAt: number;
  createdAt: number;
  expiresAt: number;
  cents: number | null;
  quotedUnits: bigint;
  readUnits: TokenUnitsReader;
}): Promise<boolean> {
  if (!isInPaymentWindow(input.paidAt, input)) return false;
  if (input.paidAt <= input.expiresAt) return true;
  if (input.cents === null) return false;
  const current = await input.readUnits(input.cents);
  return current * 100n <= input.quotedUnits * (100n + PRICE_MOVE_PERCENT);
}
