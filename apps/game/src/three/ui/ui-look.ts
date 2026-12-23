import { APP_SHEET, APP_TYPE, ASPECT_HEX, FONTS, HUD_SHEET } from "@/tokens";
import type { AspectId } from "@bibliothecadao/types";

import { FACE_RADIUS, insideFrame, type UiFace, type UiFaces, skinFacesOf } from "./ui-faces";
import { colorOf, type UiColor, type UiInsets, type UiTextStyle, withAlpha } from "./ui-node";
import { UI_SKIN } from "./ui-skin";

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

export interface UiLook extends UiFaces {
  type: Readonly<Record<UiRole, UiTextStyle>>;
  windowTitle: (width: number) => UiTextStyle;
  tone: Readonly<Record<UiTone, UiColor>>;
  radius: Readonly<Record<"chip" | "control" | "panel", number>>;
  rarity: Readonly<Record<UiRarity, UiColor>>;
  aspect: Readonly<Record<AspectId, UiColor>>;
  control: number;
  bare: UiFace;
  hover: UiColor;
  focus: UiColor;
  count: { fill: UiColor; fillTo: UiColor; rim: UiColor; ink: UiColor };
  title: Readonly<Record<"gold" | "lilac", { ink: UiColor; edge: UiColor }>>;
  shade: Readonly<Record<"top" | "foot", UiColor>>;
  bar: {
    track: UiColor;
    edge: UiColor;
    ringTrack: UiColor;
    fill: Readonly<Partial<Record<UiTone, readonly [UiColor, UiColor]>>>;
  };
  chip: { height: number; sidePad: number; iconSize: number; gap: number };
  panel: { iconSize: number; titlePad: UiInsets; bodyPad: UiInsets };
  window: { bodyPad: UiInsets };
  field: { type: UiTextStyle; iconSize: number; pad: number };
  notice: { type: UiTextStyle; iconSize: number; gap: number; pad: UiInsets };
  switch: { width: number; height: number; thumb: number };
  button: { iconSize: number; type: Readonly<Record<UiButtonKind, UiTextStyle>> };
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
  control: { ...styleOf(APP_TYPE.control), family: FONTS.body, weight: APP_TYPE.strong.weight },
  label: styleOf(APP_TYPE.label),
  labelLight: { ...styleOf(APP_TYPE.label), weight: LIGHT },
  labelStrong: { ...styleOf(APP_TYPE.label), weight: APP_TYPE.strong.weight },
  badge: { ...styleOf(APP_TYPE.label), weight: APP_TYPE.strong.weight },
};
const type: UiLook["type"] = { ...letters, ...displayRolesOf(letters) };

const WINDOW_TITLES = [
  { from: 400, size: 28 },
  { from: 350, size: 25 },
  { from: -Infinity, size: 22 },
] as const;

const windowTitle = (width: number): UiTextStyle => ({
  ...letters.title,
  size: WINDOW_TITLES.find(({ from }) => width > from)!.size,
});

const { tone: painted, bar, ring, count, title: titles, shade } = UI_SKIN;

export const SKIN_TONES = {
  ink: colorOf(painted.ink),
  muted: colorOf(painted.muted),
  dark: colorOf(painted.dark),
  gold: colorOf(painted.gold),
  bright: colorOf(painted.gold),
  accent: colorOf(painted.accent),
  good: colorOf(painted.good),
  bad: colorOf(painted.bad),
  warn: colorOf(painted.warn),
  line: withAlpha(colorOf(painted.line), 0.6),
  lineStrong: colorOf(painted.line),
  divider: colorOf(painted.divider),
  ground: colorOf(painted.ground),
  surface: colorOf(painted.surface),
  raised: colorOf(painted.raised),
  well: colorOf(painted.well),
} satisfies UiLook["tone"];

const filled = ([top, foot]: readonly [string, string]) => [colorOf(top), colorOf(foot)] as const;

const FACES = skinFacesOf(UI_SKIN);

export const underTitle = (surface: "card" | "sheet", [top, right, bottom, left]: UiInsets): UiInsets => {
  const [, ...clear] = insideFrame(FACES.frame[surface], [top, right, bottom, left]);
  return [top, ...clear];
};

export const overRule = ([top, right, bottom, left]: UiInsets): UiInsets => {
  const [head, across, , back] = insideFrame(FACES.frame.card, [top, right, bottom, left]);
  return [head, across, bottom, back];
};

const HOVER = withAlpha(SKIN_TONES.accent, 0.1);
const UNDRAWN = { radius: FACE_RADIUS };

export const SKIN_LOOK = {
  ...FACES,
  bare: { rest: UNDRAWN, hover: { ...UNDRAWN, fill: HOVER }, chosen: FACES.surface.tab.rest, off: UNDRAWN },
  hover: HOVER,
  focus: colorOf(UI_SKIN.focus.color),
  count: {
    fill: colorOf(count.fill[0]),
    fillTo: colorOf(count.fill[1]),
    rim: colorOf(count.rim),
    ink: colorOf(count.ink),
  },
  title: {
    gold: { ink: colorOf(titles.gold.ink), edge: colorOf(titles.gold.edge) },
    lilac: { ink: colorOf(titles.lilac.ink), edge: colorOf(titles.lilac.edge) },
  },
  shade: { top: colorOf(shade.top), foot: colorOf(shade.foot) },
  bar: {
    track: colorOf(bar.track),
    edge: colorOf(bar.edge),
    ringTrack: colorOf(ring.track),
    fill: {
      good: filled(bar.fill.good),
      gold: filled(bar.fill.gold),
      bad: filled(bar.fill.bad),
      warn: filled(bar.fill.warn),
    },
  },
} satisfies Partial<UiLook>;

const radius = {
  chip: pixels(APP_SHEET["radius-chip"]),
  control: pixels(APP_SHEET["radius-control"]),
  panel: pixels(APP_SHEET["radius-panel"]),
};

export const APP_LOOK: UiLook = {
  ...SKIN_LOOK,
  type,
  windowTitle,
  tone: SKIN_TONES,
  rarity: RARITY_TINTS,
  aspect: ASPECT_TINTS,
  radius,
  control: pixels(APP_SHEET.control),
  chip: { height: 28, sidePad: 10, iconSize: 18, gap: 6 },
  panel: { iconSize: 26, titlePad: overRule([14, 18, 14, 18]), bodyPad: underTitle("card", [20, 18, 22, 18]) },
  window: { bodyPad: underTitle("sheet", [20, 14, 18, 14]) },
  field: { type: type.body, iconSize: 20, pad: 16 },
  notice: { type: type.body, iconSize: 22, gap: 16, pad: [12, 16, 12, 16] },
  switch: { width: 48, height: 28, thumb: 22 },
  button: {
    iconSize: 22,
    type: { primary: type.control, secondary: type.control, quiet: type.control, danger: type.control },
  },
};
