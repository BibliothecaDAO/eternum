const GIFT_LINE = "gift-";
const CREDIT_KEY_DIGITS = 24;

export const SEAL_CREDIT = "seal";

export const creditKeyOf = (creditId: bigint): string =>
  creditId.toString(16).slice(-CREDIT_KEY_DIGITS).padStart(CREDIT_KEY_DIGITS, "0");

export const giftLine = (gameId: number, creditId: bigint): string => `${GIFT_LINE}${gameId}-${creditKeyOf(creditId)}`;

export const sealGiftLine = (gameId: number): string => `${GIFT_LINE}${gameId}-${SEAL_CREDIT}`;

const INBOX_LINE = `${GIFT_LINE}inbox-`;

export const inboxReadLine = (receivedAt: number): string => `${INBOX_LINE}${receivedAt}`;

const INBOX_TIME = new RegExp(`^${INBOX_LINE}(\\d+)$`);

export const inboxReadUntil = (seen: Iterable<string>): number | null =>
  [...seen].reduce<number | null>((until, line) => {
    const read = INBOX_TIME.exec(line)?.[1];
    return read === undefined ? until : Math.max(until ?? 0, Number(read));
  }, null);

export const isGiftLine = (moment: string): boolean => moment.startsWith(GIFT_LINE);
