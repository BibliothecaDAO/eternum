import { FONTS } from "@/tokens";

import { heightWithin } from "../ui-layout";
import { LIGHT, tintOf, type UiLook, type UiTint } from "../ui-look";
import {
  blend,
  column,
  image,
  row,
  stack,
  text,
  type UiBox,
  type UiChildren,
  type UiColor,
  type UiNode,
  type UiTextStyle,
  withAlpha,
} from "../ui-node";
import { figureOf } from "./figure";
import { paragraphOf } from "./paragraph";

interface PosterMeasures {
  pad: number;
  top: number;
  gap: number;
  step: number;
  stepTop: number;
  title: number;
  portrait: number;
  rank: number;
  line: number;
  name: number;
  motto: number;
  award: number;
  holder: number;
  count: number;
  numeral: number;
  big: number;
  tileValue: number;
  tileLabel: number;
  listGap: number;
}

export type PosterCut = "wide" | "tall" | "page";
export type PosterLight = "bright" | "strong" | "regular" | "soft" | "faint";

export interface PosterSize {
  width: number;
  height: number;
}

interface PosterFigure {
  iconUrl: string;
  value: string;
  tint?: UiTint;
}

interface PosterTile {
  iconUrl: string;
  value: string;
  caption: string;
}

export interface PosterPlace {
  key: string;
  rank: number;
  title: string;
  tint: UiTint;
  own: boolean;
  face: { portraitUrl: string | null } | { iconUrl: string } | null;
  figures: readonly PosterFigure[];
}

export interface PosterLine {
  key: string;
  iconUrl: string;
  title: string;
  tint: UiTint;
  own: boolean;
  figure: { iconUrl?: string; value: string } | null;
}

interface PosterCardOptions {
  title: string;
  light: PosterLight;
  body: UiChildren;
  held?: boolean;
  own?: boolean;
  attributes?: Readonly<Record<string, string>>;
}

const MEASURES: Readonly<Record<PosterCut, PosterMeasures>> = {
  wide: {
    pad: 16,
    top: 54,
    gap: 10,
    step: 19,
    stepTop: 20,
    title: 24,
    portrait: 150,
    rank: 104,
    line: 19,
    name: 26,
    motto: 22,
    award: 19,
    holder: 19,
    count: 19,
    numeral: 28,
    big: 76,
    tileValue: 24,
    tileLabel: 19,
    listGap: 28,
  },
  tall: {
    pad: 28,
    top: 64,
    gap: 12,
    step: 19,
    stepTop: 26,
    title: 36,
    portrait: 200,
    rank: 124,
    line: 28,
    name: 38,
    motto: 25,
    award: 24,
    holder: 26,
    count: 22,
    numeral: 40,
    big: 110,
    tileValue: 34,
    tileLabel: 19,
    listGap: 40,
  },
  page: {
    pad: 20,
    top: 52,
    gap: 16,
    step: 14,
    stepTop: 20,
    title: 20,
    portrait: 150,
    rank: 104,
    line: 19,
    name: 26,
    motto: 22,
    award: 19,
    holder: 14,
    count: 14,
    numeral: 20,
    big: 56,
    tileValue: 20,
    tileLabel: 14,
    listGap: 28,
  },
};

const LIGHTS: Readonly<Record<PosterLight, { strength: number; down: number }>> = {
  bright: { strength: 0.26, down: 0.25 },
  strong: { strength: 0.22, down: 0.25 },
  regular: { strength: 0.2, down: 0.22 },
  soft: { strength: 0.18, down: 0.2 },
  faint: { strength: 0.16, down: 0.22 },
};
const LIGHT_REACH = 0.74;

const SHEET = {
  wide: { width: 1200, height: 675, pad: 24, gap: 16, foot: 64, letters: 19, across: 4 },
  tall: { width: 1080, height: 1350, pad: 40, gap: 30, foot: 110, letters: 26, across: 2 },
} as const;
export type PosterSheetCut = keyof typeof SHEET;

const CARDS = 4;
const FACE_SIZE = 28;
const CREST_SIZE = 56;
const EMBLEM_SIZE = 120;
const AWARD_ICON = 30;
const COUNT_ICON = 18;
const LINE_ICON = 24;
const LIT_ICON = 56;
const TICK_HEIGHT = 4;
const TILE_GAP = 10;
const TILE_PAD = 4;
const MOST_LARGE_TILES = 4;

const lettersAt = (style: UiTextStyle, size: number, leading: number): UiTextStyle => ({
  ...style,
  size,
  line: Math.round(size * leading),
});

const linesOf = <Each>(all: readonly Each[], across: number): Each[][] =>
  Array.from({ length: Math.ceil(all.length / across) }, (_, line) => all.slice(line * across, (line + 1) * across));

const atHeight = (box: UiBox, width: number, height: number): UiBox => {
  const [top, right, bottom, left] = box.pad ?? [0, 0, 0, 0];
  const natural = heightWithin(box, width);
  const share = Math.max(0, (height - natural) / 2);
  return { ...box, height: Math.max(height, natural), pad: [top + share, right, bottom + share, left] };
};

export const posterCardSize = (cut: PosterSheetCut): PosterSize => {
  const { width, height, pad, gap, foot, across } = SHEET[cut];
  const lines = CARDS / across;
  return {
    width: (width - pad * 2 - gap * (across - 1)) / across,
    height: (height - pad * 2 - foot - gap * lines) / lines,
  };
};

export const posterOf = (look: UiLook, portrait: (url: string | null, own: boolean, size?: number) => UiNode) => {
  const { type, tone, radius } = look;
  const colour = (tint: UiTint) => tintOf(look, tint);
  const gameLetters = (size: number, leading: number): UiTextStyle =>
    lettersAt({ ...type.title, family: FONTS.game, weight: "700" }, size, leading);
  const spacedLetters = (size: number, spacing: number): UiTextStyle => ({
    ...lettersAt(type.control, size, 1.3),
    weight: LIGHT,
    spacing: size * spacing,
  });

  const posterSheet = (
    cards: readonly UiBox[],
    cut: PosterSheetCut,
    foot: { mark: { url: string; shape: number; label: string }; words: readonly string[]; rounded?: boolean },
  ): UiBox => {
    const { width, height, pad, gap, foot: footHeight, letters, across } = SHEET[cut];
    const markHeight = footHeight - 8;
    const mark = image(foot.mark.url, Math.round(markHeight * foot.mark.shape), {
      height: markHeight,
      element: { tag: "span", label: foot.mark.label, attributes: { role: "img" } },
    });
    const written = foot.words.map((words) => text(words.toUpperCase(), spacedLetters(letters, 0.08), tone.ink));
    return column(
      [
        ...linesOf(cards, across).map((line) => row(line, { gap })),
        row([mark, ...written], { height: footHeight, align: "center", justify: "between" }),
      ],
      {
        key: "poster",
        width,
        height,
        gap,
        pad: [pad, pad, pad, pad],
        paint: { fill: tone.ground, radius: foot.rounded ? radius.panel : 0 },
      },
    );
  };

  const posterAt = (cut: PosterCut, { width, height }: PosterSize) => {
    const measures = MEASURES[cut];
    const { pad, top, gap } = measures;
    const inner = { width: width - pad * 2, height: Math.max(0, height - top - pad) };
    const tileFigure = figureOf(tileLook(look, measures));
    const centered = (value: string, style: UiTextStyle, color: UiColor = tone.ink) =>
      text(value, style, color, { align: "center" });

    const spread = (children: UiChildren): UiBox => {
      const shown = children.filter((child): child is UiNode => Boolean(child));
      const used = shown.reduce((total, child) => total + heightWithin(child, inner.width), gap * (shown.length - 1));
      const share = Math.max(0, inner.height - used) / (shown.length + 1);
      return column(shown, { gap: gap + share, pad: [share, 0, 0, 0] });
    };

    const together = (children: UiChildren): UiBox => {
      const body = column(children, { gap: measures.listGap });
      return { ...body, pad: [Math.max(0, inner.height - heightWithin(body, inner.width)) / 2, 0, 0, 0] };
    };

    const card = ({ title, light, body, held = false, own = false, attributes }: PosterCardOptions): UiBox => {
      const { strength, down } = LIGHTS[light];
      const head = text(title.toUpperCase(), spacedLetters(measures.step, 0.12), tone.muted);
      return stack(
        [
          row([head], { width, justify: "center", offset: [0, measures.stepTop] }),
          column([held ? together(body) : spread(body)], {
            width,
            height: height || undefined,
            pad: [top, pad, pad, pad],
          }),
        ],
        {
          key: title,
          width,
          height: height || undefined,
          paint: {
            fill: tone.surface,
            fillRound: { color: blend(tone.surface, tone.gold, strength), at: [0.5, down], reach: LIGHT_REACH },
            border: own ? withAlpha(tone.gold, 0.45) : tone.lineStrong,
            borderWidth: 1,
            radius: radius.panel,
          },
          element: { tag: "article", label: title, attributes },
        },
      );
    };

    const face = (portraitUrl: string | null, crestUrl?: string): UiBox => {
      const size = measures.portrait;
      const halo = column([], {
        width: size,
        height: size,
        paint: { fill: tone.gold, radius: size / 2, glow: { color: withAlpha(tone.gold, 0.35), radius: 36 } },
      });
      const crest = crestUrl && image(crestUrl, CREST_SIZE, { offset: [size + 6 - CREST_SIZE, size - CREST_SIZE] });
      return row(
        [
          stack([halo, { ...portrait(portraitUrl, true, size - 8), offset: [4, 4] }, crest], {
            width: size,
            height: size,
          }),
        ],
        { justify: "center" },
      );
    };

    const emblem = (url: string): UiBox => row([image(url, EMBLEM_SIZE)], { justify: "center" });

    const rank = (value: string): UiNode => {
      const glow = [{ color: withAlpha(tone.gold, 0.5), radius: 40 }];
      return centered(value, { ...gameLetters(measures.rank, 0.9), glow }, tone.gold);
    };

    const line = (value: string): UiNode => centered(value, lettersAt(type.body, measures.line, 1.3));

    const named = (value: string, tint: UiTint): UiNode =>
      centered(value, lettersAt(type.heading, measures.name, 1.1), colour(tint));

    const award = ({ iconUrl, value, tint = "ink" }: PosterFigure): UiBox =>
      row([image(iconUrl, AWARD_ICON), text(value, lettersAt(type.strong, measures.award, 1.3), colour(tint))], {
        gap: 6,
        align: "center",
        justify: "center",
      });

    const motto = (name: string, tint: UiTint, rest: string, loud = false): UiBox => {
      const letters = loud ? gameLetters(measures.motto, 1.15) : lettersAt(type.heading, measures.title, 1.15);
      const paragraph = paragraphOf({ ...look, type: { ...type, body: letters } });
      return { ...paragraph({ parts: [{ word: name, tint }, ` ${rest}`] }), justify: "center" };
    };

    const total = (value: string, caption: string): UiBox =>
      column(
        [
          centered(value, gameLetters(measures.big, 0.95)),
          centered(caption, lettersAt(type.heading, measures.title, 1.15)),
        ],
        { gap },
      );

    const count = ({ iconUrl, value, tint = "ink" }: PosterFigure): UiBox =>
      row([image(iconUrl, COUNT_ICON), text(value, lettersAt(type.body, measures.count, 1.3), colour(tint))], {
        gap: 4,
        align: "center",
      });

    const placeFace = ({ face: shown, own }: PosterPlace): UiNode => {
      if (!shown) return column([], { width: FACE_SIZE, height: FACE_SIZE });
      return "iconUrl" in shown ? image(shown.iconUrl, FACE_SIZE) : portrait(shown.portraitUrl, own, FACE_SIZE);
    };

    const place = (entry: PosterPlace): UiBox => {
      const { key, rank: at, title, tint, own, figures } = entry;
      const numeralWidth = Math.round(measures.numeral * 0.75);
      const numeral = text(String(at), gameLetters(measures.numeral, 1), tone.gold, {
        width: numeralWidth,
        align: "center",
      });
      const name = text(title, lettersAt(type.heading, measures.holder, 1.15), colour(tint), { grow: 1 });
      return column(
        [
          row([numeral, placeFace(entry), name], { gap: 8, align: "center" }),
          figures.length > 0 && row(figures.map(count), { gap: 12, pad: [0, 0, 0, numeralWidth + 8] }),
        ],
        {
          key,
          gap: 4,
          pad: [13, 12, 13, 12],
          paint: {
            fill: own ? withAlpha(tone.gold, 0.1) : withAlpha(tone.ink, 0.05),
            border: own ? tone.gold : withAlpha(tone.ink, 0.08),
            borderWidth: 1,
            radius: 12,
          },
          element: { tag: "li", attributes: { "data-place": String(at), ...(own && { "data-own": "" }) } },
        },
      );
    };

    const places = (entries: readonly PosterPlace[]): UiBox =>
      column(entries.map(place), { gap: 10, element: { tag: "ol" } });

    const lines = (entries: readonly PosterLine[]): UiBox =>
      column(
        entries.map(({ key, iconUrl, title, tint, own, figure }) =>
          row(
            [
              image(iconUrl, LINE_ICON),
              text(title, type.label, tone.ink, { grow: 1 }),
              figure?.iconUrl && image(figure.iconUrl, COUNT_ICON),
              figure && text(figure.value, type.labelStrong, tone.ink),
            ],
            {
              key,
              gap: 7,
              pad: [7, 10, 7, 10],
              align: "center",
              paint: {
                fill: own ? blend(tone.well, tone.gold, 0.14) : tone.well,
                border: own ? tone.gold : withAlpha(colour(tint), 0.35),
                borderWidth: 1,
                radius: radius.control,
              },
              element: { tag: "li", attributes: own ? { "data-own": "" } : {} },
            },
          ),
        ),
        { gap: 7, element: { tag: "ol" } },
      );

    const tiles = (all: readonly PosterTile[], { fills = false }: { fills?: boolean } = {}): UiBox => {
      const large = all.length <= MOST_LARGE_TILES;
      const inRow = cut === "tall" && !fills ? (large ? MOST_LARGE_TILES : 3) : 2;
      const grid = linesOf(all, inRow);
      const rowHeight = fills ? Math.max(0, inner.height - TILE_GAP * (grid.length - 1)) / grid.length : null;
      return column(
        grid.map((line) => {
          const wide = (inner.width - TILE_GAP * (line.length - 1)) / line.length;
          const drawn = line.map((tile) => ({
            ...tileFigure({ ...tile, size: large ? "large" : "small", grow: 1 }),
            justify: "start" as const,
            paint: { fill: withAlpha(tone.ink, 0.05), radius: 12 },
            pad: [TILE_PAD, TILE_PAD, TILE_PAD, TILE_PAD] as const,
          }));
          return row(rowHeight === null ? drawn : drawn.map((tile) => atHeight(tile, wide, rowHeight)), {
            gap: TILE_GAP,
            align: "stretch",
          });
        }),
        { gap: TILE_GAP },
      );
    };

    return { card, face, emblem, rank, line, named, award, motto, total, places, lines, tiles };
  };

  const litIcon = (url: string, strong: boolean): UiBox =>
    column([image(url, LIT_ICON)], {
      paint: { radius: LIT_ICON / 2, glow: { color: withAlpha(tone.gold, strong ? 0.6 : 0.35), radius: LIT_ICON / 2 } },
    });

  const storyTicks = (count: number, shown: number, label: string): UiBox =>
    row(
      Array.from({ length: count }, (_, index) =>
        column([], {
          grow: 1,
          height: TICK_HEIGHT,
          paint: { fill: index <= shown ? tone.ink : withAlpha(tone.ink, 0.25), radius: TICK_HEIGHT / 2 },
          element: { tag: "li", attributes: index === shown ? { "aria-current": "step" } : {} },
        }),
      ),
      { key: "ticks", gap: 6, element: { tag: "ol", label } },
    );

  return { posterSheet, posterAt, litIcon, storyTicks };
};

const tileLook = (look: UiLook, { tileValue, tileLabel }: PosterMeasures): UiLook => {
  const value = lettersAt(look.type.strong, tileValue, 1.15);
  const label = lettersAt(look.type.labelLight, tileLabel, 1.15);
  return { ...look, type: { ...look.type, figure: value, strong: value, label, badge: label } };
};
