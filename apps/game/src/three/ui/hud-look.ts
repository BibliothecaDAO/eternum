import { FONTS, HUD_PHONE, HUD_SHEET, HUD_TYPE, type HudMode } from "@/tokens";

import { ASPECT_TINTS, displayRolesOf, LIGHT, RARITY_TINTS, SKIN_LOOK, SKIN_TONES, type UiLook } from "./ui-look";
import { colorOf, type UiColor, type UiInsets, type UiTextStyle, withAlpha } from "./ui-node";

type HudRole = keyof typeof HUD_TYPE;

const TITLE_SPACING = 0.02;
const HEAD_PAD: UiInsets = [18, 22, 10, 22];
const BODY_PAD: UiInsets = [10, 20, 26, 20];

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
    control: { ...style("title"), weight: HUD_TYPE.strong.weight },
    label: style("label"),
    labelLight: { ...style("label"), weight: LIGHT },
    labelStrong: { ...style("label"), weight: HUD_TYPE.strong.weight },
    badge: style("badge"),
  } satisfies Record<string, UiTextStyle>;
  return { ...letters, ...displayRolesOf(letters) };
};

const tone = {
  ...SKIN_TONES,
  rim: SKIN_TONES.lineStrong,
  own: colorOf(HUD_SHEET.own),
  ally: colorOf(HUD_SHEET.ally),
  enemy: colorOf(HUD_SHEET.enemy),
  neutral: colorOf(HUD_SHEET.neutral),
  selected: colorOf(HUD_SHEET.selected),
  bane: colorOf(HUD_SHEET.bane),
  baneHeld: colorOf(HUD_SHEET["standing-bane-held"]),
  poison: colorOf(HUD_SHEET.poison),
  cue: withAlpha(SKIN_TONES.accent, 0.6),
} satisfies Record<string, UiColor>;

export interface HudLook extends UiLook {
  mode: HudMode;
  phone: boolean;
  type: ReturnType<typeof typeOf>;
  tone: typeof tone;
  tiers: readonly UiColor[];
}

const buildHudLook = (mode: HudMode, phone: boolean): HudLook => {
  const type = typeOf(phone);
  return {
    ...SKIN_LOOK,
    mode,
    phone,
    type,
    tone,
    rarity: RARITY_TINTS,
    aspect: ASPECT_TINTS,
    radius: {
      chip: pixels(HUD_SHEET["radius-chip"]),
      control: pixels(HUD_SHEET["radius-control"]),
      panel: pixels(HUD_SHEET["radius-panel"]),
    },
    tiers: [HUD_SHEET.t1, HUD_SHEET.t2, HUD_SHEET.t3].map((tier) => colorOf(tier)),
    control: pixels(phone ? HUD_PHONE.control : HUD_SHEET.control),
    chip: { height: 22, sidePad: 7, iconSize: 16, gap: 3 },
    panel: { iconSize: 18, titlePad: HEAD_PAD, bodyPad: BODY_PAD },
    field: { type: type.strong, iconSize: 16, pad: 8 },
    notice: phone
      ? { type: type.labelLight, iconSize: 16, gap: 6, pad: [6, 10, 6, 10] }
      : { type: type.body, iconSize: 20, gap: 8, pad: [8, 12, 8, 12] },
    switch: { width: 40, height: 24, thumb: 18 },
    button: {
      iconSize: 20,
      type: { primary: type.control, secondary: type.control, quiet: type.strong, danger: type.strong },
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
