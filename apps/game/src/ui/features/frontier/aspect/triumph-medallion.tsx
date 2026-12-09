import { useNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { HudMedallion } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
import type { ExpeditionRules } from "@bibliothecadao/eternum";
import { TRIUMPH_MODELS, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { useCallback } from "react";

import { dayClock } from "../hud/day-clock";
import { TRIUMPH_ICONS } from "./aspect-status-model";
import { readTriumphLiveState } from "./triumph-state";

export const TriumphMedallion = ({
  realm,
  rules,
  size,
}: {
  realm: NativeRows["Structure"] | null;
  rules: ExpeditionRules;
  size: "lg" | "sm";
}) => {
  const now = useNowSeconds();
  const select = useCallback(
    (store: NativeFactStore) =>
      realm ? (readTriumphLiveState(store, realm.game_id, realm, rules, now).activeOwn[0] ?? null) : null,
    [realm, rules, now],
  );
  const current = useNativeSelection(TRIUMPH_MODELS, select);
  if (!current) return null;
  const timing = current.timeLeft ? words.triumph.activeLeft(current.timeLeft) : words.triumph.activeToday;
  return (
    <HudMedallion
      icon={TRIUMPH_ICONS[current.stage]}
      label={words.triumph.hudPillLabel(current.name, current.rule, timing)}
      share={dayClock(rules, now).shareLeft}
      tone="good"
      badge={current.timeLeft}
      size={size}
    />
  );
};
