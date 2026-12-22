import { useNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import type { MarkOptions } from "@/three/ui/parts/mark";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import type { ExpeditionRules } from "@bibliothecadao/eternum";
import { TRIUMPH_MODELS, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { useCallback } from "react";

import { TRIUMPH_ICONS } from "../aspect/aspect-status-model";
import { readTriumphLiveState } from "../aspect/triumph-state";
import { dayClock } from "../hud/day-clock";

export const useTriumphView = (
  realm: NativeRows["Structure"] | null,
  rules: ExpeditionRules,
  size: MarkOptions["size"],
): MarkOptions | null => {
  const now = useNowSeconds();
  const select = useCallback(
    (store: NativeFactStore) =>
      realm ? (readTriumphLiveState(store, realm.game_id, realm, rules, now).activeOwn[0] ?? null) : null,
    [realm, rules, now],
  );
  const current = useNativeSelection(TRIUMPH_MODELS, select);
  if (!current) return null;
  const timing = current.timeLeft ? words.triumph.activeLeft(current.timeLeft) : words.triumph.activeToday;
  return {
    iconUrl: iconUrl(TRIUMPH_ICONS[current.stage]),
    label: words.triumph.hudPillLabel(current.name, current.rule, timing),
    tint: "good",
    ring: { share: dayClock(rules, now).shareLeft ?? 0, tint: "good" },
    badge: current.timeLeft ? { word: current.timeLeft, face: "outlined", tint: "good" } : undefined,
    size,
  };
};
