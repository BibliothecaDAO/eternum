const GIFT_LINE = "gift-";
const CREDIT_KEY_DIGITS = 24;

export const SEAL_CREDIT = "seal";

export const creditKeyOf = (creditId: bigint): string =>
  creditId.toString(16).slice(-CREDIT_KEY_DIGITS).padStart(CREDIT_KEY_DIGITS, "0");

export const giftLine = (gameId: number, creditId: bigint): string => `${GIFT_LINE}${gameId}-${creditKeyOf(creditId)}`;

export const sealGiftLine = (gameId: number): string => `${GIFT_LINE}${gameId}-${SEAL_CREDIT}`;

export const isGiftLine = (moment: string): boolean => moment.startsWith(GIFT_LINE);
