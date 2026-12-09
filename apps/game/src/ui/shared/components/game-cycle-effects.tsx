import { useCallback, useEffect } from "react";
import { BANE_MODELS, configManager, underTeamBane } from "@bibliothecadao/eternum";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { TickIds } from "@bibliothecadao/types";
import { useCoarseNowSeconds, useCurrentBlockTimestamp } from "@/hooks/helpers/use-block-timestamp";
import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { dayLightProgress, resolveDayCycleProgress, SURFACE_MOOD_PROGRESS } from "@/utils/cycle-progress";
import { useExpeditionRules, useFrontierRealm } from "@/ui/features/frontier/frontier-home";
import { dayClock } from "@/ui/features/frontier/hud/day-clock";

const DAY_LIGHT_STEP_SECONDS = 5;

export function GameCycleEffects() {
  const blockNow = useCurrentBlockTimestamp();
  const setProgress = useUIStore((state) => state.setCycleProgress);
  const duration = configManager.getTick(TickIds.Armies);
  const rules = useExpeditionRules();
  const now = useCoarseNowSeconds(DAY_LIGHT_STEP_SECONDS, rules !== null);
  const shareLeft = rules ? dayClock(rules, now).shareLeft : undefined;
  useEffect(() => {
    if (rules) {
      setProgress(shareLeft === undefined ? SURFACE_MOOD_PROGRESS : dayLightProgress(1 - shareLeft));
      return;
    }
    setProgress(resolveDayCycleProgress(blockNow, duration));
  }, [rules, shareLeft, blockNow, duration, setProgress]);
  useDayBaned(now);
  return null;
}

function useDayBaned(now: number): void {
  const realm = useFrontierRealm();
  const setDayBaned = useUIStore((state) => state.setDayBaned);
  const select = useCallback(
    (store: NativeFactStore) => realm !== null && underTeamBane(store, realm.game_id, realm.entity_id, now),
    [realm, now],
  );
  const baned = useNativeSelection(BANE_MODELS, select);
  useEffect(() => {
    setDayBaned(baned);
  }, [baned, setDayBaned]);
}
