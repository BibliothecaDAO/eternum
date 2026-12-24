import type { HudLook } from "@/three/ui/hud-look";
import type { TroopSide } from "@/three/ui/parts/map-label";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox, type UiChildren, type UiNode } from "@/three/ui/ui-node";
import { textWidth } from "@/three/ui/ui-type";
import { aspectMeaning, type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { type AspectId, aspectName, formatCharge, formatExact, type TroopType } from "@bibliothecadao/types";

import { type BaneCut, cutFigure } from "../frame/bane-cut";
import type { UnitDetailsSubject } from "../troops/unit-details";
import { unitDetailsTip } from "../troops/unit-details-screen";
import { beastMarkOf, combatMarkOf } from "./combat-mark";
import { fightFigures } from "./fight-figures";

interface FightSideView {
  label: string;
  art: IconMeaning;
  before: number | undefined;
  kept: number | undefined;
  bane?: BaneCut;
  category?: TroopType;
  beast?: boolean;
  aspect?: AspectId;
  details?: UnitDetailsSubject;
}

const PORTRAIT = 62;
const PHONE_PORTRAIT = 40;
const COUNT_PLATE = {
  height: 28,
  phone: { pad: [0, 8, 0, 8], gap: 4 },
  desktop: { pad: [0, 14, 0, 14], gap: 4 },
} as const;
const PHONE_ROOM = 288;
const PHONE_GAP = 4;

export const fightPortrait = (
  { art, category, beast, aspect, details }: Pick<FightSideView, "art" | "category" | "beast" | "aspect" | "details">,
  size: number,
  look: HudLook,
  side: TroopSide = "none",
): UiNode => {
  const mark = category && (beast ? beastMarkOf(category) : combatMarkOf(category));
  const face = {
    side,
    marks: {
      topLeft: aspect && { iconUrl: iconUrl(aspectMeaning(aspect)), label: aspectName(aspect), size: 20 as const },
      bottomRight: mark && { iconUrl: iconUrl(mark.icon), label: mark.label, tip: mark.tip, size: 20 as const },
    },
  };
  return kitOf(look).portrait(
    iconUrl(art, 128),
    false,
    size,
    details ? { ...face, ...unitDetailsTip(details, look) } : face,
  );
};

export const fightArena = (ours: FightSideView | undefined, theirs: FightSideView | undefined, look: HudLook): UiBox =>
  row(
    [
      ours && fightSide("ours", ours, look, standsBeside(look, ours, theirs)),
      theirs && fightSide("theirs", theirs, look, standsBeside(look, ours, theirs)),
    ],
    { gap: 8, align: "center" },
  );

const standsBeside = ({ phone, type }: HudLook, ...sides: readonly (FightSideView | undefined)[]): boolean =>
  phone && sides.reduce((wide, side) => wide + (side ? widthBeside(side, type.labelStrong) : 0), 0) <= PHONE_ROOM;

const widthBeside = (side: FightSideView, letters: HudLook["type"]["labelStrong"]): number => {
  const { before, kept } = fightFigures(side.before, side.kept);
  const count = [before, "→", kept].reduce((wide, word) => wide + textWidth(word, letters), 0);
  return PHONE_PORTRAIT + PHONE_GAP + count + 2 * COUNT_PLATE.phone.gap + 2 * COUNT_PLATE.phone.pad[1];
};

const fightSide = (side: "ours" | "theirs", view: FightSideView, look: HudLook, beside: boolean): UiBox => {
  const { type, tone } = look;
  const { label, before, kept, bane } = view;
  const figures = fightFigures(before, kept);
  const spoken = [`${label} ${formatExact(before)} → ${formatExact(kept)}`, figures.lost].filter(Boolean).join(", ");
  const defeated = kept === 0;
  const colour = side === "ours" ? "own" : "foe";
  const letters = look.phone ? type.labelStrong : type.title;
  const portrait = fightPortrait(view, look.phone ? PHONE_PORTRAIT : PORTRAIT, look, colour);
  const { pad, gap } = COUNT_PLATE[look.phone ? "phone" : "desktop"];
  const count = kitOf(look).panel({
    face: colour,
    height: COUNT_PLATE.height,
    pad,
    align: "center",
    justify: "center",
    body: [
      row(
        [
          bane ? cutFigure(look, figures.before, letters, bane) : text(figures.before, letters, tone.ink),
          text("→", letters, tone.ink),
          text(figures.kept, letters, tone.ink),
        ],
        { gap, align: "center" },
      ),
    ],
  });
  const taken =
    figures.taken !== undefined &&
    text(defeated ? words.fight.defeated : figures.taken, type.label, side === "theirs" ? tone.good : tone.bad);
  const drawn = kitOf(look).panel({
    face: "bare",
    grow: 1,
    gap: 4,
    align: "center",
    pad: look.phone ? undefined : [0, 4, 0, 4],
    label: spoken,
    tip: spoken,
    attributes: { role: "group", "data-fight-side": side },
    body: beside
      ? [
          row([portrait, column([count, taken], { gap: 2, align: "center" })], {
            gap: PHONE_GAP,
            align: "center",
            justify: "center",
          }),
        ]
      : [portrait, count, taken],
  });
  return { ...drawn, growsFromItself: true };
};

export const attackStamina = (stamina: number, look: HudLook): UiBox =>
  row([image(iconUrl("stamina"), 16), text(formatCharge(stamina), look.type.strong, look.tone.ink)], {
    gap: 2,
    align: "center",
    element: { tag: "span", attributes: { "data-attack-stamina": String(stamina) } },
  });

export const spoilsRow = (children: UiChildren): UiBox => row(children, { gap: 8, align: "center", wrap: true });
