import { type ChainTick, useTickSelection } from "@/hooks/helpers/use-native-facts";
import { useUIStore } from "@/hooks/store/use-ui-store";
import type { ExpeditionRules } from "@bibliothecadao/eternum";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { useCallback } from "react";

import { useGiftWaits } from "../gifts/gift-reveal";
import { type DayClock, shownDayClock } from "../hud/day-clock";
import { useIsMatchCalm } from "../hud/match-calm";
import type { DayView } from "./top-bar";

const useShownDayClock = (rules: ExpeditionRules): DayClock => {
  const select = useCallback(
    (_store: NativeFactStore, { blockTimestamp }: ChainTick) => shownDayClock(rules, blockTimestamp),
    [rules],
  );
  return useTickSelection([], select);
};

const calmTheMatchForItsGift = (): void => useUIStore.getState().selectOnMap(null);

export const useDayView = (rules: ExpeditionRules, open: boolean, press: () => void): DayView => {
  const giftWaits = useGiftWaits();
  const isCalm = useIsMatchCalm();
  return {
    clock: useShownDayClock(rules),
    giftWaits,
    open,
    press: giftWaits && !isCalm ? calmTheMatchForItsGift : press,
  };
};
