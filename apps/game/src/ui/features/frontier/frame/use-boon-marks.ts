import { useNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import type { HudLook } from "@/three/ui/hud-look";
import type { MarkOptions } from "@/three/ui/parts/mark";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import type { ExpeditionRules } from "@bibliothecadao/eternum";

import type { BoonToday } from "../day/boon-face";
import { dayClock } from "../hud/day-clock";

export const useBoonMarks = (
  boons: readonly BoonToday[],
  rules: ExpeditionRules,
  look: HudLook,
  size: MarkOptions["size"],
): MarkOptions[] => {
  const share = dayClock(rules, useNowSeconds()).shareLeft ?? 0;
  return boons.map(({ effect, icon, line }) => {
    const tint = effect === "boon" ? look.tone.good : look.tone.bane;
    return { iconUrl: iconUrl(icon), label: line, tint, ring: { share, tint }, size };
  });
};
