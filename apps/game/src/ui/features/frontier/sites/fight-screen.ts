import { compactMarkUrl } from "../frame/silhouettes";
import type { HudLook } from "@/three/ui/hud-look";
import type { TroopSide } from "@/three/ui/parts/map-label";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox, type UiChildren, type UiNode } from "@/three/ui/ui-node";
import { aspectMeaning, golemPortraitUrl, type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { type AspectId, aspectName, formatCharge, type TroopType } from "@bibliothecadao/types";

import { type BaneCut, cutFigure } from "../frame/bane-cut";
import type { UnitDetailsSubject } from "../troops/unit-details";
import { unitDetailsTip } from "../troops/unit-details-screen";
import { beastMarkOf, combatMarkOf } from "./combat-mark";
import { fightFigures, spokenFightSide } from "./fight-figures";

interface FighterPortrait {
  art: IconMeaning;
  category?: TroopType;
  beast?: boolean;
  aspect?: AspectId;
  details?: UnitDetailsSubject;
}

type FightSideView = {
  label: string;
  before: number | undefined;
  kept: number | undefined;
  bane?: BaneCut;
} & (FighterPortrait | { name: string });

export const fightPortrait = (
  { art, category, beast, aspect, details }: FighterPortrait,
  size: number,
  look: HudLook,
  side: TroopSide = "none",
): UiNode => {
  const mark = category && (beast ? beastMarkOf(category) : combatMarkOf(category));
  const face = {
    side,
    marks: {
      topLeft: aspect && { iconUrl: iconUrl(aspectMeaning(aspect)), label: aspectName(aspect), size: 20 as const },
      bottomRight: mark && { iconUrl: compactMarkUrl(mark.icon), label: mark.label, tip: mark.tip, size: 20 as const },
    },
  };
  return kitOf(look).portrait(
    art === "beast-golem" ? golemPortraitUrl : iconUrl(art, 128),
    false,
    size,
    details ? { ...face, ...unitDetailsTip(details, look) } : face,
  );
};

export const fightArena = (ours: FightSideView | undefined, theirs: FightSideView | undefined, look: HudLook): UiBox =>
  row(
    [
      ours && fightSide("ours", ours, look),
      ours && theirs && image(compactMarkUrl("attack"), 22),
      theirs && fightSide("theirs", theirs, look),
    ],
    { gap: 8, align: "center" },
  );

const fightSide = (side: "ours" | "theirs", view: FightSideView, look: HudLook): UiBox => {
  const { type, tone } = look;
  const { label, before, kept, bane } = view;
  const figures = fightFigures(before, kept);
  const own = side === "ours";
  const spoken = spokenFightSide(label, before, kept);
  const letters = look.phone ? type.strong : type.title;
  const beside = look.phone && !("name" in view);
  const loss =
    figures.taken !== undefined &&
    text(kept === 0 ? words.fight.defeated : figures.taken, type.labelStrong, own ? tone.bad : tone.good, {
      align: "center",
    });
  const heading =
    "name" in view
      ? text(view.name, type.labelStrong, own ? tone.own : tone.enemy, { align: "center", lines: 1, shrink: true })
      : row([fightPortrait(view, look.phone ? 40 : 56, look, own ? "own" : "foe")], { justify: "center" });
  return column(
    [
      beside ? row([heading, loss], { gap: 6, align: "center", justify: "center", wrap: true }) : heading,
      row(
        [
          bane
            ? cutFigure(look, figures.before, letters, bane)
            : text(figures.before, letters, tone.muted, { shrink: true, lines: 1 }),
          text("→", type.body, tone.gold),
          text(figures.kept, letters, tone.ink, { shrink: true, lines: 1 }),
        ],
        { gap: 4, justify: "center", align: "center" },
      ),
      before !== undefined &&
        kept !== undefined &&
        kitOf(look).bar({
          label: "name" in view ? view.name : label,
          value: kept,
          max: before,
          tint: own ? tone.own : tone.enemy,
        }),
      !beside && loss,
    ],
    {
      grow: 1,
      gap: 4,
      element: { tag: "div", label: spoken, tip: spoken, attributes: { role: "group", "data-fight-side": side } },
    },
  );
};

export const attackStamina = (stamina: number, look: HudLook): UiBox =>
  row([image(compactMarkUrl("stamina"), 16), text(formatCharge(stamina), look.type.strong, look.tone.ink)], {
    gap: 2,
    align: "center",
    element: { tag: "span", attributes: { "data-attack-stamina": String(stamina) } },
  });

export const spoilsRow = (children: UiChildren): UiBox => row(children, { gap: 8, align: "center", wrap: true });
