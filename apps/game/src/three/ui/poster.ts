import { FONTS } from "@/tokens";

import design from "../constants/kit/look.json";
import type { UiLook } from "./ui-look";
import {
  colorOf,
  image,
  row,
  stack,
  text,
  type UiBox,
  type UiColor,
  type UiNode,
  type UiTextStyle,
  withAlpha,
} from "./ui-node";

export interface PosterSize {
  width: number;
  height: number;
}

interface PosterShade extends PosterSize {
  left: number;
  top: number;
  from: number;
  to: number;
  across?: boolean;
}

interface PosterLight {
  x: number;
  y: number;
  radius: number;
  strength: number;
}

interface PosterGround {
  painting: string;
  glow: string;
  light: PosterLight;
  shades: readonly PosterShade[];
}

const SHADE = colorOf(design.poster.shade);
const HEADLINE_EDGE = colorOf(design.poster.headlineEdge, 0.6);
const RIM = colorOf(design.poster.rim);
const RIM_PX = 4;
const PAINTING_BRIGHT = 0.62;
const LEAST_LETTERS = 0.4;

const lettersIn = (family: string, size: number, weight: string, tall: number): UiTextStyle => ({
  family,
  size,
  line: Math.ceil(size * tall),
  weight,
});

const groundOf = ({ width, height }: PosterSize, { painting, glow, light, shades }: PosterGround): UiBox =>
  stack(
    [
      image(painting, width, { height, fill: true, bright: PAINTING_BRIGHT }),
      lightAt(light, glow),
      ...shades.map(shadeOf),
    ],
    { width, height, align: "start" },
  );

const shadeOf = ({ left, top, width, height, from, to, across }: PosterShade): UiBox =>
  row([], {
    width,
    height,
    offset: [left, top],
    paint: { fill: withAlpha(SHADE, from), fillTo: withAlpha(SHADE, to), fillAcross: across },
  });

const lightAt = ({ x, y, radius, strength }: PosterLight, glow: string): UiBox =>
  row([], {
    width: 2,
    height: 2,
    offset: [x - 1, y - 1],
    paint: { radius: 1, glow: { color: colorOf(glow, strength), radius } },
  });

export const litPicture = (url: string, size: number, glow: string): UiBox =>
  stack([lightAt({ x: size / 2, y: size / 2, radius: size * 0.7, strength: 0.8 }, glow), image(url, size)], {
    width: size,
    height: size,
    align: "start",
  });

export const posterOf = ({ tone }: UiLook) => {
  const LETTERS = {
    plain: (size: number) => lettersIn(FONTS.body, size, "500", 1.25),
    strong: (size: number) => lettersIn(FONTS.body, size, "700", 1.25),
    name: (size: number) => lettersIn(FONTS.display, size, "400", 1.1),
    headline: (size: number) => ({
      ...lettersIn(FONTS.display, size, "400", 1.1),
      glow: [{ color: HEADLINE_EDGE, radius: 18, y: 4 }],
    }),
    great: (size: number) => ({
      ...lettersIn(FONTS.game, size, "700", 1),
      glow: [{ color: withAlpha(tone.gold, 0.45), radius: 34 }],
    }),
    foot: (size: number) => lettersIn(FONTS.ui, size, "400", 1.4),
  } satisfies Record<string, (size: number) => UiTextStyle>;

  const posterLine = (value: string, role: keyof typeof LETTERS, size: number, color: UiColor = tone.ink): UiNode =>
    text(value, LETTERS[role](size), color, { lines: 1, leastSize: Math.round(size * LEAST_LETTERS), shrink: true });

  const poster = (size: PosterSize, ground: PosterGround, page: UiNode): UiBox =>
    stack([groundOf(size, ground), page], { ...size, align: "start", paint: { fill: tone.ground } });

  const rimmedPortrait = (portrait: string, size: number, mark: { url: string; size: number } | null): UiBox => {
    const within = size - RIM_PX * 2;
    return stack(
      [
        row([], {
          width: size,
          height: size,
          paint: { radius: size / 2, fill: RIM, glow: { color: withAlpha(tone.gold, 0.35), radius: 36 } },
        }),
        image(portrait, within, { radius: within / 2, offset: [RIM_PX, RIM_PX] }),
        mark && image(mark.url, mark.size, { offset: [size - mark.size + 10, size - mark.size] }),
      ],
      { width: size, height: size, align: "start" },
    );
  };
  return { poster, posterLine, rimmedPortrait };
};
