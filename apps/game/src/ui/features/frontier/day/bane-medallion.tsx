import { HudMedallion } from "@/ui/design-system/kit/hud-elements";
import type { NativeRows } from "@bibliothecadao/eternum/game-client";

import { useBaneToday } from "./bane-face";
import { toggleQuestDock, useQuestDockOpen } from "./quest-dock";

export const BaneMedallion = ({ realm, size }: { realm: NativeRows["Structure"]; size: "lg" | "sm" }) => {
  const bane = useBaneToday(realm);
  const open = useQuestDockOpen();
  if (!bane) return null;
  return (
    <HudMedallion
      icon={bane.icon}
      label={bane.title}
      tip={bane.line}
      share={bane.shareBroken}
      tone="bane"
      badge={bane.breakers}
      size={size}
      expanded={open}
      onClick={toggleQuestDock}
    />
  );
};
