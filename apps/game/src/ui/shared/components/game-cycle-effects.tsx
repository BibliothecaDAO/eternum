import { useEffect } from "react";
import { configManager } from "@bibliothecadao/eternum";
import { TickIds } from "@bibliothecadao/types";
import { useCoarseNowSeconds, useCurrentBlockTimestamp } from "@/hooks/helpers/use-block-timestamp";
import { useViewedDepth } from "@/hooks/helpers/use-viewed-depth";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { dayLightProgress, resolveDayCycleProgress, SURFACE_MOOD_PROGRESS } from "@/utils/cycle-progress";
import { useExpeditionRules } from "@/ui/features/frontier/frontier-home";
import { dayClock } from "@/ui/features/frontier/hud/day-clock";

const DAY_LIGHT_STEP_SECONDS = 5;

export function GameCycleEffects() {
  const blockNow = useCurrentBlockTimestamp();
  const setProgress = useUIStore((state) => state.setCycleProgress);
  const duration = configManager.getTick(TickIds.Armies);
  const rules = useExpeditionRules();
  const now = useCoarseNowSeconds(DAY_LIGHT_STEP_SECONDS, rules !== null);
  const onSurface = useViewedDepth() === 0;
  const shareLeft = rules && onSurface ? dayClock(rules, now).shareLeft : undefined;
  useEffect(() => {
    if (rules) {
      setProgress(shareLeft === undefined ? SURFACE_MOOD_PROGRESS : dayLightProgress(1 - shareLeft));
      return;
    }
    setProgress(resolveDayCycleProgress(blockNow, duration));
  }, [rules, shareLeft, blockNow, duration, setProgress]);
  return null;
}
