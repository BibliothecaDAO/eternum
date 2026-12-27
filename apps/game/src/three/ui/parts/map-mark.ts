import { MARKER_SHAPES } from "@/tokens";

import type { UiLook } from "../ui-look";
import { image, stack, text, type UiBox, type UiColor } from "../ui-node";
import { cssOf, drawnUrl } from "./drawn";
import { hexagon } from "./hexagon";

const DRAWN_AT = 15;
const SIDE_ACROSS = 7;
const DASH = [3.4, 2.2] as const;

interface MapMarkOptions {
  key?: string;
  at: readonly [x: number, y: number];
  radius: number;
  iconUrl: string;
  emblem: { size: number; y: number };
  tint: UiColor;
  shape: keyof typeof MARKER_SHAPES;
  value?: string;
  dashed?: boolean;
  action?: { label: string; press: () => void };
}

const shapeOf = (shape: MapMarkOptions["shape"]): string => {
  const [tag, attributes] = MARKER_SHAPES[shape];
  const written = Object.entries(attributes).map(([name, value]) => `${name}='${value}'`);
  return `<${tag} ${written.join(" ")}/>`;
};

const shapeUrl = (shape: MapMarkOptions["shape"], fill: UiColor, rim: UiColor): string =>
  drawnUrl(
    SIDE_ACROSS,
    SIDE_ACROSS,
    `<g transform='translate(3.5 3.5)' fill='${cssOf(fill)}' stroke='${cssOf(rim)}' stroke-width='.5'>${shapeOf(shape)}</g>`,
  );

export const mapMarkOf =
  ({ tone, type }: UiLook) =>
  ({ key, at: [x, y], radius, iconUrl, emblem, tint, shape, value, action, dashed = false }: MapMarkOptions): UiBox => {
    const unit = radius / DRAWN_AT;
    const px = (length: number) => length * unit;
    const mark = stack(
      [
        hexagon({
          at: [0, 0],
          radius: px(14),
          fill: tone.well,
          line: tint,
          lineWidth: px(1.4),
          dash: dashed ? [px(DASH[0]), px(DASH[1])] : undefined,
        }),
        image(iconUrl, px(emblem.size), { offset: [px(-emblem.size / 2), px(emblem.y)] }),
        image(shapeUrl(shape, tint, tone.well), px(SIDE_ACROSS), { offset: [px(-10.5), px(4.5)] }),
        value !== undefined &&
          stack([text(value, { ...type.badge, size: px(6), line: px(7), weight: "700", spacing: 0 }, tone.ink)], {
            width: px(12),
            height: px(7),
            offset: [px(-2), px(5)],
            align: "center",
            justify: "center",
            paint: { fill: tone.well, radius: px(2) },
          }),
      ],
      { key, width: 0, height: 0, offset: action ? [radius, radius] : [x, y], silent: true },
    );
    if (!action) return mark;
    return stack([mark], {
      key,
      offset: [x - radius, y - radius],
      width: radius * 2,
      height: radius * 2,
      element: { tag: "button", ...action },
    });
  };
