import { nativeRuleConstants } from "@bibliothecadao/eternum/game-client";
import { formatDuration } from "@bibliothecadao/types";

import release from "../../../../../contracts/l3/world-native/schema/release-definition.json";
import { words } from "@/ui/design-system/kit/words";
import type { AspectCardData } from "@/ui/features/frontier/aspect/aspect-status-model";

const { deep, deep_rings } = release.definition.economy;
const pay = deep.Some.building_pay;
const archivePayPerTick = deep_rings.map((rings) =>
  rings.reduce((total, { sites }, ring) => {
    const archives = sites.filter((kind) => kind === nativeRuleConstants.DEEP_FOUNDATION);
    return total + archives.length * (ring === 0 ? pay.center : pay.ring);
  }, 0),
);

export interface RaceClock {
  secondsLeft: number;
  tickSeconds: number;
}

export const raceClock = (
  schedule: { start_main_at: number | bigint; scheduled_end_at: number | bigint },
  now: number,
  over: boolean,
  scale: number,
): RaceClock | undefined => {
  const secondsLeft = Number(schedule.scheduled_end_at) - now;
  if (over || now < Number(schedule.start_main_at) || secondsLeft <= 0) return;
  return { secondsLeft, tickSeconds: release.definition.rules.tick_config.armies_tick_in_seconds / scale };
};

export const racePace = (cards: readonly AspectCardData[], race: RaceClock | undefined): string[] => {
  if (!cards.length || !race) return [];
  const { secondsLeft, tickSeconds } = race;
  const archiveRates = archivePayPerTick.map((pay) => (pay * 60) / tickSeconds);
  const remaining = cards[0]!.finishHeight - Math.max(...cards.map(({ height }) => height));
  if (remaining <= 0) return [];
  const minutes = secondsLeft / 60;
  const rate = Math.ceil((remaining * 10) / minutes) / 10;
  const clock = words.topBar.timeLeft(formatDuration(secondsLeft));
  const line = [clock, words.seasonBoard.pace(rate)].join(" · ");
  const size = archiveRates.findIndex((max) => max * minutes >= remaining);
  if (size < 0) return [line, words.seasonBoard.mist(Math.max(...archiveRates))];
  return size === 0 ? [line] : [line, words.seasonBoard.expansion(size + 1)];
};
