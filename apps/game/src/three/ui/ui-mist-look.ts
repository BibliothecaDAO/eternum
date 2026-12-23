import type { AspectId, LayerPlace } from "@bibliothecadao/types";

import { ASPECT_HEX, HUD_COLORS, luminance, MIST_HEX } from "@/tokens";

import { colorOf, type UiColor, withAlpha } from "./ui-node";
import type { UiRendered } from "./ui-tile";

export type UiMistTint = "surface" | LayerPlace | AspectId | "gold";
export type MistRole = "panel" | "button" | "main" | "burst";

export interface UiMistHead {
  foot: number;
  words: readonly [from: number, to: number];
}

export interface UiMist {
  tint: UiMistTint;
  on: MistRole;
  head?: UiMistHead;
}

export interface UiMistLook {
  light: UiColor;
  glow: UiColor;
  reach: number;
  firelit: boolean;
  bursts: boolean;
  inside: boolean;
}

export interface UiMistTouch {
  from: number;
  to: number;
  at: number;
  sweptAt: number;
}

export interface UiMistShown {
  look: UiMistLook;
  radius: number;
  hexagon?: boolean;
  rendered?: UiRendered;
  touch: UiMistTouch;
  veil: number;
  head?: UiMistHead;
}

const ROLES = {
  panel: { pool: 0.6, glow: 0.7, reach: 0 },
  button: { pool: 0, glow: 0.9, reach: 14 },
  burst: { pool: 1, glow: 1, reach: 0 },
  main: { pool: 0.6, glow: 0.9, reach: 14 },
} as const satisfies Record<MistRole, { pool: number; glow: number; reach: number }>;

const INSIDE_BILLOW = 0.42;
const GAMMA = 2.4;

const darkened = ([red, green, blue]: UiColor, share: number): UiColor => [red * share, green * share, blue * share, 1];

const VIOLET = luminance(MIST_HEX.surface.light);

const asDarkAsViolet = (hex: string): UiColor =>
  darkened(colorOf(hex), Math.min(1, (VIOLET / luminance(hex)) ** (1 / GAMMA)));

const TINTS: Readonly<Record<UiMistTint, string>> = {
  surface: MIST_HEX.surface.light,
  veil: MIST_HEX.veil.light,
  hollow: MIST_HEX.hollow.light,
  deep: MIST_HEX.deep.light,
  1: ASPECT_HEX[1],
  2: ASPECT_HEX[2],
  3: ASPECT_HEX[3],
  4: ASPECT_HEX[4],
  gold: HUD_COLORS.gold,
};

const plain = (hex: string) => ({ light: colorOf(hex), glow: colorOf(hex) });
const insideStone = (hex: string) => {
  const dark = asDarkAsViolet(hex);
  return { light: darkened(dark, INSIDE_BILLOW), glow: dark };
};

export const CROSSING_LIGHT = colorOf(HUD_COLORS.gold);

export const MIST_TINTS = Object.keys(TINTS).map((name) => (/^\d$/.test(name) ? Number(name) : name)) as UiMistTint[];

export const mistLookOf = ({ tint, on }: UiMist): UiMistLook => {
  const { pool, glow: shine, reach } = ROLES[on];
  const inside = on === "panel";
  const { light, glow } = inside ? insideStone(TINTS[tint]) : plain(TINTS[tint]);
  return {
    light: withAlpha(light, pool),
    glow: withAlpha(glow, shine),
    reach,
    firelit: on === "main",
    bursts: on === "burst",
    inside,
  };
};
