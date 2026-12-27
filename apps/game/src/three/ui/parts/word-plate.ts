import type { UiLook } from "../ui-look";
import { column, image, text, type UiBox } from "../ui-node";
import { plateOf } from "./plate";

const PLATE = { width: 70, height: 52, icon: 24, pad: [7, 0, 7, 0] } as const;
const LETTERS = { size: 12, line: 15 } as const;

interface WordPlateOptions {
  word: string;
  iconUrl: string;
  press?: () => void;
  href?: string;
}

export const wordPlateOf = (look: UiLook) => {
  const plate = plateOf(look);
  return ({ word, iconUrl, press, href }: WordPlateOptions): UiBox => {
    const { width, height, icon, pad } = PLATE;
    const style = { ...look.type.labelStrong, ...LETTERS };
    return plate(
      column([image(iconUrl, icon), text(word, style, look.tone.ink, { lines: 1 })], {
        width,
        height,
        pad,
        align: "center",
        justify: "between",
        element: {
          tag: href === undefined ? "button" : "a",
          label: word,
          href,
          press,
          voice: "click",
          attributes: press === undefined && href === undefined ? { disabled: "" } : undefined,
        },
      }),
      { face: "block" },
    );
  };
};
