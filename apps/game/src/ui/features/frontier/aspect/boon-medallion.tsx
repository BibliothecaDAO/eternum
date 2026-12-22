import { useNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import { HudMedallion } from "@/ui/design-system/kit/hud-elements";
import type { ExpeditionRules } from "@bibliothecadao/eternum";
import type { NativeRows } from "@bibliothecadao/eternum/game-client";

import { useBoonsToday } from "../day/boon-face";
import { dayClock } from "../hud/day-clock";

export const BoonMedallions = ({
  realm,
  rules,
  size,
}: {
  realm: NativeRows["Structure"] | null;
  rules: ExpeditionRules;
  size: "lg" | "sm";
}) => {
  const now = useNowSeconds();
  const share = dayClock(rules, now).shareLeft;
  return useBoonsToday(realm).map(({ kind, effect, icon, line }) => (
    <HudMedallion
      key={kind}
      icon={icon}
      label={line}
      share={share}
      tone={effect === "boon" ? "good" : "ember"}
      size={size}
    />
  ));
};
