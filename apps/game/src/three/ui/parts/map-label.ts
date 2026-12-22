import { tintOf, type UiLook, type UiTint } from "../ui-look";
import { blend, column, image, row, stack, text, type UiBox, type UiNode, type UiText } from "../ui-node";
import { plateOf } from "./plate";

const DISC = 30;
const DISC_ICON = 20;
const RING = 2;
const DASH = [4, 3] as const;
const SIDE_BAR = 3;
const CONTROL_SHADOW = 4;
const WASH = { top: 0.42, foot: 0.32 } as const;

export interface MapDiscOptions {
  iconUrl: string;
  tint: UiTint;
  selected?: boolean;
  dashed?: boolean;
  corners?: readonly (UiNode | false | null)[];
}

export interface MapTagOptions {
  tint: UiTint;
  height: number;
  washed?: boolean;
  sidePad?: number;
}

export interface MapPlateOptions {
  tint: UiTint;
  height: number;
  selected?: boolean;
}

export const mapLabelsOf = (look: UiLook) => {
  const { tone, type, radius, panel } = look;
  const plate = plateOf(look);
  const around = (width: number, height: number, corner: number): UiBox =>
    column([], {
      width: width + RING * 2,
      height: height + RING * 2,
      offset: [-RING, -RING],
      paint: { border: tone.bright, borderWidth: RING, radius: corner + RING },
    });

  const mapDisc = ({ iconUrl, tint, selected = false, dashed = false, corners = [] }: MapDiscOptions): UiBox =>
    stack(
      [
        selected && around(DISC, DISC, DISC / 2),
        row([image(iconUrl, DISC_ICON)], {
          width: DISC,
          height: DISC,
          align: "center",
          justify: "center",
          paint: {
            ...panel.face,
            border: selected ? tone.bright : tintOf(look, tint),
            borderWidth: RING,
            borderDash: dashed ? DASH : undefined,
            radius: DISC / 2,
            shadow: CONTROL_SHADOW,
          },
        }),
        ...corners,
      ],
      { width: DISC, height: DISC },
    );

  const mapTag = (
    children: readonly (UiNode | false | null)[],
    { tint, height, washed = false, sidePad = 0 }: MapTagOptions,
  ): UiBox => {
    const { fill, fillTo } = panel.face;
    const color = tintOf(look, tint);
    const ground = washed
      ? { fill: blend(fill!, color, WASH.top), fillTo: blend(fillTo!, color, WASH.foot), radius: radius.control }
      : { fill, fillTo, radius: height / 2 };
    return row(children, {
      height,
      gap: 3,
      align: "center",
      justify: "center",
      pad: [0, sidePad, 0, sidePad],
      paint: { ...ground, border: color, borderWidth: 1 },
    });
  };

  const mapSeat = (letter: string, tint: UiTint, ink: "dark" | "light"): UiBox =>
    row([text(letter, { ...type.badge, size: 10, line: 15 }, ink === "dark" ? tone.dark : tone.ink)], {
      width: 15,
      height: 15,
      align: "center",
      justify: "center",
      paint: { fill: tintOf(look, tint), radius: 7.5 },
    });

  const mapPlate = (rows: readonly UiNode[], { tint, height, selected = false }: MapPlateOptions): UiBox => {
    const inside = column(rows, { pad: [4, 9, 4, 9], height });
    const bar = column([], { width: SIDE_BAR, height, paint: { fill: tintOf(look, tint) } });
    const open = plate(stack([inside, bar], { height, clipped: true }), {
      corner: "control",
      ...(selected && { edge: "bright", edgeWidth: 1 }),
    });
    if (!selected) return open;
    return row([open], {
      pad: [RING, RING, RING, RING],
      paint: { border: tone.bright, borderWidth: RING, radius: radius.control + RING },
    });
  };

  const mapName = (words: string, tint: UiTint): UiText =>
    text(words, { ...type.body, weight: type.title.weight }, tintOf(look, tint));

  return { mapDisc, mapTag, mapSeat, mapPlate, mapName };
};
