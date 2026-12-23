import type { AspectId, LayerPlace } from "@bibliothecadao/types";

import { ASPECT_HEX, HUD_COLORS, MIST_HEX } from "@/tokens";

import { colorOf, type UiColor, withAlpha } from "./ui-node";
import type { UiRendered } from "./ui-tile";

export type UiMistTint = "surface" | LayerPlace | AspectId | "gold";
type MistRole = "veil" | "panel" | "button" | "main";

export interface UiMist {
  tint: UiMistTint;
  on: MistRole;
}

export interface UiMistLook {
  deep: UiColor;
  light: UiColor;
  glow: UiColor;
  reach: number;
  simmer: number;
  veils: boolean;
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
}

const ROLES = {
  veil: { cloud: 0.88, pool: 1, glow: 0, reach: 40, simmer: 0 },
  panel: { cloud: 0.5, pool: 0.12, glow: 0.7, reach: 0, simmer: 0 },
  button: { cloud: 0, pool: 0, glow: 0.9, reach: 14, simmer: 0.35 },
  main: { cloud: 0, pool: 0.6, glow: 0.9, reach: 14, simmer: 0.8 },
} as const satisfies Record<MistRole, { cloud: number; pool: number; glow: number; reach: number; simmer: number }>;

const DEEPENED = 0.3;
const NIGHT = 0.55;

const darkened = ([red, green, blue]: UiColor, share: number): UiColor => [red * share, green * share, blue * share, 1];

interface MistTones {
  night: UiColor;
  deep: UiColor;
  light: UiColor;
}

const ofOneColour = (hex: string): MistTones => {
  const deep = darkened(colorOf(hex), DEEPENED);
  return { night: darkened(deep, NIGHT), deep, light: colorOf(hex) };
};
const ofThePlace = ({ deep, top, light }: (typeof MIST_HEX)[keyof typeof MIST_HEX]): MistTones => ({
  night: darkened(colorOf(deep), NIGHT),
  deep: colorOf(top),
  light: colorOf(light),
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

export const CROSSING_LIGHT = colorOf(HUD_COLORS.gold);

export const MIST_TINTS = Object.keys(TINTS).map((name) => (/^\d$/.test(name) ? Number(name) : name)) as UiMistTint[];

export const mistLookOf = ({ tint, on }: UiMist): UiMistLook => {
  const { cloud, pool, glow, reach, simmer } = ROLES[on];
  const { night, deep, light } = TINTS[tint];
  const veils = on === "veil";
  return {
    deep: withAlpha(veils ? night : deep, cloud),
    light: withAlpha(veils ? deep : light, pool),
    glow: withAlpha(light, glow),
    reach,
    simmer,
    veils,
  };
};
