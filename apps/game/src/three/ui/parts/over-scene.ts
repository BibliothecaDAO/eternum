import { HUD_SHEET } from "@/tokens";

import { onBigButton, type UiLook } from "../ui-look";
import { sizeWithin } from "../ui-layout";
import {
  colorOf,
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
  type UiTextStyle,
  withAlpha,
} from "../ui-node";
import { textWidth } from "../ui-type";
import { outlinedIn, type TitleTint } from "./outlined";
import { plateOf } from "./plate";
import { spinner } from "./spinner";

interface BigButtonOptions {
  word: string;
  note?: string | null;
  press: UiPress;
  disabled?: boolean;
  href?: string;
  width?: number;
}

type BigTitlePlace = { phone: boolean; tint: TitleTint };

interface LandTitlePlace {
  over: "land";
  phone: boolean;
  width: number;
  signUrl?: string;
  under: readonly string[];
  clock?: { label: string; parts: readonly { figure: string; unit: string; gone?: number }[] };
  attributes?: UiElement["attributes"];
}

const BIG_BUTTON = { phone: 262, desktop: 320, height: 72, beside: 28, leastBeside: 14, edge: 8 };
const BUSY_MARK = 24;
const BEYOND_EDGE = 64;
const TITLE = { phone: 44, desktop: 62 };
const TITLE_EDGE = 12;

const LAND_TITLE = {
  desktop: { size: 34, line: 38, sign: 46, gap: 12, under: 16, between: 4 },
  phone: { size: 21, line: 26, sign: 28, gap: 7, under: 13, between: 1 },
} as const;
const LAND_TITLE_EDGE = 10;
const LAND_CLOCK = {
  desktop: { figure: 60, unit: 34, apart: 16, unitFoot: 8 },
  phone: { figure: 34, unit: 20, apart: 9, unitFoot: 4 },
} as const;
const DIGITS = [..."0123456789"];

const BURST = { width: 240, edge: 3, light: 74, middle: 28, opensMs: 700, from: 0.15 };
const BURST_WORD = { least: 36, most: 56, share: 0.09, spacing: 0.06 };
const DROP = { height: 40, lastsMs: 600 };
const NOTE_DROP = { height: 16, laterMs: 200 };
const NOTES_GAP = 6;
const STAYS_SHARE = 0.78;

interface BurstPlace {
  bursts: true;
  pageWidth: number;
  wordless?: boolean;
  notes: readonly UiNode[];
  gap: number;
  lastsMs: number;
  passedMs: () => number;
  isStill: () => boolean;
}

const NIGHT = colorOf(HUD_SHEET.night);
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

export const overSceneOf = (look: UiLook) => {
  const { type, tone, title: titles } = look;
  const plate = plateOf(look);

  const bigButton = (options: BigButtonOptions, page: { phone: boolean; width: number }): UiBox => {
    const { note, width, press, disabled = false } = options;
    const ink = disabled ? tone.muted : tone.dark;
    const { word } = options;
    const full = onBigButton(type.title);
    const most = page.width - BIG_BUTTON.edge * 2;
    const wordRoom = (width ?? most) - BIG_BUTTON.leastBeside * 2;
    const usualLetters = {
      ...full,
      size: Math.min(full.size, Math.floor((full.size * wordRoom) / textWidth(word, full))),
    };
    const letters = note ? { ...usualLetters, line: usualLetters.size } : usualLetters;
    const usual = page.phone ? BIG_BUTTON.phone : BIG_BUTTON.desktop;
    const said = column(
      [
        row([press === null && !disabled && spinner(ink, BUSY_MARK), text(word, letters, ink, { lines: 1 })], {
          gap: 10,
          align: "center",
        }),
        note && text(note, type.label, ink, { lines: 1 }),
      ],
      { align: "center" },
    );
    return plate(
      row([said], {
        width: width ?? Math.min(most, Math.max(usual, Math.ceil(textWidth(word, letters)) + BIG_BUTTON.beside * 2)),
        height: BIG_BUTTON.height,
        align: "center",
        justify: "center",
        element: bigButtonElement(options),
      }),
      { face: "play", off: disabled },
    );
  };

  const nightOver = (width: number, height: number, strength: () => number): UiBox =>
    stack([column([], { width, height, paint: { fill: NIGHT } })], {
      width,
      height,
      untouched: true,
      silent: true,
      view: () => ({ ...STANDS, strength: strength() }),
    });

  function shade(width: number, height: number, from: "top" | "foot", power: number): UiBox;
  function shade(width: number, height: number, from: "whole", power: () => number): UiBox;
  function shade(width: number, height: number, from: "top" | "foot" | "whole", power: number | (() => number)): UiBox {
    if (from === "whole" || typeof power === "function")
      return nightOver(width, height, typeof power === "function" ? power : () => power);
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
  }

  const outlined = outlinedIn(look);

  const bigTitle = (line: string, place: BigTitlePlace | BurstPlace | LandTitlePlace): UiBox => {
    if ("over" in place) return landTitle(line, place);
    if ("bursts" in place) return burstTitle(line, place);
    const { phone, tint } = place;
    const size = phone ? TITLE.phone : TITLE.desktop;
    const style = { ...type.place, size, line: Math.round(size * 1.1), spacing: 2 };
    const title = text(line.toUpperCase(), outlined(style, tint), titles[tint].ink, {
      align: "center",
      lines: 2,
      leastSize: size,
      leastBrokenSize: type.label.size,
      element: { tag: "h1" },
    });
    return column([title], { align: "center", pad: [0, TITLE_EDGE, 0, TITLE_EDGE] });
  };

  const landClock = ({ label, parts }: NonNullable<LandTitlePlace["clock"]>, phone: boolean): UiBox => {
    const { figure: size, unit: small, apart, unitFoot } = LAND_CLOCK[phone ? "phone" : "desktop"];
    const figures = outlined({ ...type.heading, size, line: size, spacing: 0 });
    const letters = outlined({ ...type.strong, size: small, line: small });
    const digitWidth = Math.ceil(Math.max(...DIGITS.map((digit) => textWidth(digit, figures))));
    const goesInFront = (part: UiBox, gone: number): UiBox => {
      const { width, height } = sizeWithin(part, Infinity);
      return stack([{ ...part, offset: [-width * gone, 0] }], {
        width: width * (1 - gone),
        height,
        view: () => ({ ...STANDS, strength: 1 - gone }),
      });
    };
    return row(
      parts.map(({ figure, unit, gone = 0 }, place) => {
        const part = row(
          [
            ...[...figure].map((digit) =>
              column([text(digit, figures, tone.ink, { lines: 1 })], { width: digitWidth, align: "center" }),
            ),
            column([text(unit, letters, tone.ink, { lines: 1 })], { pad: [0, 0, unitFoot, 2] }),
          ],
          { key: unit, align: "end", pad: [0, place < parts.length - 1 ? apart : 0, 0, 0] },
        );
        return gone > 0 ? goesInFront(part, gone) : part;
      }),
      { element: { tag: "div", label, attributes: { role: "timer" } } },
    );
  };

  const landTitle = (said: string, place: LandTitlePlace): UiBox => {
    const { phone, width, signUrl, under, clock, attributes } = place;
    const { size: most, line, sign, gap, under: small, between } = LAND_TITLE[phone ? "phone" : "desktop"];
    const room = width - LAND_TITLE_EDGE - (signUrl === undefined ? 0 : sign + gap);
    const natural = textWidth(said, { ...type.heading, size: most, line });
    const size = Math.min(most, Math.floor((most * room) / natural));
    const letters = outlined({ ...type.heading, size, line });
    const lesser = outlined({ ...type.strong, size: small, line: Math.round(small * 1.15) });
    return column(
      [
        row([signUrl !== undefined && image(signUrl, sign), text(said, letters, tone.gold, { lines: 1 })], {
          gap,
          height: sign,
          align: "center",
        }),
        clock && landClock(clock, phone),
        ...under.map((each) => text(each, lesser, tone.ink, { lines: 2, align: "center" })),
      ],
      { width, align: "center", gap: between, element: { tag: "div", attributes } },
    );
  };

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

  const dropping = (passedMs: number, height: number): UiMove => {
    const share = slowing(shareOf(passedMs, DROP.lastsMs));
    return { x: 0, y: height * (share - 1), scale: 1, strength: share };
  };

  const burstTitle = (word: string, options: BurstPlace): UiBox => {
    const { pageWidth, wordless = false, notes, gap, lastsMs, passedMs, isStill } = options;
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
    const drops = (child: UiNode, { height, laterMs }: { height: number; laterMs: number }): UiBox =>
      column([child], { view: () => (isStill() ? STANDS : dropping(passedMs() - laterMs, height)) });
    const under = column(
      notes.map((note) => drops(note, NOTE_DROP)),
      { gap: NOTES_GAP, align: "center" },
    );
    const title = !wordless && drops(text(word, style, tone.gold, { lines: 1 }), { height: DROP.height, laterMs: 0 });
    const words = column([title, notes.length > 0 && under], {
      gap,
      align: "center",
    });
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
    return stack([!wordless && ring, { ...words, width }], { width, height, view: goes });
  };

  return { bigButton, shade, outlined, bigTitle };
};
