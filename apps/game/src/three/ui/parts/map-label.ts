import { insideFrame } from "../ui-faces";
import { tintOf, type UiLook, type UiTint } from "../ui-look";
import {
  blend,
  column,
  image,
  row,
  stack,
  text,
  type UiBox,
  type UiInsets,
  type UiNode,
  type UiPaint,
} from "../ui-node";

export const MAP_DISC_SIZE = 34;
const DISC_ICON = 24;
const RING = 2;
const DASH = [4, 3] as const;
const SIDE_BAR = 3;
const BAR_GAP = 5;
const BAR_AT = 10;
const PLATE_ROOM: UiInsets = [8, BAR_AT + SIDE_BAR + BAR_GAP, 8, BAR_AT];
const WASH = { top: 0.42, foot: 0.32 } as const;

export type MapSide = "own" | "ally" | "foe";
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
  washed?: boolean;
  sidePad?: number;
}

interface MapPlateOptions {
  tint: UiTint;
  height: number;
  selected?: boolean;
}

export const mapLabelOf = (look: UiLook) => {
  const { tone, type, radius } = look;
  const around = (width: number, height: number, corner: number): UiBox =>
    column([], {
      width: width + RING * 2,
      height: height + RING * 2,
      offset: [-RING, -RING],
      paint: { border: tone.bright, borderWidth: RING, radius: corner + RING },
    });

  const disc = ({ iconUrl, side, tint, selected = false, dashed = false, corners = [] }: MapDiscOptions): UiBox =>
    stack(
      [
        selected && around(MAP_DISC_SIZE, MAP_DISC_SIZE, MAP_DISC_SIZE / 2),
        row([image(iconUrl, DISC_ICON)], {
          width: MAP_DISC_SIZE,
          height: MAP_DISC_SIZE,
          align: "center",
          justify: "center",
          paint: {
            ...hexagonOf(look, side ?? "none"),
            ...((selected || !side || dashed) && {
              border: selected ? tone.bright : tintOf(look, tint),
              borderWidth: RING,
            }),
            borderDash: dashed ? DASH : undefined,
          },
        }),
        ...corners,
      ],
      { width: MAP_DISC_SIZE, height: MAP_DISC_SIZE },
    );

  const tag = (
    children: readonly (UiNode | false | null)[],
    { side, tint, height, washed = false, sidePad = 0 }: MapTagOptions,
  ): UiBox => {
    const color = tintOf(look, tint);
    const ground = washed
      ? { fill: blend(tone.raised, color, WASH.top), fillTo: blend(tone.well, color, WASH.foot) }
      : { fill: tone.raised, fillTo: tone.well };
    return row(children, {
      height,
      gap: 3,
      align: "center",
      justify: "center",
      pad: [0, sidePad, 0, sidePad],
      paint: side
        ? look.surface[side].rest
        : { ...ground, border: color, borderWidth: 1, radius: washed ? radius.control : height / 2 },
    });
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
    const face = look.surface.block;
    return row([bar, column(rows, { height })], {
      gap: BAR_GAP,
      pad: insideFrame(look.frame.block, PLATE_ROOM, look.ends.block),
      paint: selected ? face.chosen : face.rest,
    });
  };

  const name = (words: string, tint: UiTint): UiNode =>
    text(words, { ...type.body, weight: type.title.weight }, tintOf(look, tint));

  return { disc, tag, seat, opened, name };
};
