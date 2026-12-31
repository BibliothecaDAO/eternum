import type { GloryTier } from "@bibliothecadao/types";

const picture = (name: string): string => `/images/kit/${name}.webp`;

export const COINS_PICTURE = picture("coins");
export const STONE_PICTURE = picture("stone");
const RING_CUTS = { large: "", small: "small" } as const;
export const rankRing = (rank: GloryTier, cut: keyof typeof RING_CUTS): string =>
  picture(`rank${rank}${RING_CUTS[cut]}-rest`);
export const STOCK_FACE = "/images/avatars/01.png";
export const SUN_PATH =
  "M16 0l3 7 8-2-2 8 7 3-7 3 2 8-8-2-3 7-3-7-8 2 2-8-7-3 7-3-2-8 8 2zM16 8a8 8 0 1 0 .01 0M16 10a6 6 0 1 1-.01 0";
