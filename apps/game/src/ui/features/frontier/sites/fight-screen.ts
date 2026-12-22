import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox, type UiChildren, type UiNode } from "@/three/ui/ui-node";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { formatCharge, formatExact, type TroopType } from "@bibliothecadao/types";

import { type BaneCut, cutFigure } from "../frame/bane-cut";
import type { UnitDetailsSubject } from "../troops/unit-details";
import { unitDetailsTrigger } from "../troops/unit-details-screen";
import { beastMarkOf, combatMarkOf } from "./combat-mark";
import { fightFigures } from "./fight-figures";

export interface FightSideView {
  label: string;
  art: IconMeaning;
  before: number | undefined;
  kept: number | undefined;
  bane?: BaneCut;
  category?: TroopType;
  beast?: boolean;
  details?: UnitDetailsSubject;
}

const PORTRAIT = 50;

export const fightPortrait = (
  { art, category, beast, details }: Pick<FightSideView, "art" | "category" | "beast" | "details">,
  size: number,
  look: HudLook,
  border?: "good" | "bad",
): UiNode => {
  const mark = category && (beast ? beastMarkOf(category) : combatMarkOf(category));
  const portrait = kitOf(look).portrait(iconUrl(art, 128), false, size, {
    border,
    marks: mark && { bottomRight: { iconUrl: iconUrl(mark.icon), label: mark.label, tip: mark.tip, size: 20 } },
  });
  return details ? unitDetailsTrigger(details, portrait, look) : portrait;
};

export const fightArena = (ours: FightSideView | undefined, theirs: FightSideView | undefined, look: HudLook): UiBox =>
  row(
    [
      ours && fightSide("ours", ours, look),
      text(words.versus, look.type.value, look.tone.gold),
      theirs && fightSide("theirs", theirs, look),
    ],
    { gap: 8, align: "center" },
  );

const fightSide = (side: "ours" | "theirs", view: FightSideView, look: HudLook): UiBox => {
  const { type, tone } = look;
  const { label, before, kept, bane } = view;
  const figures = fightFigures(before, kept);
  const spoken = [`${label} ${formatExact(before)} → ${formatExact(kept)}`, figures.lost].filter(Boolean).join(", ");
  const defeated = kept === 0;
  const edge = side === "ours" ? "good" : "bad";
  return kitOf(look).plate(
    column(
      [
        fightPortrait(view, PORTRAIT, look, edge),
        row(
          [
            bane ? cutFigure(look, figures.before, type.title, bane) : text(figures.before, type.title, tone.ink),
            text("→", type.title, tone.muted),
            text(figures.kept, type.title, tone.ink),
          ],
          { gap: 4, justify: "center", wrap: true },
        ),
        figures.taken !== undefined &&
          text(
            defeated ? words.fight.defeated : figures.taken,
            type.label,
            !defeated && side === "theirs" ? tone.good : tone.bad,
          ),
      ],
      {
        grow: 1,
        gap: 4,
        align: "center",
        pad: [10, 4, 8, 4],
        element: {
          tag: "div",
          label: spoken,
          tip: spoken,
          attributes: { role: "group", "data-fight-side": side },
        },
      },
    ),
    { face: "well", edge },
  );
};

export const attackStamina = (stamina: number, look: HudLook): UiBox =>
  row([image(iconUrl("stamina"), 16), text(formatCharge(stamina), look.type.strong, look.tone.ink)], {
    gap: 2,
    align: "center",
    element: { tag: "span", attributes: { "data-attack-stamina": String(stamina) } },
  });

export const spoilsRow = (children: UiChildren): UiBox => row(children, { gap: 8, align: "center", wrap: true });
