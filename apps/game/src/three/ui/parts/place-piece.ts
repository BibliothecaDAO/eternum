import type { UiLook } from "../ui-look";
import { image, row, stack, text, type UiBox, type UiElement, type UiNode, type UiTextStyle } from "../ui-node";
import { type BadgeOptions, cornerBadgeOf } from "./badge";
import { LIT_ICON, litPartOf } from "./lit-part";
import { plateOf } from "./plate";

const PIECES = { left: "placeLeft", middle: "placeMiddle", right: "placeRight" } as const;
const FAINT = 0.6;
const WORD = { size: 12, line: 15 } as const;

export type PlaceWay = keyof typeof PIECES;

interface PlacePieceSize {
  width: number;
  height: number;
  icon: number;
  iconTop: number;
  wordFoot: number;
}

interface PlacePieceOptions {
  way: PlaceWay;
  word: string;
  iconUrl: string;
  count?: BadgeOptions;
  beside?: UiNode;
  faint?: boolean;
  chosen?: boolean;
  key?: string;
  offset?: readonly [number, number];
  element: UiElement;
}

export const placePieceOf = (look: UiLook) => {
  const { type, tone } = look;
  const plate = plateOf(look);
  const cornerBadge = cornerBadgeOf(look);
  const litPart = litPartOf(look);
  const wordStyle: UiTextStyle = { ...type.labelStrong, ...WORD };

  const picture = (
    { iconUrl, beside, faint, chosen }: Pick<PlacePieceOptions, "iconUrl" | "beside" | "faint" | "chosen">,
    size: number,
  ): UiBox =>
    stack(
      [
        image(iconUrl, size, { opacity: faint ? FAINT : 1, bright: chosen ? LIT_ICON : 1 }),
        beside && row([beside], { offset: [size + 3, 0], height: size, align: "center" }),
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

  const pictureOverWord = (
    options: Omit<PlacePieceOptions, "way" | "element">,
    { width, height, icon, iconTop, wordFoot }: PlacePieceSize,
  ): UiBox[] => {
    const centred = (node: UiNode, top: number): UiBox => row([node], { width, justify: "center", offset: [0, top] });
    return [
      centred(picture(options, icon), iconTop),
      centred(text(options.word, wordStyle, tone.ink, { lines: 1 }), height - wordFoot),
    ];
  };

  const placePiece = (options: PlacePieceOptions, size: PlacePieceSize): UiBox => {
    const { chosen, count } = options;
    const { width, height } = size;
    const inside = stack(pictureOverWord(options, size), { width, height });
    const face = piece([chosen ? litPart(inside) : inside], { ...options, chosen: false, offset: undefined }, size);
    return stack([face, count && cornerBadge(count, { right: width, stands: "joined" })], {
      width,
      height,
      offset: options.offset,
    });
  };

  return { placePiece, piece, picture, pictureOverWord };
};
