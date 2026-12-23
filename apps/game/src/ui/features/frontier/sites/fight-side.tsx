import "./fight-side.css";

import { formatExact, TroopTier, TroopType } from "@bibliothecadao/types";
import { cn } from "@/ui/design-system/atoms/lib/utils";
import { troopMeaning } from "@/ui/design-system/domain-icon-meaning";
import { iconPixelsForSize } from "@/ui/design-system/icon";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

export const FIGHT_PORTRAIT_SIZE = 50;
let troopPortraitsPreloaded = false;

export const preloadTroopPortraits = (): void => {
  if (troopPortraitsPreloaded || typeof Image === "undefined") return;
  troopPortraitsPreloaded = true;
  const pixels = iconPixelsForSize(FIGHT_PORTRAIT_SIZE);
  for (const category of Object.values(TroopType)) {
    for (const tier of Object.values(TroopTier)) {
      const image = new Image();
      image.decoding = "async";
      image.src = iconUrl(troopMeaning({ category, tier }), pixels);
    }
  }
};

import type { ReactNode } from "react";

import { fightFigures } from "./fight-figures";

export type Kept = number | undefined;

export const FightSide = ({
  label,
  mark,
  before,
  kept,
  bonus,
  side,
}: {
  label: string;
  mark: ReactNode;
  before: number | undefined;
  kept: Kept;
  bonus?: ReactNode;
  side: "ours" | "theirs";
}) => {
  const figures = fightFigures(before, kept);
  const spoken = [`${label} ${formatExact(before)} → ${formatExact(kept)}`, figures.lost].filter(Boolean).join(", ");
  const defeated = kept === 0;
  return (
    <span
      role="img"
      data-fight-side={side}
      aria-label={spoken}
      data-tip={spoken}
      className={cn("fight-side", `fight-side--${side}`, defeated && "fight-side--gone")}
    >
      <span className="fight-side__head">
        {mark && (
          <span className="fight-side__portrait">
            <span aria-hidden className="fight-side__portrait-frame">
              {mark}
            </span>
          </span>
        )}
        {bonus}
      </span>
      <b aria-hidden className="fight-side__nums">
        {figures.before} <span className="fight-side__arrow">→</span> {figures.kept}
      </b>
      {figures.taken && (
        <span aria-hidden className="fight-side__taken" data-tone={!defeated && side === "theirs" ? "good" : "bad"}>
          {defeated ? words.fight.defeated : figures.taken}
        </span>
      )}
    </span>
  );
};
