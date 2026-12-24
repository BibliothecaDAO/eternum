import { type ChainTick, useTickSelection } from "@/hooks/helpers/use-native-facts";
import type { ExpeditionRules } from "@bibliothecadao/eternum";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { useCallback } from "react";

import { type DayClock, shownDayClock } from "../hud/day-clock";
import type { DayView } from "./top-bar";

export const useShownDayClock = (rules: ExpeditionRules): DayClock => {
  const select = useCallback(
    (_store: NativeFactStore, { blockTimestamp }: ChainTick) => shownDayClock(rules, blockTimestamp),
    [rules],
  );
  return useTickSelection([], select);
};

export const useDayView = (rules: ExpeditionRules, open: boolean, press: () => void): DayView => ({
  clock: useShownDayClock(rules),
  open,
  press,
});
