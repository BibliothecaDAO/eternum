import type { AspectId } from "@bibliothecadao/types";

import { aspectOnSea } from "@/tokens";

import { insideFrame } from "../ui-faces";
import { hexagon } from "./hexagon";
import { outlinedIn } from "./outlined";
import { tintOf, type UiLook, type UiTint } from "../ui-look";
import {
  colorOf,
  column,
  image,
  row,
  stack,
  text,
  type UiBox,
  type UiColor,
  type UiElement,
  type UiInsets,
  type UiNode,
  type UiPaint,
  type UiPress,
  withAlpha,
} from "../ui-node";
import { textWidth } from "../ui-type";

export const MAP_DISC_SIZE = 34;
const PICKED_LINE = 2;
const PICKED_GLOW = { strength: 0.32, reach: 22 } as const;
const DISC_ICON = 24;
const ACROSS = (MAP_DISC_SIZE * Math.sqrt(3)) / 2;
const RING = 2;
const DASH = [4, 3] as const;
const PLATE_RIM = 3;
const WASH = { top: 0.6, foot: 0.45, radius: 4 } as const;
const SIDE_BAR = 3;
const BAR_GAP = 5;
const COUNT_PLATE = { radius: 7, rim: 1.5, side: 8, height: 24 } as const;
const SIDE_DOT = { size: 8, rim: 1 } as const;
const RIM_SIDES = [-1, 0, 1].flatMap((x) =>
  [-1, 0, 1].filter((y) => x !== 0 || y !== 0).map((y) => [x * SIDE_DOT.rim, y * SIDE_DOT.rim] as const),
);
const CREST = { sign: 14, ring: 1.5 } as const;
const REFUSAL = { fill: 0.88, width: 248, side: 12, radius: 13 } as const;
const MESSAGE = { fill: 0.72, height: 26, side: 10 } as const;
const BAR_AT = 10;
const PLATE_ROOM: UiInsets = [8, BAR_AT + SIDE_BAR + BAR_GAP, 8, BAR_AT];

const LANDMARK = {
  desktop: { sign: 34, word: 18, figure: 20, height: 84 },
  phone: { sign: 26, word: 13, figure: 14, height: 66 },
} as const;
const landmarkSizes = (phone: boolean) => LANDMARK[phone ? "phone" : "desktop"];
export const landmarkHeight = (phone: boolean): number => landmarkSizes(phone).height;

type MapSide = "own" | "ally" | "foe";
export type TroopSide = MapSide | "none";

export const hexagonOf = ({ disc }: UiLook, side: TroopSide): UiPaint => disc[side === "none" ? "button" : side].rest;

interface MapDiscOptions {
  iconUrl: string;
  side?: MapSide;
  tint: UiTint;
  selected?: boolean;
  dashed?: boolean;
  corners?: readonly (UiNode | false | null)[];
}

interface MapTagOptions {
  side?: MapSide;
  tint: UiTint;
  height: number;
  plate?: "washed" | "dark";
  sidePad?: number;
}

interface MapCountOptions {
  tint: UiTint;
  under?: UiNode | false | null;
}

interface MapPlateOptions {
  tint: UiTint;
  height: number;
  selected?: boolean;
}

interface LandmarkOptions {
  signUrl?: string;
  rank?: string;
  mine?: string;
  word: string;
  figure: string;
  column: readonly string[];
  aspect: AspectId | null;
  width: number;
  phone: boolean;
  label: string;
  press: UiPress;
  attributes?: UiElement["attributes"];
}

export const mapLabelOf = (look: UiLook) => {
  const { tone, type } = look;
  const cut = (across: number, fill: UiColor, line: UiColor, dash?: readonly [number, number]): UiBox =>
    hexagon({
      at: [MAP_DISC_SIZE / 2, MAP_DISC_SIZE / 2],
      radius: (across - RING) / Math.sqrt(3),
      fill,
      line,
      lineWidth: RING,
      dash,
    });

  const disc = ({ iconUrl, side, tint, selected = false, dashed = false, corners = [] }: MapDiscOptions): UiBox =>
    stack(
      [
        selected && cut(ACROSS + RING * 3, withAlpha(tone.bright, 0), tone.bright),
        !side && cut(ACROSS, tone.well, tintOf(look, tint), dashed ? DASH : undefined),
        side && dashed && cut(ACROSS + RING, withAlpha(tone.well, 0), tintOf(look, tint), DASH),
        row([image(iconUrl, DISC_ICON)], {
          width: MAP_DISC_SIZE,
          height: MAP_DISC_SIZE,
          align: "center",
          justify: "center",
          paint: side && hexagonOf(look, side),
        }),
        ...corners,
      ],
      { width: MAP_DISC_SIZE, height: MAP_DISC_SIZE },
    );

  const tag = (
    children: readonly (UiNode | false | null)[],
    { side, tint, height, plate, sidePad = 0 }: MapTagOptions,
  ): UiBox => {
    const color = tintOf(look, tint);
    const held = { gap: 3, align: "center", justify: "center" } as const;
    const pad: UiInsets = [0, sidePad, 0, sidePad];
    if (side) return row(children, { ...held, height, pad, paint: look.surface[side].rest });
    if (!plate)
      return row(children, {
        ...held,
        height,
        pad,
        paint: { fill: tone.raised, fillTo: tone.well, border: color, borderWidth: 1, radius: height / 2 },
      });
    const inner = Math.max(0, sidePad - PLATE_RIM);
    const wash = row(children, {
      ...held,
      height: height - PLATE_RIM * 2,
      pad: [0, inner, 0, inner],
      paint:
        plate === "washed"
          ? { fill: withAlpha(color, WASH.top), fillTo: withAlpha(color, WASH.foot), radius: WASH.radius }
          : undefined,
    });
    return row([wash], { height, pad: [PLATE_RIM, PLATE_RIM, PLATE_RIM, PLATE_RIM], paint: look.surface.block.rest });
  };

  const seat = (letter: string, tint: UiTint, ink: "dark" | "light"): UiBox =>
    row([text(letter, { ...type.badge, size: 10, line: 15 }, ink === "dark" ? tone.dark : tone.ink)], {
      width: 15,
      height: 15,
      align: "center",
      justify: "center",
      paint: { fill: tintOf(look, tint), radius: 7.5 },
    });

  const opened = (rows: readonly UiNode[], { tint, height, selected = false }: MapPlateOptions): UiBox => {
    const bar = column([], { width: SIDE_BAR, height, paint: { fill: tintOf(look, tint) } });
    const { rest } = look.surface.block;
    return row([bar, column(rows, { height })], {
      gap: BAR_GAP,
      pad: insideFrame(look.frame.block, PLATE_ROOM, look.ends.block),
      paint: selected ? { ...rest, border: tone.gold, borderWidth: PICKED_LINE } : rest,
    });
  };

  const count = (figures: readonly (UiNode | false | null | undefined)[], { tint, under }: MapCountOptions): UiBox => {
    const { radius, rim, side, height } = COUNT_PLATE;
    return column([row(figures, { gap: 4, align: "center", justify: "center" }), under], {
      height: under ? undefined : height,
      justify: "center",
      pad: under ? [2, side, 4, side] : [0, side, 0, side],
      paint: { fill: tone.raised, fillTo: tone.well, border: tintOf(look, tint), borderWidth: rim, radius },
    });
  };

  const bareCount = (word: string, tint: UiTint): UiNode => {
    const rim = RIM_SIDES.map(([x, y]) => ({ color: tone.dark, radius: 0, x, y }));
    const number = text(word, { ...type.labelStrong, glow: rim }, tintOf(look, tint), {
      lines: 1,
      element: { tag: "span", attributes: { "data-count": "" } },
    });
    return row([number], { pad: [0, SIDE_DOT.rim, 0, SIDE_DOT.rim] });
  };

  const sideDot = (tint: UiTint): UiBox =>
    column([], {
      width: SIDE_DOT.size,
      height: SIDE_DOT.size,
      paint: { fill: tintOf(look, tint), border: tone.dark, borderWidth: SIDE_DOT.rim, radius: SIDE_DOT.size / 2 },
    });

  const pickedGlow = (across: number): UiBox =>
    stack([], {
      width: across,
      height: across,
      untouched: true,
      silent: true,
      paint: {
        radius: across / 2,
        fill: withAlpha(tone.gold, PICKED_GLOW.strength),
        glow: { color: tone.gold, radius: PICKED_GLOW.reach },
      },
    });

  const crest = (iconUrl: string, colour: UiColor): UiBox => {
    const size = CREST.sign + 2 * CREST.ring;
    return stack([image(iconUrl, CREST.sign, { offset: [CREST.ring, CREST.ring] })], {
      width: size,
      height: size,
      paint: { fill: colour, radius: size / 2 },
    });
  };

  const message = (children: readonly (UiNode | false | null | undefined)[]): UiBox =>
    row(children, {
      height: MESSAGE.height,
      pad: [0, MESSAGE.side, 0, MESSAGE.side],
      gap: 4,
      align: "center",
      justify: "center",
      paint: { fill: withAlpha(tone.well, MESSAGE.fill), radius: MESSAGE.height / 2 },
    });

  const plateSaying = (words: string, ink: UiColor): UiBox =>
    row([text(words, type.strong, ink, { lines: 2, align: "center", shrink: true })], {
      width: REFUSAL.width,
      pad: [6, REFUSAL.side, 6, REFUSAL.side],
      align: "center",
      justify: "center",
      paint: { fill: withAlpha(tone.well, REFUSAL.fill), radius: REFUSAL.radius },
    });

  const refusal = (words: string): UiBox => plateSaying(words, tone.bad);

  const warning = (words: string): UiBox => plateSaying(words, tone.ink);

  const name = (words: string, tint: UiTint): UiNode =>
    text(words, { ...type.body, weight: type.title.weight }, tintOf(look, tint));

  const landmark = (options: LandmarkOptions): UiBox => {
    const {
      signUrl,
      rank,
      mine,
      word,
      figure,
      column: figures,
      aspect,
      width,
      phone,
      label,
      press,
      attributes,
    } = options;
    const { sign, word: wordSize, figure: figureSize, height } = landmarkSizes(phone);
    const letters = (size: number) => outlinedIn(look)({ ...type.strong, size, line: Math.round(size * 1.15) });
    const said = (words: string, size: number, ink: UiTint) =>
      text(words, letters(size), tintOf(look, ink), { lines: 1, leastSize: type.label.size });
    const widest = Math.max(...[figure, ...figures].map((each) => textWidth(each, letters(figureSize))));
    const sharedSize = Math.min(figureSize, Math.floor((figureSize * width) / widest));
    return column(
      [
        row(
          [
            signUrl !== undefined && image(signUrl, sign),
            rank !== undefined && said(rank, wordSize, "ink"),
            phone && mine !== undefined && said(mine, wordSize, "good"),
          ],
          {
            gap: 4,
            align: "center",
          },
        ),
        row([
          said(word, wordSize, aspect === null ? "ink" : colorOf(aspectOnSea(aspect))),
          !phone && mine !== undefined && said(` · ${mine}`, wordSize, "good"),
        ]),
        said(figure, sharedSize, "ink"),
      ],
      {
        width,
        height,
        align: "center",
        hover: look.bare.hover,
        element: { tag: "button", label, press: press ?? undefined, voice: "click", attributes },
      },
    );
  };

  return {
    disc,
    landmark,
    tag,
    seat,
    opened,
    name,
    count,
    bareCount,
    sideDot,
    message,
    refusal,
    warning,
    pickedGlow,
    crest,
  };
};
