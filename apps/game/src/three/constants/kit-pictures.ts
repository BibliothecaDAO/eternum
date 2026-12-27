import { iconUrl } from "@/ui/design-system/icon-meaning";
import type { GloryTier } from "@bibliothecadao/types";

const picture = (name: string): string => `/images/kit/${name}.webp`;

type PlacePicture = "about" | "chat" | "inbox" | "season" | "settings" | "shop" | "skins";
export const placePicture = (place: PlacePicture): string =>
  place === "about" || place === "inbox"
    ? picture(`place-${place}`)
    : iconUrl(place === "season" ? "crown" : place, 128);
export const COINS_PICTURE = picture("coins");
export const LORDS_PICTURE = picture("lords");
export const STONE_PICTURE = picture("stone");
export const FOE_POINTERS = { up: picture("foe-point-up"), down: picture("foe-point-down") } as const;
const RING_CUTS = { large: "", small: "small" } as const;
export const rankRing = (rank: GloryTier, cut: keyof typeof RING_CUTS): string =>
  picture(`rank${rank}${RING_CUTS[cut]}-rest`);
export const STOCK_FACE = "/images/avatars/01.png";
