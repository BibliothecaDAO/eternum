import type { AspectId, LayerPlace } from "@bibliothecadao/types";

import { ASPECT_HEX, HUD_COLORS, MIST_HEX } from "@/tokens";

import { colorOf, type UiColor, withAlpha } from "./ui-node";

export type UiMistTint = "surface" | LayerPlace | AspectId | "gold";
type MistRole = "panel" | "button" | "main";

export interface UiMist {
  tint: UiMistTint;
  on: MistRole;
}

export interface UiMistLook {
  deep: UiColor;
  light: UiColor;
  glow: UiColor;
  reach: number;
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
  touch: UiMistTouch;
  veil: number;
}

const ROLES = {
  panel: { cloud: 0.5, pool: 0.12, glow: 0.7, reach: 0 },
  button: { cloud: 0, pool: 0, glow: 0.9, reach: 14 },
  main: { cloud: 0.35, pool: 0.6, glow: 0.9, reach: 14 },
} as const satisfies Record<MistRole, { cloud: number; pool: number; glow: number; reach: number }>;

const DEEPENED = 0.3;

const deepened = (hex: string): UiColor => {
  const [red, green, blue] = colorOf(hex);
  return [red * DEEPENED, green * DEEPENED, blue * DEEPENED, 1];
};

const ofOneColour = (hex: string) => ({ deep: deepened(hex), light: colorOf(hex) });
const ofThePlace = ({ top, light }: { top: string; light: string }) => ({ deep: colorOf(top), light: colorOf(light) });

const TINTS: Readonly<Record<UiMistTint, { deep: UiColor; light: UiColor }>> = {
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

export const MIST_TINTS = Object.keys(TINTS).map((name) => (/^\d$/.test(name) ? Number(name) : name)) as UiMistTint[];

export const mistLookOf = ({ tint, on }: UiMist): UiMistLook => {
  const { cloud, pool, glow, reach } = ROLES[on];
  const { deep, light } = TINTS[tint];
  return { deep: withAlpha(deep, cloud), light: withAlpha(light, pool), glow: withAlpha(light, glow), reach };
};
