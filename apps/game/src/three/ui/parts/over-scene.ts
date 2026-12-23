import { SIGN_PICTURE } from "../../constants/kit-pictures";
import { titled, type UiLook } from "../ui-look";
import { sizeWithin } from "../ui-layout";
import {
  column,
  image,
  row,
  stack,
  text,
  type UiBox,
  type UiElement,
  type UiMove,
  type UiNode,
  type UiPress,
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
  press: UiPress;
  disabled?: boolean;
  href?: string;
  wide?: boolean;
  signUrl?: string;
}

type TitleTint = keyof UiLook["title"];
type BigTitlePlace = { barWidth: number } | { phone: boolean; tint: TitleTint; waits?: boolean };

const BIG_BUTTON = { phone: 262, desktop: 320, wide: 336, height: 72, beside: 28 };
const SIGN = { width: 46, height: 41, across: 30, playHeight: 84, underNote: 8, aboveWord: 14 };
const BUSY_MARK = 24;
const WAIT_MARK = 32;
const BEYOND_EDGE = 64;
const TITLE = { phone: 44, desktop: 62 };
const NARROW = { width: 380, less: 6 };

const BURST = { width: 240, edge: 3, light: 74, middle: 28, opensMs: 700, from: 0.15 };
const BURST_WORD = { least: 36, most: 56, share: 0.09, spacing: 0.06 };
const DROP = { height: 40, lastsMs: 600, laterMs: 200 };
const STAYS_SHARE = 0.78;

interface BurstPlace {
  bursts: true;
  pageWidth: number;
  notes: readonly UiNode[];
  lastsMs: number;
  passedMs: () => number;
  isStill: () => boolean;
}

const STANDS: UiMove = { x: 0, y: 0, scale: 1 };

const shareOf = (passed: number, lasts: number): number => Math.min(1, Math.max(0, passed / lasts));
const slowing = (share: number): number => 1 - (1 - share) ** 4;

const bigButtonElement = ({ word, note, press, href, disabled }: BigButtonOptions): UiElement => ({
  tag: href === undefined ? "button" : "a",
  href,
  label: [word, note].filter(Boolean).join(", "),
  voice: "click",
  ...(press && !disabled ? { press } : { attributes: { disabled: "", ...(!disabled && { "aria-busy": "true" }) } }),
});

const signOver = (url: string, playHeight: number): UiBox =>
  stack([image(SIGN_PICTURE, SIGN.width, { height: SIGN.height }), image(url, SIGN.across)], {
    width: SIGN.width,
    height: SIGN.height,
    align: "center",
    justify: "center",
    offset: [0, -playHeight / 2],
    silent: true,
  });

export const overSceneOf = (look: UiLook) => {
  const { type, tone, title: titles } = look;
  const plate = plateOf(look);

  const bigButton = (options: BigButtonOptions, { phone }: { phone: boolean }): UiBox => {
    const { note, wide, press, disabled = false } = options;
    const ink = disabled ? tone.muted : tone.ink;
    const { word } = options;
    const letters = titled(type.title);
    const usual = wide ? BIG_BUTTON.wide : phone ? BIG_BUTTON.phone : BIG_BUTTON.desktop;
    const height = options.signUrl ? SIGN.playHeight + (note ? SIGN.underNote : 0) : BIG_BUTTON.height;
    const said = column(
      [
        row([press === null && !disabled && spinner(ink, BUSY_MARK), text(word, letters, ink, { lines: 1 })], {
          gap: 10,
          align: "center",
        }),
        note && text(note, type.label, ink, { lines: 1 }),
      ],
      { align: "center", pad: [options.signUrl ? SIGN.aboveWord : 0, 0, 0, 0] },
    );
    return plate(
      stack([said, options.signUrl && signOver(options.signUrl, height)], {
        width: Math.max(usual, Math.ceil(textWidth(word, letters)) + BIG_BUTTON.beside * 2),
        height,
        align: "center",
        justify: "center",
        element: bigButtonElement(options),
      }),
      { face: "play", off: disabled },
    );
  };

  const shade = (width: number, height: number, from: "top" | "foot", power: number): UiBox => {
    const dark = withAlpha(look.shade[from], power);
    const clear = withAlpha(look.shade[from], 0);
    const beyond = column([], {
      width,
      height: BEYOND_EDGE,
      offset: [0, from === "top" ? -BEYOND_EDGE : height],
      paint: { fill: dark },
    });
    return stack([beyond], {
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

  function bigTitle(line: string, place: BurstPlace): UiBox;
  function bigTitle(line: string, place: BigTitlePlace): UiText | UiBox;
  function bigTitle(line: string, place: BigTitlePlace | BurstPlace): UiText | UiBox {
    if ("bursts" in place) return burstTitle(line, place);
    if ("barWidth" in place) return titleInBar(line, place.barWidth);
    const { phone, tint, waits } = place;
    const size = phone ? TITLE.phone : TITLE.desktop;
    const style = { ...type.place, size, line: Math.round(size * 1.1), spacing: 2 };
    const title = text(line.toUpperCase(), outlined(style, tint), titles[tint].ink, {
      lines: 1,
      element: { tag: "h1" },
    });
    if (waits === undefined) return title;
    return column([title, column([waits && spinner(titles[tint].ink, WAIT_MARK)], { height: WAIT_MARK })], {
      gap: 16,
      align: "center",
    });
  }

  const burstRing = (): UiBox => {
    const middle = BURST.width / 2;
    const light = column([], {
      width: 2,
      height: 2,
      offset: [middle - 1, middle - 1],
      paint: { radius: 1, glow: { color: withAlpha(tone.gold, 0.35), radius: BURST.light } },
    });
    return stack([light], {
      width: BURST.width,
      height: BURST.width,
      paint: { border: withAlpha(tone.gold, 0.9), borderWidth: BURST.edge, radius: middle },
    });
  };

  const opening = (passedMs: number): UiMove => {
    const share = slowing(shareOf(passedMs, BURST.opensMs));
    const scale = BURST.from + (1 - BURST.from) * share;
    const inward = (BURST.width * (1 - scale)) / 2;
    return { x: inward, y: inward, scale, strength: 1 - share };
  };

  const dropping = (passedMs: number): UiMove => {
    const share = slowing(shareOf(passedMs, DROP.lastsMs));
    return { x: 0, y: DROP.height * (share - 1), scale: 1, strength: share };
  };

  const burstTitle = (word: string, options: BurstPlace): UiBox => {
    const { pageWidth, notes, lastsMs, passedMs, isStill } = options;
    const size = Math.round(Math.min(BURST_WORD.most, Math.max(BURST_WORD.least, pageWidth * BURST_WORD.share)));
    const style: UiTextStyle = {
      ...type.place,
      size,
      line: size,
      spacing: size * BURST_WORD.spacing,
      glow: [
        { color: withAlpha(tone.gold, 0.75), radius: 18 },
        { color: withAlpha(tone.dark, 0.65), radius: 0, y: 3 },
      ],
    };
    const drops = (child: UiNode, laterMs = 0): UiBox =>
      column([child], { view: () => (isStill() ? STANDS : dropping(passedMs() - laterMs)) });
    const words = column(
      [drops(text(word, style, tone.gold, { lines: 1 })), ...notes.map((n) => drops(n, DROP.laterMs))],
      {
        gap: 6,
        align: "center",
      },
    );
    const { width, height } = sizeWithin(words, Infinity);
    const ring = column([burstRing()], {
      width: BURST.width,
      height: BURST.width,
      offset: [(width - BURST.width) / 2, BURST.middle - BURST.width / 2],
      view: () => (isStill() ? null : opening(passedMs())),
    });
    const goes = (): UiMove => {
      const left = 1 - shareOf(passedMs() - lastsMs * STAYS_SHARE, lastsMs * (1 - STAYS_SHARE));
      return { ...STANDS, strength: left };
    };
    return stack([ring, { ...words, width }], { width, height, view: goes });
  };

  return { bigButton, shade, outlined, bigTitle };
};
