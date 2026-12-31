import design from "../constants/kit/look.json";
import { tileOf } from "./ui-tile";
import { FONTS, HUD_PHONE, HUD_SHEET, HUD_TYPE, type HudMode } from "@/tokens";

import {
  ASPECT_TINTS,
  displayRolesOf,
  LIGHT,
  RARITY_TINTS,
  overRule,
  SKIN_LOOK,
  type UiLook,
  underTitle,
} from "./ui-look";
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

const SKIN_TONES = SKIN_LOOK.tone;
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
  bane: colorOf(HUD_SHEET.bane),
  poison: colorOf(HUD_SHEET.poison),
  cue: withAlpha(SKIN_TONES.accent, 0.6),
} satisfies Record<string, UiColor>;

export interface HudLook extends UiLook {
  mode: HudMode;
  phone: boolean;
  type: ReturnType<typeof typeOf>;
  tone: typeof tone;
}

const { glass, hairline } = design.court;
const pane = {
  fill: colorOf(glass.top, glass.topAlpha),
  fillTo: colorOf(glass.foot, glass.footAlpha),
  border: colorOf(hairline.color, hairline.alpha),
  borderWidth: 1,
};
const glassFace = { rest: pane, hover: pane, off: pane, chosen: { rendered: tileOf({ face: "silk" }, "chosen") } };
const buildHudLook = (mode: HudMode, phone: boolean, leastLetter: number): HudLook => {
  const type = typeOf(phone, leastLetter);
  return {
    ...SKIN_LOOK,
    mode,
    phone,
    type,
    surface: {
      ...SKIN_LOOK.surface,
      pane: { ...glassFace, chosen: { rendered: tileOf({ face: "metal" }, "chosen") } },
      sheet: glassFace,
    },
    frame: { ...SKIN_LOOK.frame, pane: 0, sheet: 0 },
    ends: { ...SKIN_LOOK.ends, pane: 0, sheet: 0 },
    windowTitle: () => spaced({ ...type.heading, size: phone ? 18 : 21, line: 26 }, TITLE_SPACING),
    tone,
    rarity: RARITY_TINTS,
    aspect: ASPECT_TINTS,
    radius: {
      chip: pixels(HUD_SHEET["radius-chip"]),
      control: pixels(HUD_SHEET["radius-control"]),
      panel: pixels(HUD_SHEET["radius-panel"]),
    },
    control: pixels(phone ? HUD_PHONE.control : HUD_SHEET.control),
    chip: { height: 22, sidePad: 7, iconSize: 16, gap: 3 },
    panel: {
      iconSize: 18,
      titlePad: overRule(SKIN_LOOK, [8, 12, 6, 12]),
      bodyPad: underTitle(SKIN_LOOK, "card", [8, 12, 12, 12]),
    },
    window: { bodyPad: underTitle(SKIN_LOOK, "sheet", [8, 12, 12, 12]) },
    field: { type: type.strong, iconSize: 16, pad: 8 },
    notice: phone
      ? { type: type.labelLight, iconSize: 16, gap: 6, pad: [6, 10, 6, 10] }
      : { type: type.body, iconSize: 20, gap: 8, pad: [8, 12, 8, 12] },
    button: {
      iconSize: 20,
      type: {
        primary: type.control,
        crossing: type.control,
        send: type.control,
        secondary: type.control,
        quiet: type.strong,
        bare: type.strong,
        danger: type.strong,
      },
    },
  };
};

const looks = new Map<string, HudLook>();

export const hudLook = (mode: HudMode, phone: boolean, leastLetter = 0): HudLook => {
  const key = `${mode}|${phone}|${leastLetter}`;
  const known = looks.get(key);
  if (known) return known;
  const look = buildHudLook(mode, phone, leastLetter);
  looks.set(key, look);
  return look;
};
