import { useNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import type { ExpeditionRules } from "@bibliothecadao/eternum";

import { dayClock, dayElapsedShare } from "../hud/day-clock";
import { dayTip } from "../hud/day-pill";
import type { DayView } from "./top-bar";

export const useDayView = (rules: ExpeditionRules, open: boolean, press: () => void): DayView => {
  const clock = dayClock(rules, useNowSeconds());
  return { clock, tip: dayTip(clock), share: dayElapsedShare(clock), open, press };
};
