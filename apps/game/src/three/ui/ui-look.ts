import { APP_SHEET, APP_TYPE, ASPECT_HEX, FONTS, HUD_SHEET, SHELL_COLORS } from "@/tokens";
import type { AspectId } from "@bibliothecadao/types";

import { blend, colorOf, type UiColor, type UiInsets, type UiPaint, type UiTextStyle, withAlpha } from "./ui-node";

type UiRole =
  | "display"
  | "figure"
  | "title"
  | "value"
  | "heading"
  | "body"
  | "strong"
  | "control"
  | "label"
  | "labelLight"
  | "labelStrong"
  | "badge"
  | "caps"
  | "tab"
  | "place";
type UiTone =
  | "ink"
  | "muted"
  | "dark"
  | "gold"
  | "bright"
  | "accent"
  | "good"
  | "bad"
  | "warn"
  | "line"
  | "lineStrong"
  | "divider"
  | "ground"
  | "surface"
  | "raised"
  | "well";
export type UiTint = UiTone | UiColor;
type UiRarity = 1 | 2 | 3 | 4 | 5;
export type UiButtonKind = "primary" | "secondary" | "quiet" | "danger";

interface UiButtonFace {
  type: UiTextStyle;
  ink: UiColor;
  paint: UiPaint;
  hover: UiPaint;
}

interface UiSwitchFace {
  thumb: UiColor;
  fill: UiColor;
  border: UiColor;
}

export interface UiLook {
  type: Readonly<Record<UiRole, UiTextStyle>>;
  tone: Readonly<Record<UiTone, UiColor>>;
  radius: Readonly<Record<"chip" | "control" | "panel", number>>;
  rarity: Readonly<Record<UiRarity, UiColor>>;
  aspect: Readonly<Record<AspectId, UiColor>>;
  control: number;
  hover: UiColor;
  chosen: UiColor;
  chip: { fill: UiColor; height: number; sidePad: number; iconSize: number; gap: number };
  panel: { face: UiPaint; iconSize: number; titlePad: UiInsets; bodyPad: UiInsets };
  field: { type: UiTextStyle; iconSize: number; pad: number };
  notice: { type: UiTextStyle; iconSize: number; gap: number; pad: UiInsets; fill: UiColor };
  switch: { width: number; height: number; thumb: number; on: UiSwitchFace; off: UiSwitchFace };
  button: { iconSize: number; faces: Readonly<Record<UiButtonKind, UiButtonFace>> };
}

export const tintOf = ({ tone }: UiLook, tint: UiTint): UiColor => (typeof tint === "string" ? tone[tint] : tint);

export const LIGHT = "400";

export const RARITY_TINTS: UiLook["rarity"] = {
  1: colorOf(HUD_SHEET["rarity-1"]),
  2: colorOf(HUD_SHEET["rarity-2"]),
  3: colorOf(HUD_SHEET["rarity-3"]),
  4: colorOf(HUD_SHEET["rarity-4"]),
  5: colorOf(HUD_SHEET["rarity-5"]),
};

export const ASPECT_TINTS: UiLook["aspect"] = {
  1: colorOf(ASPECT_HEX[1]),
  2: colorOf(ASPECT_HEX[2]),
  3: colorOf(ASPECT_HEX[3]),
  4: colorOf(ASPECT_HEX[4]),
};

const CAPS_SPACING = 0.08;
const DISPLAY_SPACING = 0.02;

type Letters = Record<"label" | "badge" | "value", UiTextStyle>;

export const displayRolesOf = ({ label, badge, value }: Letters): Pick<UiLook["type"], "caps" | "tab" | "place"> => ({
  caps: { ...label, family: FONTS.display, spacing: label.size * CAPS_SPACING },
  tab: { ...badge, family: FONTS.display },
  place: { ...value, family: FONTS.display, spacing: value.size * DISPLAY_SPACING },
});

const pixels = (value: string): number => parseFloat(value);

const styleOf = ({ size, line, weight, face }: (typeof APP_TYPE)[keyof typeof APP_TYPE]): UiTextStyle => ({
  family: FONTS[face],
  size: pixels(size),
  line: pixels(line),
  weight,
});

const letters = {
  display: styleOf(APP_TYPE.display),
  figure: styleOf(APP_TYPE.figure),
  title: styleOf(APP_TYPE.title),
  value: { ...styleOf(APP_TYPE.strong), size: 22, line: 26 },
  heading: styleOf(APP_TYPE.heading),
  body: styleOf(APP_TYPE.body),
  strong: styleOf(APP_TYPE.strong),
  control: styleOf(APP_TYPE.control),
  label: styleOf(APP_TYPE.label),
  labelLight: { ...styleOf(APP_TYPE.label), weight: LIGHT },
  labelStrong: { ...styleOf(APP_TYPE.label), weight: APP_TYPE.strong.weight },
  badge: { ...styleOf(APP_TYPE.label), weight: APP_TYPE.strong.weight },
};
const type: UiLook["type"] = { ...letters, ...displayRolesOf(letters) };

const tone = {
  ink: colorOf(APP_SHEET.ink),
  muted: colorOf(APP_SHEET.muted),
  dark: colorOf(APP_SHEET.dark),
  gold: colorOf(APP_SHEET.gold),
  bright: colorOf(SHELL_COLORS.gold2),
  accent: colorOf(APP_SHEET.accent),
  good: colorOf(APP_SHEET.good),
  bad: colorOf(APP_SHEET.bad),
  warn: colorOf(APP_SHEET.warn),
  line: colorOf(APP_SHEET.line),
  lineStrong: colorOf(APP_SHEET["line-strong"]),
  divider: withAlpha(colorOf(APP_SHEET.line), 0.7),
  ground: colorOf(APP_SHEET.ground),
  surface: colorOf(APP_SHEET.surface),
  raised: colorOf(APP_SHEET["surface-2"]),
  well: colorOf(APP_SHEET.well),
} satisfies UiLook["tone"];

const radius = {
  chip: pixels(APP_SHEET["radius-chip"]),
  control: pixels(APP_SHEET["radius-control"]),
  panel: pixels(APP_SHEET["radius-panel"]),
};

const hover = withAlpha(tone.accent, 0.08);
const WHITE: UiColor = [1, 1, 1, 1];

export const APP_LOOK: UiLook = {
  type,
  tone,
  rarity: RARITY_TINTS,
  aspect: ASPECT_TINTS,
  radius,
  control: pixels(APP_SHEET.control),
  hover,
  chosen: withAlpha(tone.accent, 0.14),
  chip: { fill: [0.06, 0.05, 0.04, 0.72], height: 28, sidePad: 10, iconSize: 18, gap: 6 },
  panel: {
    face: { fill: withAlpha(tone.surface, 0.94), border: tone.line, borderWidth: 1, radius: radius.panel, shadow: 24 },
    iconSize: 26,
    titlePad: [16, 20, 16, 20],
    bodyPad: [20, 20, 20, 20],
  },
  field: { type: type.body, iconSize: 20, pad: 16 },
  notice: { type: type.body, iconSize: 22, gap: 16, pad: [12, 16, 12, 16], fill: tone.surface },
  switch: {
    width: 48,
    height: 28,
    thumb: 20,
    on: { thumb: tone.gold, fill: withAlpha(tone.gold, 0.3), border: tone.gold },
    off: { thumb: tone.muted, fill: tone.well, border: tone.lineStrong },
  },
  button: {
    iconSize: 22,
    faces: {
      primary: {
        type: type.control,
        ink: tone.dark,
        paint: { fill: tone.gold, radius: radius.control },
        hover: { fill: blend(tone.gold, WHITE, 0.12) },
      },
      secondary: {
        type: type.control,
        ink: tone.ink,
        paint: { fill: tone.raised, border: tone.lineStrong, borderWidth: 1, radius: radius.control },
        hover: { border: tone.accent },
      },
      quiet: {
        type: type.control,
        ink: tone.muted,
        paint: { fill: withAlpha(hover, 0), radius: radius.control },
        hover: { fill: hover },
      },
      danger: {
        type: type.control,
        ink: tone.ink,
        paint: { fill: blend(tone.raised, tone.bad, 0.44), border: tone.bad, borderWidth: 1, radius: radius.control },
        hover: { fill: blend(tone.raised, tone.bad, 0.58) },
      },
    },
  },
};
