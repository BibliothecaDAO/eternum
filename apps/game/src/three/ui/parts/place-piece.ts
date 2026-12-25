import type { UiLook } from "../ui-look";
import { image, row, stack, text, type UiBox, type UiElement, type UiNode, type UiTextStyle } from "../ui-node";
import { type BadgeOptions, badgeOf } from "./badge";
import { pickedRimOf } from "./picked-rim";
import { plateOf } from "./plate";

const PIECES = { left: "placeLeft", middle: "placeMiddle", right: "placeRight" } as const;
const SLOPE = 0;
const FAINT = 0.6;
const WORD = { size: 12, line: 15 } as const;
const CHOSEN_RIM = { side: 4, top: 3, foot: 5 } as const;

export type PlaceWay = keyof typeof PIECES;

interface PlacePieceSize {
  width: number;
  height: number;
  icon: number;
  iconTop: number;
  iconRise: number;
  wordFoot: number;
  wordRise: number;
}

interface PlacePieceOptions {
  way: PlaceWay;
  word: string;
  iconUrl: string;
  count?: BadgeOptions;
  countAt: readonly [number, number];
  beside?: UiNode;
  faint?: boolean;
  chosen?: boolean;
  key?: string;
  offset?: readonly [number, number];
  element: UiElement;
}

export const slopeAcross = (height: number): number => (height / 2) * SLOPE;

export const leanOf = (way: PlaceWay, height: number, rise: number): number => {
  const depth = slopeAcross(height);
  return { left: rise * SLOPE, middle: depth / 2, right: depth - rise * SLOPE }[way];
};

export const placePieceOf = (look: UiLook) => {
  const { type, tone } = look;
  const plate = plateOf(look);
  const badge = badgeOf(look);
  const pickedRim = pickedRimOf(look);
  const wordStyle: UiTextStyle = { ...type.labelStrong, ...WORD };

  const picture = (
    {
      iconUrl,
      count,
      countAt,
      beside,
      faint,
    }: Pick<PlacePieceOptions, "iconUrl" | "count" | "countAt" | "beside" | "faint">,
    size: number,
  ): UiBox =>
    stack(
      [
        image(iconUrl, size, { opacity: faint ? FAINT : 1 }),
        beside && row([beside], { offset: [size + 3, 0], height: size, align: "center" }),
        count ? { ...badge(count), offset: countAt } : false,
      ],
      { width: size, height: size },
    );

  const piece = (
    inside: readonly (UiNode | false | undefined)[],
    {
      way,
      chosen,
      key,
      offset,
      element,
    }: Pick<PlacePieceOptions, "way" | "chosen" | "key" | "offset"> & {
      element?: UiElement;
    },
    { width, height }: Pick<PlacePieceSize, "width" | "height">,
  ): UiBox => plate(stack(inside, { key, width, height, offset, element }), { face: PIECES[way], chosen });

  const placePiece = (options: PlacePieceOptions, size: PlacePieceSize): UiBox => {
    const { way, word, chosen } = options;
    const { width, height, icon, iconTop, iconRise, wordFoot, wordRise } = size;
    const flat = width - slopeAcross(height);
    const centred = (node: UiNode, rise: number, top: number): UiBox =>
      row([row([node], { width: flat, justify: "center" })], { offset: [leanOf(way, height, rise), top] });
    const rim = chosen && {
      ...pickedRim(width - 2 * CHOSEN_RIM.side, height - CHOSEN_RIM.top - CHOSEN_RIM.foot),
      offset: [CHOSEN_RIM.side, CHOSEN_RIM.top] as const,
    };
    return piece(
      [
        rim,
        centred(picture(options, icon), iconRise, iconTop),
        centred(text(word, wordStyle, tone.ink, { lines: 1 }), wordRise, height - wordFoot),
      ],
      { ...options, chosen: false },
      size,
    );
  };

  return { placePiece, piece, picture };
};
