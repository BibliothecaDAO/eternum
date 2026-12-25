import type { GloryTier } from "@bibliothecadao/types";

import type { SkinState } from "../ui/ui-skin";
import type { UiRendered } from "../ui/ui-tile";
import set from "./kit-set.json";

interface Measures {
  drawn: readonly string[];
  face: UiRendered["face"];
  ends: readonly number[];
  tips?: readonly number[];
  nine?: { tops: readonly number[]; pixels: number };
}
type KitPiece = Partial<Record<SkinState, UiRendered>> & { rest: UiRendered };

const CORNERS: Readonly<Record<string, number>> = { panel: 115 };
const RIMS: Readonly<Record<string, number>> = { panel: 14, card: 14, tray: 8, block: 3, well: 2 };
const SET: Readonly<Record<string, Measures>> = set;
const picture = (name: string): string => `/images/kit/${name}.webp`;
const bothOf = ([first, last]: readonly number[]): readonly [number, number] => [first!, last!];

const rimOf = (name: string): number => {
  const rim = RIMS[name];
  if (rim === undefined) throw new Error(`The kit's piece ${name} has no width for its rim`);
  return rim;
};

const narrowNameOf = (name: string): string => `${name}narrow`;

export const kitPiece = (name: string): KitPiece => {
  const measures = SET[name];
  if (!measures) throw new Error(`The kit's set has no piece called ${name}`);
  const { drawn, face, ends, tips, nine } = measures;
  const narrow = SET[narrowNameOf(name)] && kitPiece(narrowNameOf(name));
  const drawnIn = (state: string): UiRendered => ({
    url: picture(`${name}-${state}`),
    mask: drawn.includes("mask") ? picture(`${name}-mask`) : undefined,
    face,
    ends: bothOf(ends),
    tips: tips && bothOf(tips),
    nine: nine && { tops: bothOf(nine.tops), pixels: nine.pixels, rim: rimOf(name), corner: CORNERS[name] },
    narrow: narrow && (Object.entries(narrow).find(([each]) => each === state)?.[1] ?? narrow.rest),
  });
  const states = drawn.filter((state) => state !== "mask").map((state) => [state, drawnIn(state)]);
  return { rest: drawnIn("rest"), ...Object.fromEntries(states) };
};

type PlacePicture = "back" | "chat" | "quest" | "season" | "settings" | "shop" | "skins";
export const placePicture = (place: PlacePicture): string => picture(`place-${place}`);
export const COINS_PICTURE = picture("coins");
export const SIGN_PICTURE = picture("sign-rest");
export const FOE_POINTERS = { up: picture("foe-point-up"), down: picture("foe-point-down") } as const;
export const orderSign = picture;
const RING_CUTS = { large: "", small: "small" } as const;
export const rankRing = (rank: GloryTier | "none", cut: keyof typeof RING_CUTS): string =>
  picture(`rank${rank}${RING_CUTS[cut]}-rest`);
export const STOCK_FACE = "/images/avatars/01.png";
