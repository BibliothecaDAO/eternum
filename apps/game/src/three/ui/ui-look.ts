import design from "../constants/kit/look.json";
import { tileOf } from "./ui-tile";
import {
  APP_SHEET,
  APP_TYPE,
  ASPECT_HEX,
  BIG_BUTTON_FACE,
  FONTS,
  HUD_SHEET,
  HUD_PHONE,
  type HudMode,
  TITLE_FACE,
} from "@/tokens";
import type { AspectId } from "@bibliothecadao/types";

import { FACE_RADIUS, insideFrame, KIT_FACES, type UiFace, type UiFaces } from "./ui-faces";
import { colorOf, type UiColor, type UiInsets, type UiTextStyle, withAlpha } from "./ui-node";
import { UI_SKIN, type UiSkin } from "./ui-skin";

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
  | "tile"
  | "place"
  | "placeNear"
  | "placeFar"
  | "placeLeast"
  | "strongLarge";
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
export type UiButtonKind = "primary" | "crossing" | "send" | "secondary" | "quiet" | "bare" | "danger";

export interface UiLook extends UiFaces {
  mode: HudMode | null;
  phone: boolean;
  skin: UiSkin;
  type: Readonly<Record<UiRole, UiTextStyle>>;
  windowTitle: (width: number) => UiTextStyle;
  tone: Readonly<Record<UiTone, UiColor>>;
  radius: Readonly<Record<"chip" | "control" | "panel", number>>;
  rarity: Readonly<Record<UiRarity, UiColor>>;
  aspect: Readonly<Record<AspectId, UiColor>>;
  control: number;
  bare: UiFace;
  focus: UiColor;
  count: { fill: UiColor; fillTo: UiColor; rim: UiColor; ink: UiColor };
  title: Readonly<Record<"gold" | "lilac", { ink: UiColor; edge: UiColor }>>;
  shade: Readonly<Record<"top" | "foot", UiColor>>;
  bar: {
    track: UiColor;
    edge: UiColor;
    ringTrack: UiColor;
    fill: Readonly<Partial<Record<UiTone, readonly [UiColor, UiColor]>>> & {
      readonly gold: readonly [UiColor, UiColor];
    };
  };
  chip: { height: number; sidePad: number; iconSize: number; gap: number };
  panel: { iconSize: number; titlePad: UiInsets; bodyPad: UiInsets };
  window: { bodyPad: UiInsets };
  field: { type: UiTextStyle; iconSize: number; pad: number };
  notice: { type: UiTextStyle; iconSize: number; gap: number; pad: UiInsets };
  button: { iconSize: number; type: Readonly<Record<UiButtonKind, UiTextStyle>> };
}

export const tintOf = ({ tone }: UiLook, tint: UiTint): UiColor => (typeof tint === "string" ? tone[tint] : tint);

export const LIGHT = "400";

const RARITY_TINTS: UiLook["rarity"] = {
  1: colorOf(HUD_SHEET["rarity-1"]),
  2: colorOf(HUD_SHEET["rarity-2"]),
  3: colorOf(HUD_SHEET["rarity-3"]),
  4: colorOf(HUD_SHEET["rarity-4"]),
  5: colorOf(HUD_SHEET["rarity-5"]),
};

const ASPECT_TINTS: UiLook["aspect"] = {
  1: colorOf(ASPECT_HEX[1]),
  2: colorOf(ASPECT_HEX[2]),
  3: colorOf(ASPECT_HEX[3]),
  4: colorOf(ASPECT_HEX[4]),
};

const CAPS_SPACING = 0.08;
const DISPLAY_SPACING = 0.02;
const PLATE_SPACING = 0.03;
const PLATE_LINE = 1.22;

type Letters = Record<"label" | "value", UiTextStyle>;

export const titled = (style: UiTextStyle): UiTextStyle => ({
  ...style,
  family: TITLE_FACE,
  weight: APP_TYPE.game.weight,
});

export const onBigButton = (style: UiTextStyle): UiTextStyle => ({ ...titled(style), family: BIG_BUTTON_FACE });

export const FINGER_PRESS = 44;
export const LEAST_TITLE = 14;
const NEAR = { size: 27, line: 32 } as const;
const FAR = { size: 17, line: 21 } as const;
const LEAST = { size: LEAST_TITLE, line: 18 } as const;
const LARGE = { size: 20, line: 24 } as const;
const TILE_LETTERS = 12;

type DisplayRole = "caps" | "tile" | "place" | "placeNear" | "placeFar" | "placeLeast" | "strongLarge";

export const displayRolesOf = ({ label, value }: Letters): Pick<UiLook["type"], DisplayRole> => {
  const place = (size: Pick<UiTextStyle, "size" | "line">): UiTextStyle => ({
    ...titled(value),
    ...size,
    spacing: size.size * DISPLAY_SPACING,
  });
  return {
    caps: { ...label, spacing: label.size * CAPS_SPACING },
    tile: { ...label, size: Math.min(label.size, TILE_LETTERS) },
    place: place({ size: value.size, line: value.line }),
    placeNear: place(NEAR),
    placeFar: place(FAR),
    placeLeast: place(LEAST),
    strongLarge: { ...value, ...LARGE },
  };
};

const pixels = (value: string): number => parseFloat(value);

const styleOf = ({ size, line, weight, face }: (typeof APP_TYPE)[keyof typeof APP_TYPE]): UiTextStyle => ({
  family: FONTS[face],
  size: pixels(size),
  line: pixels(line),
  weight,
});

const letters = {
  display: titled(styleOf(APP_TYPE.display)),
  figure: styleOf(APP_TYPE.figure),
  title: titled(styleOf(APP_TYPE.title)),
  value: { ...styleOf(APP_TYPE.strong), size: 22, line: 26 },
  heading: titled(styleOf(APP_TYPE.heading)),
  body: styleOf(APP_TYPE.body),
  strong: styleOf(APP_TYPE.strong),
  control: { ...styleOf(APP_TYPE.control), family: FONTS.body, weight: APP_TYPE.strong.weight },
  label: styleOf(APP_TYPE.label),
  labelLight: { ...styleOf(APP_TYPE.label), weight: LIGHT },
  labelStrong: { ...styleOf(APP_TYPE.label), weight: APP_TYPE.strong.weight },
  badge: { ...styleOf(APP_TYPE.label), weight: APP_TYPE.strong.weight },
};
const type: UiLook["type"] = { ...letters, ...displayRolesOf(letters) };

const onPlate = (size: number): UiTextStyle => ({
  ...type.strong,
  size,
  line: Math.round(size * PLATE_LINE),
  spacing: size * PLATE_SPACING,
});

export const PLATE_LETTERS = {
  phone: { name: onPlate(15), line: onPlate(12), state: onPlate(13) },
  desktop: { name: onPlate(17), line: onPlate(13), state: onPlate(15) },
} as const satisfies Record<"phone" | "desktop", Record<"name" | "line" | "state", UiTextStyle>>;

const WINDOW_TITLE = { phone: 20, computer: 24, phoneTo: 400 } as const;

const TITLE_LINE = 1.25;

const windowTitle = (width: number): UiTextStyle => {
  const size = width > WINDOW_TITLE.phoneTo ? WINDOW_TITLE.computer : WINDOW_TITLE.phone;
  return { ...letters.title, size, line: Math.round(size * TITLE_LINE) };
};

const tonesOf = ({ tone }: UiSkin) =>
  ({
    ink: colorOf(tone.ink),
    muted: colorOf(tone.muted),
    dark: colorOf(tone.dark),
    gold: colorOf(tone.gold),
    bright: colorOf(tone.gold),
    accent: colorOf(tone.accent),
    good: colorOf(tone.good),
    bad: colorOf(tone.bad),
    warn: colorOf(tone.warn),
    line: withAlpha(colorOf(tone.line), 0.6),
    lineStrong: colorOf(tone.line),
    divider: colorOf(tone.divider),
    ground: colorOf(tone.ground),
    surface: colorOf(tone.surface),
    raised: colorOf(tone.raised),
    well: colorOf(tone.well),
  }) satisfies UiLook["tone"];

const filled = ([top, foot]: readonly string[]) => [colorOf(top!), colorOf(foot!)] as const;

type Framed = Pick<UiLook, "frame">;

export const underTitle = (
  { frame }: Framed,
  surface: "card" | "sheet",
  [top, right, bottom, left]: UiInsets,
): UiInsets => {
  const [, ...clear] = insideFrame(frame[surface], [top, right, bottom, left]);
  return [top, ...clear];
};

const overRule = ({ frame }: Framed, [top, right, bottom, left]: UiInsets): UiInsets => {
  const [head, across, , back] = insideFrame(frame.card, [top, right, bottom, left]);
  return [head, across, bottom, back];
};

export const withPaneLetters = (look: Pick<UiLook, "type" | "mode">) => ({
  head:
    look.mode !== null
      ? { ...look.type.heading, size: 12, line: 22, spacing: 0.96 }
      : { ...look.type.heading, size: 16, line: 28, spacing: 0.5 },
  title: { ...look.type.strong, size: 15, line: 18 },
  detail: { ...look.type.label, size: 13, line: 16 },
});

const UNDRAWN = { radius: FACE_RADIUS };

const { glass, hairline } = design.court;
const pane = {
  fill: colorOf(glass.top, glass.topAlpha),
  fillTo: colorOf(glass.foot, glass.footAlpha),
  border: colorOf(hairline.color, hairline.alpha),
  borderWidth: 1,
};
const glassFace = {
  rest: pane,
  hover: pane,
  off: pane,
  chosen: { rendered: tileOf({ face: "silk" }, "chosen") },
};

const skinLookOf = () => {
  const skin = UI_SKIN;
  const faces = KIT_FACES;
  const tone = tonesOf(skin);
  const { bar, count, title, shade } = skin;
  return {
    ...faces,
    surface: {
      ...faces.surface,
      pane: {
        ...glassFace,
        hover: { ...pane, border: tone.gold },
        chosen: { rendered: tileOf({ face: "metal" }, "chosen") },
      },
    },
    skin,
    tone,
    bare: {
      rest: UNDRAWN,
      hover: { ...UNDRAWN, fill: withAlpha(tone.accent, 0.1) },
      chosen: faces.surface.tab.chosen,
      off: UNDRAWN,
    },
    focus: colorOf(skin.focus),
    count: {
      fill: colorOf(count.fill[0]!),
      fillTo: colorOf(count.fill[1]!),
      rim: colorOf(count.rim),
      ink: colorOf(count.ink),
    },
    title: {
      gold: { ink: colorOf(title.gold.ink), edge: colorOf(title.gold.edge) },
      lilac: { ink: colorOf(title.lilac.ink), edge: colorOf(title.lilac.edge) },
    },
    shade: { top: colorOf(shade.top), foot: colorOf(shade.foot) },
    bar: {
      track: colorOf(bar.track),
      edge: colorOf(bar.edge),
      ringTrack: colorOf(bar.ringTrack),
      fill: {
        good: filled(bar.fill.good),
        gold: filled(bar.fill.gold),
        bad: filled(bar.fill.bad),
        warn: filled(bar.fill.warn),
      },
    },
  } satisfies Partial<UiLook>;
};

const SKIN_LOOK = skinLookOf();

export const lookOf = <Mode extends HudMode | null, Type extends UiLook["type"]>(
  mode: Mode,
  phone: boolean,
  type: Type,
): UiLook & { mode: Mode; type: Type } => {
  const match = mode !== null;
  const sheet = match ? HUD_SHEET : APP_SHEET;
  const body: UiInsets = match ? [8, 12, 12, 12] : [10, 14, 14, 14];
  const { surface, frame, ends } = SKIN_LOOK;
  const titleSize = phone ? 18 : 21;
  return {
    ...SKIN_LOOK,
    mode,
    phone,
    type,
    surface: match ? { ...surface, sheet: glassFace } : surface,
    frame: match ? { ...frame, pane: 0, sheet: 0 } : frame,
    ends: match ? { ...ends, pane: 0, sheet: 0 } : ends,
    windowTitle: match
      ? () => ({ ...type.heading, size: titleSize, line: 26, spacing: titleSize * DISPLAY_SPACING })
      : windowTitle,
    rarity: RARITY_TINTS,
    aspect: ASPECT_TINTS,
    radius: {
      chip: pixels(sheet["radius-chip"]),
      control: pixels(sheet["radius-control"]),
      panel: pixels(sheet["radius-panel"]),
    },
    control: pixels(phone ? HUD_PHONE.control : sheet.control),
    chip: match ? { height: 22, sidePad: 7, iconSize: 16, gap: 3 } : { height: 28, sidePad: 10, iconSize: 18, gap: 6 },
    panel: {
      iconSize: match ? 18 : 26,
      titlePad: overRule(SKIN_LOOK, match ? [8, 12, 6, 12] : [10, 14, 8, 14]),
      bodyPad: underTitle(SKIN_LOOK, "card", body),
    },
    window: { bodyPad: underTitle(SKIN_LOOK, "sheet", body) },
    field: match ? { type: type.strong, iconSize: 16, pad: 8 } : { type: type.body, iconSize: 20, pad: 16 },
    notice: phone
      ? { type: type.labelLight, iconSize: 16, gap: 6, pad: [6, 10, 6, 10] }
      : match
        ? { type: type.body, iconSize: 20, gap: 8, pad: [8, 12, 8, 12] }
        : { type: type.body, iconSize: 22, gap: 16, pad: [12, 16, 12, 16] },
    button: {
      iconSize: match ? 20 : 22,
      type: {
        primary: type.control,
        crossing: type.control,
        send: type.control,
        secondary: type.control,
        quiet: match ? type.strong : type.control,
        bare: match ? type.strong : type.labelStrong,
        danger: match ? type.strong : type.control,
      },
    },
  };
};
export const APP_LOOK: UiLook = lookOf(null, false, type);
