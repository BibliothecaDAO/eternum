import { FONTS, HUD_MODES, HUD_PHONE, HUD_SHEET, HUD_TYPE, type HudMode, PRIMARY_FACE, PRIMARY_RIM } from "@/tokens";

import { ASPECT_TINTS, displayRolesOf, LIGHT, RARITY_TINTS, type UiLook } from "./ui-look";
import { blend, colorOf, type UiColor, type UiInsets, type UiPaint, type UiTextStyle, withAlpha } from "./ui-node";

type HudRole = keyof typeof HUD_TYPE;

const TITLE_SPACING = 0.02;
const CONTROL_SPACING = 0.04;
const WHITE: UiColor = [1, 1, 1, 1];
const HEAD_PAD: UiInsets = [8, 12, 8, 12];
const BODY_PAD: UiInsets = [6, 12, 12, 12];

const pixels = (value: string): number => parseFloat(value);

const phoneSizeOf = (role: HudRole): string | undefined => {
  const sizes: Readonly<Record<string, string>> = HUD_PHONE;
  return sizes[`text-${role}`];
};

const spaced = (style: UiTextStyle, share: number): UiTextStyle => ({ ...style, spacing: style.size * share });

const typeOf = (phone: boolean) => {
  const style = (role: HudRole, family: string = FONTS.body): UiTextStyle => {
    const { size, line, weight } = HUD_TYPE[role];
    return { family, size: pixels((phone && phoneSizeOf(role)) || size), line: pixels(line), weight };
  };
  const letters = {
    hero: style("hero"),
    display: style("display"),
    figure: style("hero"),
    title: style("title"),
    value: style("display"),
    heading: spaced(style("title", FONTS.display), TITLE_SPACING),
    body: style("body"),
    strong: style("strong"),
    control: spaced({ ...style("title", FONTS.display), weight: HUD_TYPE.strong.weight }, CONTROL_SPACING),
    label: style("label"),
    labelLight: { ...style("label"), weight: LIGHT },
    labelStrong: { ...style("label"), weight: HUD_TYPE.strong.weight },
    badge: style("badge"),
  } satisfies Record<string, UiTextStyle>;
  return { ...letters, ...displayRolesOf(letters) };
};

const toneOf = (mode: HudMode) => {
  const age = HUD_MODES[mode];
  const accent = colorOf(age.accent);
  return {
    accent,
    rim: colorOf(age.rim),
    ink: colorOf(HUD_SHEET.ink),
    dark: colorOf(HUD_SHEET.dark),
    gold: colorOf(HUD_SHEET.gold),
    bright: colorOf(HUD_SHEET.selected),
    well: colorOf(HUD_SHEET.well),
    own: colorOf(HUD_SHEET.own),
    ally: colorOf(HUD_SHEET.ally),
    enemy: colorOf(HUD_SHEET.enemy),
    neutral: colorOf(HUD_SHEET.neutral),
    selected: colorOf(HUD_SHEET.selected),
    good: colorOf(HUD_SHEET.good),
    bad: colorOf(HUD_SHEET.bad),
    warn: colorOf(HUD_SHEET.warn),
    bane: colorOf(HUD_SHEET.bane),
    baneHeld: colorOf(HUD_SHEET["standing-bane-held"]),
    poison: colorOf(HUD_SHEET.poison),
    line: withAlpha(accent, 0.2),
    lineStrong: withAlpha(accent, 0.5),
    divider: withAlpha(accent, 0.14),
    muted: withAlpha(accent, 0.75),
    cue: withAlpha(accent, 0.6),
    ground: colorOf(age["surface-from"]),
    surface: colorOf(age["surface-from"]),
    raised: colorOf(age["surface-to"]),
  } satisfies Record<string, UiColor>;
};

export interface HudLook extends UiLook {
  mode: HudMode;
  phone: boolean;
  type: ReturnType<typeof typeOf>;
  tone: ReturnType<typeof toneOf>;
  tiers: readonly UiColor[];
  surface: UiPaint;
}

const goldFace = (lift: number): UiPaint => {
  const lifted = (color: string): UiColor => blend(colorOf(color), WHITE, lift);
  return {
    fill: lifted(PRIMARY_FACE.from),
    fillVia: { color: lifted(PRIMARY_FACE.middle), at: PRIMARY_FACE.at },
    fillTo: lifted(PRIMARY_FACE.to),
  };
};

const buildHudLook = (mode: HudMode, phone: boolean): HudLook => {
  const type = typeOf(phone);
  const tone = toneOf(mode);
  const radius = {
    chip: pixels(HUD_SHEET["radius-chip"]),
    control: pixels(HUD_SHEET["radius-control"]),
    panel: pixels(HUD_SHEET["radius-panel"]),
  };
  const hover = withAlpha(tone.rim, 0.1);
  const chosen = withAlpha(colorOf(HUD_MODES[mode]["accent-deep"]), 0.55);
  const surface: UiPaint = { fill: tone.surface, fillTo: tone.raised };
  const plain: UiPaint = { fill: withAlpha(hover, 0), radius: radius.control };
  return {
    mode,
    phone,
    type,
    tone,
    rarity: RARITY_TINTS,
    aspect: ASPECT_TINTS,
    radius,
    tiers: [HUD_SHEET.t1, HUD_SHEET.t2, HUD_SHEET.t3].map((tier) => colorOf(tier)),
    surface,
    control: pixels(phone ? HUD_PHONE.control : HUD_SHEET.control),
    hover,
    chosen,
    chip: { fill: hover, height: 20, sidePad: 6, iconSize: 16, gap: 2 },
    panel: {
      face: { ...surface, border: tone.line, borderWidth: 1, radius: radius.panel, shadow: 24 },
      iconSize: 14,
      titlePad: HEAD_PAD,
      bodyPad: BODY_PAD,
    },
    field: { type: type.strong, iconSize: 16, pad: 8 },
    notice: phone
      ? { type: type.labelLight, iconSize: 16, gap: 6, pad: [4, 8, 4, 8], fill: tone.well }
      : { type: type.body, iconSize: 20, gap: 8, pad: [8, 12, 8, 12], fill: tone.well },
    switch: {
      width: 40,
      height: 22,
      thumb: 16,
      on: { thumb: tone.dark, fill: tone.accent, border: tone.lineStrong },
      off: { thumb: withAlpha(tone.ink, 0.8), fill: tone.well, border: tone.lineStrong },
    },
    button: {
      iconSize: 20,
      faces: {
        primary: {
          type: type.control,
          ink: tone.dark,
          paint: { ...goldFace(0), border: colorOf(PRIMARY_RIM), borderWidth: 1, radius: radius.control },
          hover: goldFace(0.12),
        },
        secondary: {
          type: type.control,
          ink: tone.accent,
          paint: { ...plain, border: tone.lineStrong, borderWidth: 1 },
          hover: { fill: hover },
        },
        quiet: { type: type.strong, ink: tone.muted, paint: plain, hover: { fill: hover } },
        danger: {
          type: type.strong,
          ink: tone.ink,
          paint: {
            fill: blend(tone.raised, tone.bad, 0.22),
            border: withAlpha(tone.bad, 0.7),
            borderWidth: 1,
            radius: radius.control,
          },
          hover: { fill: blend(tone.raised, tone.bad, 0.36), border: tone.bad },
        },
      },
    },
  };
};

const looks = new Map<string, HudLook>();

export const hudLook = (mode: HudMode, phone: boolean): HudLook => {
  const key = `${mode}|${phone}`;
  const known = looks.get(key);
  if (known) return known;
  const look = buildHudLook(mode, phone);
  looks.set(key, look);
  return look;
};
