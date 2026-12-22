export const FRAGMENT_CENTS = 1;
export const SEAL_PRICE_CENTS = 999;
export const FRAGMENTS_A_DAY = 10_000;
export const FRIEND_FRAGMENTS = 100;
export const LEADER_EXTRA_FRAGMENTS = 100;
export const LEADER_BAND_FRIENDS = 40;
export const LEADER_BAND_CENTS = [100, 200, 300] as const;
const LEADER_FRAGMENT_SHARE = 0.5;
export const LEADER_PAYOUT_CURRENCY = "USDC";
export const LEADER_SEAL_CODES = 5;

export const LEADER_PLACES = LEADER_BAND_CENTS.length * LEADER_BAND_FRIENDS;

export const leaderBandOf = (place: number): number => Math.floor((place - 1) / LEADER_BAND_FRIENDS);

export const leaderEarnedCents = (bands: readonly number[]): number =>
  LEADER_BAND_CENTS.reduce((earned, cents, band) => earned + cents * (bands[band] ?? 0), 0);

export const leaderGiftCents = (fragments: number): number => fragments * FRAGMENT_CENTS * LEADER_FRAGMENT_SHARE;
export const FRAGMENT_SPEND_COMMANDS = ["BuySeal", "BuyGiftSeal", "BuyItem", "UseItem", "RerollOath"] as const;
export type FragmentSpendCommand = (typeof FRAGMENT_SPEND_COMMANDS)[number];

/** Every LORDS amount the shop shows or charges is a multiple of this, so a price ends in 5 or 0. */
const LORDS_STEP = 5;

/**
 * Whole LORDS for an amount in wei, rounded up to the next multiple of 5 so the shop never undercharges and a price ends
 * in 5 or 0. The amount is a market quote already, so only the rounding lives here. A result a number cannot hold exactly
 * is refused, never rounded again by the conversion.
 */
export const roundUpLords = (wei: bigint): number => {
  if (wei <= 0n) throw new Error(`LORDS amount ${wei} is not positive`);
  const step = BigInt(LORDS_STEP) * 10n ** 18n;
  const lords = ((wei + step - 1n) / step) * BigInt(LORDS_STEP);
  if (lords > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error(`LORDS amount ${lords} is more than a number holds`);
  return Number(lords);
};

export const STORE_PRODUCTS = {
  "fragments-100": { fragments: 100, cents: 100 * FRAGMENT_CENTS },
  "fragments-500": { fragments: 500, cents: 500 * FRAGMENT_CENTS },
  "fragments-1000": { fragments: 1_000, cents: 1_000 * FRAGMENT_CENTS },
} as const satisfies Record<string, { fragments: number; cents: number }>;

const STORE_FRAGMENT_BUNDLES = Object.values(STORE_PRODUCTS).sort((a, b) => a.fragments - b.fragments);

export const isStoreFragmentBundle = (fragments: number): boolean =>
  Number.isSafeInteger(fragments) && STORE_FRAGMENT_BUNDLES.some((product) => product.fragments === fragments);

export const bundleForFragments = (needed: number): (typeof STORE_FRAGMENT_BUNDLES)[number] =>
  STORE_FRAGMENT_BUNDLES.find((product) => product.fragments >= needed) ??
  STORE_FRAGMENT_BUNDLES[STORE_FRAGMENT_BUNDLES.length - 1]!;
