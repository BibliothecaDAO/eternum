import { useNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import type { ExpeditionRules } from "@bibliothecadao/eternum";

import { dayClock } from "../hud/day-clock";
import type { DayView } from "./top-bar";

export const useDayView = (rules: ExpeditionRules, open: boolean, press: () => void): DayView => ({
  clock: dayClock(rules, useNowSeconds()),
  open,
  press,
});
