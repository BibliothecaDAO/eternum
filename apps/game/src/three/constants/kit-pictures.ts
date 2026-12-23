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
export type KitPiece = Partial<Record<SkinState, UiRendered>> & { rest: UiRendered };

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
    nine: nine && { tops: bothOf(nine.tops), pixels: nine.pixels, rim: rimOf(name) },
    narrow: narrow && (Object.entries(narrow).find(([each]) => each === state)?.[1] ?? narrow.rest),
  });
  const states = drawn.filter((state) => state !== "mask").map((state) => [state, drawnIn(state)]);
  return { rest: drawnIn("rest"), ...Object.fromEntries(states) };
};

export const PLACE_PICTURES = ["back", "chat", "quest", "season", "settings", "shop", "skins"] as const;
export const placePicture = (place: (typeof PLACE_PICTURES)[number]): string => picture(`place-${place}`);
export const COINS_PICTURE = picture("coins");
export const SIGN_PICTURE = picture("sign-rest");
export const orderSign = picture;
