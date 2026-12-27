import type { UiLook } from "../ui-look";
import {
  image,
  row,
  stack,
  text,
  type UiBox,
  type UiColor,
  type UiElement,
  type UiNode,
  type UiTextStyle,
} from "../ui-node";
import { type BadgeOptions, cornerBadgeOf } from "./badge";
import { LIT_ICON, litPartOf } from "./lit-part";
import { plateOf } from "./plate";

const FAINT = 0.6;
const WORD = { size: 13, line: 16 } as const;
const READING = { size: 14, line: 18 } as const;

export interface PlacePieceSize {
  width: number;
  height: number;
  icon: number;
  iconTop: number;
  wordFoot: number;
}

interface PlacePieceOptions {
  word: string;
  iconUrl: string;
  reading?: { word: string; tint: UiColor };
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
      key,
      element,
    }: Pick<PlacePieceOptions, "key"> & {
      element?: UiElement;
    },
    { width, height }: Pick<PlacePieceSize, "width" | "height">,
  ): UiBox => plate(stack(inside, { key, width, height, element }), { face: "block" });

  const pictureOverWord = (
    options: Omit<PlacePieceOptions, "element">,
    { width, height, icon, iconTop, wordFoot }: PlacePieceSize,
  ): UiBox[] => {
    const centred = (node: UiNode, top: number): UiBox => row([node], { width, justify: "center", offset: [0, top] });
    const { reading } = options;
    const told = reading && text(reading.word, { ...wordStyle, ...READING }, reading.tint, { lines: 1 });
    return [
      told ? centred(told, iconTop + (icon - READING.line) / 2) : centred(picture(options, icon), iconTop),
      centred(text(options.word, wordStyle, tone.ink, { lines: 1 }), height - wordFoot),
    ];
  };

  const placePiece = (options: PlacePieceOptions, size: PlacePieceSize): UiBox => {
    const { chosen, count } = options;
    const { width, height } = size;
    const inside = stack(pictureOverWord(options, size), { width, height });
    const face = piece([chosen ? litPart(inside, "alone") : inside], options, size);
    return stack([face, count && cornerBadge(count, { right: width, stands: "joined" })], {
      width,
      height,
      offset: options.offset,
    });
  };

  return { placePiece, piece };
};
