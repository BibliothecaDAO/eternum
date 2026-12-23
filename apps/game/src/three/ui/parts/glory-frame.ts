import { type GloryTier, gloryTierName } from "@bibliothecadao/types";

import type { UiLook } from "../ui-look";
import { colorOf, image, row, stack, type UiBox, type UiColor, type UiNode, type UiText, unseen } from "../ui-node";
import { cssOf, drawnUrl } from "./drawn";

interface FrameEnd {
  width: number;
  height: number;
  draw: (light: string, dark: string) => string;
}

interface FrameArt {
  light: UiColor;
  dark: UiColor;
  fill?: UiColor;
  fillTo?: UiColor;
  edge: number;
  lined?: boolean;
  glow?: number;
  radius: number;
  end?: FrameEnd;
}

const LEAST_HEIGHT = 22;
const AROUND_LETTERS = 6;
const SIDE_PAD = 7;
const BESIDE_AN_END = 2;
const END_OVERLAP = 4;
const LINE = 1;

const ART = {
  bronze: { light: colorOf("#c98a58"), dark: colorOf("#7a4a2a"), edge: 1.5, radius: 5 },
  silver: {
    light: colorOf("#dfe6ee"),
    dark: colorOf("#8b98a8"),
    fill: colorOf("#c8d7eb", 0.1),
    edge: 1.5,
    radius: 5,
    end: {
      width: 8,
      height: 12,
      draw: (light, dark) => `<path d='M4 1 7 6 4 11 1 6Z' fill='${light}' stroke='${dark}'/>`,
    },
  },
  gold: {
    light: colorOf("#f6c95a"),
    dark: colorOf("#a8741c"),
    fill: colorOf("#f6c95a", 0.14),
    edge: 2,
    lined: true,
    radius: 3,
    end: {
      width: 11,
      height: 20,
      draw: (light, dark) => `<path d='M10 1 1 10 10 19 7 10Z' fill='${light}' stroke='${dark}'/>`,
    },
  },
  violet: {
    light: colorOf("#c79bff"),
    dark: colorOf("#7a3fe0"),
    fill: colorOf("#7a3fe0", 0.34),
    edge: 2,
    lined: true,
    glow: 5,
    radius: 3,
    end: {
      width: 14,
      height: 22,
      draw: (light, dark) =>
        `<path d='M13 1 5 11 13 21 10 11Z' fill='${dark}' stroke='${light}'/><path d='M5 6 9 11 5 16 1 11Z' fill='${light}' stroke='#3b1a78'/>`,
    },
  },
  legend: {
    light: colorOf("#ffe08a"),
    dark: colorOf("#ff9d2e"),
    fill: colorOf("#ffbe46", 0.42),
    fillTo: colorOf("#96460a", 0.42),
    edge: 2,
    lined: true,
    glow: 9,
    radius: 3,
    end: {
      width: 18,
      height: 26,
      draw: (light, dark) =>
        `<path d='M17 1C9 2 3 5 1 9c4-1 7-1 9 0C6 9 3 11 2 14c3-1 6-1 8 0-3 0-5 2-6 4 5-1 9 1 13 7l-2-12Z' fill='${light}' stroke='${dark}'/>`,
    },
  },
} as const satisfies Record<GloryTier, FrameArt>;

export const gloryFrameOf =
  ({ type }: UiLook) =>
  (name: UiText, tier: GloryTier | undefined): UiNode => {
    if (tier === undefined) return name;
    const art: FrameArt = ART[tier];
    const height = Math.max(LEAST_HEIGHT, name.style.size + AROUND_LETTERS);
    const outside = art.end ? art.end.width - END_OVERLAP : 0;
    const framed = row([name, unseen(gloryTierName(tier), type.label)], {
      height,
      align: "center",
      shrink: true,
      pad: [0, SIDE_PAD + (art.end ? BESIDE_AN_END : 0), 0, SIDE_PAD + (art.end ? BESIDE_AN_END : 0)],
      paint: {
        fill: art.fill,
        fillTo: art.fillTo,
        border: art.light,
        borderWidth: art.edge,
        radius: art.radius,
        glow: art.glow === undefined ? undefined : { color: art.dark, radius: art.glow },
      },
    });
    return stack(
      [
        row([framed], { grow: 1, pad: [0, outside, 0, outside] }),
        art.lined && innerLine(art, outside, height),
        art.end && frameEnd(art, art.end, "start", height),
        art.end && frameEnd(art, art.end, "end", height),
      ],
      { height, shrink: true, element: { tag: "span", attributes: { "data-glory-tier": tier } } },
    );
  };

const innerLine = ({ dark, edge, radius }: FrameArt, outside: number, height: number): UiBox =>
  row(
    [
      row([], {
        grow: 1,
        height: height - edge * 2,
        paint: { border: dark, borderWidth: LINE, radius: Math.max(0, radius - edge) },
      }),
    ],
    { grow: 1, pad: [edge, outside + edge, edge, outside + edge], untouched: true },
  );

const frameEnd = ({ light, dark }: FrameArt, end: FrameEnd, side: "start" | "end", frameHeight: number): UiBox => {
  const { width, height } = end;
  const shape = end.draw(cssOf(light), cssOf(dark));
  const facing = side === "start" ? shape : `<g transform='translate(${width} 0) scale(-1 1)'>${shape}</g>`;
  return row([image(drawnUrl(width, height, facing), width, { height })], {
    grow: 1,
    justify: side,
    offset: [0, (frameHeight - height) / 2],
    untouched: true,
  });
};
