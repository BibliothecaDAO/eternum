import type { AspectId, LayerPlace } from "@bibliothecadao/types";

import { ASPECT_HEX, HUD_COLORS, luminance, MIST_HEX } from "@/tokens";

import { colorOf, type UiColor, withAlpha } from "./ui-node";
import type { UiRendered } from "./ui-tile";

export type UiMistTint = "surface" | LayerPlace | AspectId | "gold";
export type MistRole = "panel" | "button" | "main" | "burst";

export interface UiMist {
  tint: UiMistTint;
  on: MistRole;
  until?: { across?: number; down?: number };
}

export interface UiMistLook {
  deep: UiColor;
  light: UiColor;
  glow: UiColor;
  reach: number;
  simmer: number;
  firelit: boolean;
  bursts: boolean;
  sparks: number;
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
  until?: UiMist["until"];
}

const ROLES = {
  panel: { cloud: 0.5, pool: 0.6, glow: 0.7, reach: 0, simmer: 0 },
  button: { cloud: 0, pool: 0, glow: 0.9, reach: 14, simmer: 1 },
  burst: { cloud: 1, pool: 1, glow: 1, reach: 0, simmer: 0 },
  main: { cloud: 0, pool: 0.6, glow: 0.9, reach: 14, simmer: 0 },
} as const satisfies Record<MistRole, { cloud: number; pool: number; glow: number; reach: number; simmer: number }>;

const DEEPENED = 0.3;
const INSIDE = { night: 0.15, billow: 0.42 };
const GAMMA = 2.4;

const darkened = ([red, green, blue]: UiColor, share: number): UiColor => [red * share, green * share, blue * share, 1];

const VIOLET = luminance(MIST_HEX.surface.light);

const asDarkAsViolet = (hex: string): UiColor =>
  darkened(colorOf(hex), Math.min(1, (VIOLET / luminance(hex)) ** (1 / GAMMA)));

interface MistTones {
  deep: UiColor;
  light: string;
}

const ofOneColour = (hex: string): MistTones => ({ deep: darkened(colorOf(hex), DEEPENED), light: hex });
const ofThePlace = ({ top, light }: (typeof MIST_HEX)[keyof typeof MIST_HEX]): MistTones => ({
  deep: colorOf(top),
  light,
});

const TINTS: Readonly<Record<UiMistTint, MistTones>> = {
  surface: ofThePlace(MIST_HEX.surface),
  veil: ofThePlace(MIST_HEX.veil),
  hollow: ofThePlace(MIST_HEX.hollow),
  deep: ofThePlace(MIST_HEX.deep),
  1: ofOneColour(ASPECT_HEX[1]),
  2: ofOneColour(ASPECT_HEX[2]),
  3: ofOneColour(ASPECT_HEX[3]),
  4: ofOneColour(ASPECT_HEX[4]),
  gold: ofOneColour(HUD_COLORS.gold),
};

const plain = ({ deep, light }: MistTones) => ({ deep, light: colorOf(light), glow: colorOf(light) });
const insideStone = ({ light }: MistTones) => {
  const dark = asDarkAsViolet(light);
  return { deep: darkened(dark, INSIDE.night), light: darkened(dark, INSIDE.billow), glow: dark };
};

export const CROSSING_LIGHT = colorOf(HUD_COLORS.gold);

export const MIST_TINTS = Object.keys(TINTS).map((name) => (/^\d$/.test(name) ? Number(name) : name)) as UiMistTint[];

export const mistLookOf = ({ tint, on }: UiMist): UiMistLook => {
  const { cloud, pool, glow: shine, reach, simmer } = ROLES[on];
  const inside = on === "panel";
  const { deep, light, glow } = inside ? insideStone(TINTS[tint]) : plain(TINTS[tint]);
  return {
    deep: withAlpha(deep, cloud),
    light: withAlpha(light, pool),
    glow: withAlpha(glow, shine),
    reach,
    simmer,
    firelit: on === "main",
    bursts: on === "burst",
    sparks: inside ? 1 : 0,
  };
};
