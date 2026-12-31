import design from "../constants/kit/look.json";
import { FONTS, HUD_PHONE, HUD_SHEET, HUD_TYPE, type HudMode } from "@/tokens";

import { APP_LOOK, displayRolesOf, LIGHT, lookOf, type UiLook } from "./ui-look";
import { blend, colorOf, type UiColor, type UiTextStyle, withAlpha } from "./ui-node";

type HudRole = keyof typeof HUD_TYPE;

const TITLE_SPACING = 0.02;

const pixels = (value: string): number => parseFloat(value);

const phoneSizeOf = (role: HudRole): string | undefined => {
  const sizes: Readonly<Record<string, string>> = HUD_PHONE;
  return sizes[`text-${role}`];
};

const spaced = (style: UiTextStyle, share: number): UiTextStyle => ({ ...style, spacing: style.size * share });

const typeOf = (phone: boolean, leastLetter: number) => {
  const style = (role: HudRole): UiTextStyle => {
    const { size, line, weight } = HUD_TYPE[role];
    const drawn = pixels((phone && phoneSizeOf(role)) || size);
    const raised = Math.max(0, leastLetter - drawn);
    return { family: FONTS.body, size: drawn + raised, line: pixels(line) + raised, weight, leastLetter };
  };
  const letters = {
    task: { ...style("strong"), size: phone ? 16 : 17, line: 21 },
    objective: { ...style("body"), size: phone ? 13 : 14, line: 17 },
    hero: style("hero"),
    display: style("display"),
    figure: style("hero"),
    title: style("title"),
    value: style("display"),
    heading: spaced({ ...style("title"), family: FONTS.display }, TITLE_SPACING),
    day: spaced(
      { ...style("title"), family: FONTS.display, size: phone ? 18 : 23, line: phone ? 24 : 30 },
      TITLE_SPACING,
    ),
    body: style("body"),
    strong: style("strong"),
    compactPennant: { ...style("strong"), size: 12, spacing: -1 },
    pennant: { ...style("strong"), spacing: -0.5 },
    control: { ...style("title"), weight: HUD_TYPE.strong.weight },
    label: style("label"),
    labelLight: { ...style("label"), weight: LIGHT },
    labelStrong: { ...style("label"), weight: HUD_TYPE.strong.weight },
    badge: style("badge"),
  } satisfies Record<string, UiTextStyle>;
  return { ...letters, ...displayRolesOf(letters) };
};

const SKIN_TONES = APP_LOOK.tone;
const lightLoss = colorOf(HUD_SHEET.lightLoss);
const lethalLoss = colorOf(HUD_SHEET.lethalLoss);

export const lossTint = (share: number): UiColor => blend(lightLoss, lethalLoss, Math.min(1, share));

const tone = {
  ...SKIN_TONES,
  rim: SKIN_TONES.lineStrong,
  own: colorOf(HUD_SHEET.own),
  ally: colorOf(HUD_SHEET.ally),
  enemy: colorOf(HUD_SHEET.enemy),
  neutral: colorOf(HUD_SHEET.neutral),
  selected: colorOf(HUD_SHEET.selected),
  bane: colorOf(design.day.bane),
  poison: colorOf(HUD_SHEET.poison),
  cue: withAlpha(SKIN_TONES.accent, 0.6),
} satisfies Record<string, UiColor>;

export interface HudLook extends UiLook {
  mode: HudMode;
  type: ReturnType<typeof typeOf>;
  tone: typeof tone;
}

const looks = new Map<string, HudLook>();

export const hudLook = (mode: HudMode, phone: boolean, leastLetter = 0): HudLook => {
  const key = `${mode}|${phone}|${leastLetter}`;
  const known = looks.get(key);
  if (known) return known;
  const look: HudLook = { ...lookOf(mode, phone, typeOf(phone, leastLetter)), tone };
  looks.set(key, look);
  return look;
};
