import { tintOf, type UiLook, type UiTint } from "../ui-look";
import { column, image, stack, text, type UiBox, type UiElement, type UiInsets } from "../ui-node";
import { type BadgeOptions, badgeOf } from "./badge";
import { plateOf } from "./plate";

const SIZES = {
  regular: { width: 70, height: 52, icon: 24, pad: [7, 0, 7, 0] },
  narrow: { width: 56, height: 48, icon: 28, pad: [0, 0, 6, 0] },
} as const satisfies Record<string, { width: number; height: number; icon: number; pad: UiInsets }>;
const LETTERS = { size: 12, line: 15 } as const;
const BADGE_AT = [-20, 3] as const;

interface WordPlateOptions {
  word: string;
  iconUrl: string;
  press?: () => void;
  href?: string;
  label?: string;
  tip?: UiElement["tip"];
  size?: keyof typeof SIZES;
  width?: number;
  tint?: UiTint;
  badge?: BadgeOptions;
  chosen?: boolean;
  attributes?: Readonly<Record<string, string>>;
}

export const wordPlateOf = (look: UiLook) => {
  const plate = plateOf(look);
  const badgeMark = badgeOf(look);
  return (options: WordPlateOptions): UiBox => {
    const { word, iconUrl, press, href, label = word, tip, size = "regular", tint = "ink", badge } = options;
    const { chosen = false, attributes } = options;
    const { height, icon, pad, width = SIZES[size].width } = { ...SIZES[size], width: options.width };
    const words = { ...look.type.labelStrong, ...LETTERS };
    const drawn = column([image(iconUrl, icon), text(word, words, tintOf(look, tint), { lines: 1 })], {
      width,
      height,
      pad,
      align: "center",
      justify: "between",
      element: {
        tag: href === undefined ? "button" : "a",
        label,
        href,
        tip,
        press,
        voice: "click",
        attributes: { ...attributes, ...(press === undefined && href === undefined && { disabled: "" }) },
      },
    });
    const face = plate(drawn, { face: "block", chosen });
    return badge === undefined
      ? face
      : stack([face, { ...badgeMark(badge), offset: [width + BADGE_AT[0], BADGE_AT[1]] }], { width, height });
  };
};
