import { dayOf, type ExpeditionRules } from "@bibliothecadao/eternum";
import {
  TRIUMPH_STAGES,
  triumphPercentsOf,
  type NativeFactStore,
  type NativeRows,
  type TriumphStage,
} from "@bibliothecadao/eternum/game-client";
import { aspects, catalogAspectId, type AspectId } from "@bibliothecadao/types";

import { ASPECT_PAGE_WORDS, DAY_BANNER_WORDS, dayLeftCompact } from "@/ui/design-system/kit/words";
import { dayClock } from "../hud/day-clock";

export interface TriumphEntry {
  aspectId: AspectId;
  stage: TriumphStage;
  name: string;
  rule: string;
  dayIndex: number;
  timeLeft?: string;
}

export interface TriumphLiveState {
  ownAspect: AspectId | null;
  todayIndex: number | null;
  activeOwn: readonly TriumphEntry[];
  allScheduled: readonly TriumphEntry[];
}

export function readTriumphLiveState(
  store: NativeFactStore,
  gameId: number,
  home: NativeRows["Structure"] | null,
  rules: ExpeditionRules | null,
  now: number,
): TriumphLiveState {
  const raceRules = store.get("RaceRules", { game_id: gameId });
  const day = rules ? dayOf(rules, now) : undefined;
  if (!raceRules || !day) {
    return { ownAspect: null, todayIndex: null, activeOwn: [], allScheduled: [] };
  }
  const percents = triumphPercentsOf(raceRules);
  const timeLeft = rules ? dayLeftCompact(dayClock(rules, now).secondsLeft) : undefined;
  const homeAspectRow = home ? store.get("HomeAspect", { game_id: gameId, home: home.entity_id }) : undefined;
  const ownAspect = homeAspectRow ? catalogAspectId(homeAspectRow.aspect) : null;
  const activeOwn: TriumphEntry[] = [];
  const allScheduled: TriumphEntry[] = [];

  for (const { id: aspectId } of aspects) {
    for (const stage of TRIUMPH_STAGES) {
      const row = store.get("TriumphDay", { game_id: gameId, aspect: aspectId, stage });
      if (!row) continue;
      const dayIndex = Number(row.day);
      const entry: TriumphEntry = {
        aspectId,
        stage,
        name: ASPECT_PAGE_WORDS.triumph[stage],
        rule: DAY_BANNER_WORDS.triumphRule[stage](percents[stage]),
        dayIndex,
        timeLeft: dayIndex === day.index ? timeLeft : undefined,
      };
      if (dayIndex === day.index && aspectId === ownAspect) {
        activeOwn.push(entry);
      } else if (dayIndex > day.index) {
        allScheduled.push(entry);
      }
    }
  }

  return { ownAspect, todayIndex: day.index, activeOwn, allScheduled };
}
