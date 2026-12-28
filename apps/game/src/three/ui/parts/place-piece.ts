import type { UiLook } from "../ui-look";
import { image, row, stack, text, type UiBox, type UiElement, type UiNode, type UiTextStyle } from "../ui-node";
import { type BadgeOptions, cornerBadgeOf } from "./badge";
import { LIT_ICON, litPartOf } from "./lit-part";

const FAINT = 0.6;
const WORD = { size: 13, line: 16 } as const;

export interface PlacePieceSize {
  width: number;
  height: number;
  icon: number;
  iconTop: number;
  wordFoot: number;
}

interface PlacePieceOptions {
  word: string;
  iconUrl?: string;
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
  const cornerBadge = cornerBadgeOf(look);
  const litPart = litPartOf(look);
  const wordStyle: UiTextStyle = { ...type.labelStrong, ...WORD };

  const picture = (
    { iconUrl, beside, faint, chosen }: Pick<PlacePieceOptions, "iconUrl" | "beside" | "faint" | "chosen">,
    size: number,
  ): UiBox =>
    stack(
      [
        iconUrl && image(iconUrl, size, { opacity: faint ? FAINT : 1, bright: chosen ? LIT_ICON : 1 }),
        beside && row([beside], { offset: [size + 3, 0], height: size, align: "center" }),
      ],
      { width: size, height: size },
    );

  const pictureOverWord = (
    options: Omit<PlacePieceOptions, "element">,
    { width, height, icon, iconTop, wordFoot }: PlacePieceSize,
  ): UiBox[] => {
    const centred = (node: UiNode, top: number): UiBox => row([node], { width, justify: "center", offset: [0, top] });
    const word = text(options.word, wordStyle, tone.ink, { lines: 1 });
    if (!options.iconUrl) return [centred(word, (height - wordStyle.line) / 2)];
    return [centred(picture(options, icon), iconTop), centred(word, height - wordFoot)];
  };

  return (options: PlacePieceOptions, size: PlacePieceSize): UiBox => {
    const { chosen, count } = options;
    const { width, height } = size;
    const inside = stack(pictureOverWord(options, size), { width, height });
    const face = { ...(chosen ? litPart(inside) : inside), key: options.key, element: options.element };
    return stack([face, count && cornerBadge(count, { right: width, stands: "joined" })], {
      width,
      height,
      offset: options.offset,
    });
  };
};
