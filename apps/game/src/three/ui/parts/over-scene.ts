import type { UiLook } from "../ui-look";
import {
  column,
  row,
  stack,
  text,
  type UiBox,
  type UiElement,
  type UiText,
  type UiTextStyle,
  withAlpha,
} from "../ui-node";
import { textWidth } from "../ui-type";
import { plateOf } from "./plate";
import { spinner } from "./spinner";

interface BigButtonOptions {
  word: string;
  note?: string | null;
  press: () => void;
  href?: string;
  busy?: boolean;
  wide?: boolean;
}

type TitleTint = keyof UiLook["title"];
type BigTitlePlace = { barWidth: number } | { phone: boolean; tint: TitleTint };

const BIG_BUTTON = { phone: 262, desktop: 320, wide: 336, height: 72, beside: 28 };
const BUSY_MARK = 24;
const TITLE = { phone: 44, desktop: 62 };
const NARROW = { width: 380, less: 6 };

const bigButtonElement = ({ word, note, press, href, busy }: BigButtonOptions): UiElement => ({
  tag: href === undefined ? "button" : "a",
  href,
  label: [word, note].filter(Boolean).join(", "),
  voice: "click",
  ...(busy ? { attributes: { disabled: "", "aria-busy": "true" } } : { press }),
});

export const overSceneOf = (look: UiLook) => {
  const { type, tone, title: titles } = look;
  const plate = plateOf(look);

  const bigButton = (options: BigButtonOptions, { phone }: { phone: boolean }): UiBox => {
    const { note, wide, busy } = options;
    const word = options.word.toUpperCase();
    const usual = wide ? BIG_BUTTON.wide : phone ? BIG_BUTTON.phone : BIG_BUTTON.desktop;
    const said = column(
      [
        row([busy && spinner(tone.ink, BUSY_MARK), text(word, type.title, tone.ink, { lines: 1 })], {
          gap: 10,
          align: "center",
        }),
        note && text(note, type.label, tone.ink, { lines: 1 }),
      ],
      { align: "center" },
    );
    return plate(
      stack([said], {
        width: Math.max(usual, Math.ceil(textWidth(word, type.title)) + BIG_BUTTON.beside * 2),
        height: BIG_BUTTON.height,
        align: "center",
        justify: "center",
        element: bigButtonElement(options),
      }),
      { face: "gold" },
    );
  };

  const shade = (width: number, height: number, from: "top" | "foot", power: number): UiBox => {
    const dark = withAlpha(look.shade[from], power);
    const clear = withAlpha(look.shade[from], 0);
    return column([], {
      width,
      height,
      silent: true,
      paint: from === "top" ? { fill: dark, fillTo: clear } : { fill: clear, fillTo: dark },
    });
  };

  const outlined = (style: UiTextStyle, tint: TitleTint = "gold"): UiTextStyle => {
    const color = titles[tint].edge;
    return {
      ...style,
      glow: [
        { color, radius: 2 },
        { color, radius: 5, y: 2 },
      ],
    };
  };

  const titleInBar = (line: string, width: number): UiText => {
    const style: UiTextStyle =
      width < NARROW.width ? { ...type.title, size: type.title.size - NARROW.less } : type.title;
    return text(line, outlined(style), tone.gold, { lines: 1, shrink: true, element: { tag: "h1" } });
  };

  const bigTitle = (line: string, place: BigTitlePlace): UiText => {
    if ("barWidth" in place) return titleInBar(line, place.barWidth);
    const { phone, tint } = place;
    const size = phone ? TITLE.phone : TITLE.desktop;
    const style = { ...type.place, size, line: Math.round(size * 1.1), spacing: 2 };
    return text(line.toUpperCase(), outlined(style, tint), titles[tint].ink, { lines: 1, element: { tag: "h1" } });
  };

  return { bigButton, shade, outlined, bigTitle };
};
