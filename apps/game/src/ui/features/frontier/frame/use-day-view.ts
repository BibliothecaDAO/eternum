import { useNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import { words } from "@/ui/design-system/kit/words";
import type { ExpeditionRules } from "@bibliothecadao/eternum";

import { type DayClock, dayClock, dayElapsedShare } from "../hud/day-clock";
import type { DayView } from "./top-bar";

const dayTip = (clock: DayClock): string =>
  [
    words.dayEnds(clock.endsAt),
    words.dayLeftCompact(clock.secondsLeft) ? words.dayLeft(clock.secondsLeft) : undefined,
    clock.tomorrowSeconds === undefined ? undefined : words.tomorrowLasts(clock.tomorrowSeconds),
  ]
    .flatMap((phrase) => (phrase ? [words.phraseText(phrase)] : []))
    .join(" · ");

export const dayView = (clock: DayClock, open: boolean, press: () => void): DayView => ({
  clock,
  tip: dayTip(clock),
  share: dayElapsedShare(clock),
  open,
  press,
});

export const useDayView = (rules: ExpeditionRules, open: boolean, press: () => void): DayView =>
  dayView(dayClock(rules, useNowSeconds()), open, press);
