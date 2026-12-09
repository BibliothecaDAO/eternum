import { dayOf, type ExpeditionRules } from "@bibliothecadao/eternum";
import {
  readActiveTriumphs,
  TRIUMPH_STAGES,
  triumphPercentsOf,
  type NativeFactStore,
  type NativeRows,
  type TriumphStage,
} from "@bibliothecadao/eternum/game-client";
import { aspects, catalogAspectId, type AspectId } from "@bibliothecadao/types";

import { words } from "@/ui/design-system/kit/words";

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
  const day = rules ? dayOf(rules, now) : null;
  if (!raceRules || !rules || !day) {
    return { ownAspect: null, todayIndex: null, activeOwn: [], allScheduled: [] };
  }
  const percents = triumphPercentsOf(raceRules);
  const entryOf = (aspectId: AspectId, stage: TriumphStage, dayIndex: number, end?: number): TriumphEntry => ({
    aspectId,
    stage,
    name: words.aspectPage.triumph[stage],
    rule: words.dayBanner.triumphRule[stage](percents[stage]),
    dayIndex,
    timeLeft: end === undefined ? undefined : words.dayLeftCompact(end - now),
  });
  const homeAspectRow = home ? store.get("HomeAspect", { game_id: gameId, home: home.entity_id }) : undefined;
  const ownAspect = homeAspectRow ? catalogAspectId(homeAspectRow.aspect) : null;
  const activeOwn =
    ownAspect === null
      ? []
      : readActiveTriumphs(store, gameId, ownAspect, rules, now).map(({ stage, end }) =>
          entryOf(ownAspect, stage, day.index, end),
        );
  const allScheduled = aspects.flatMap(({ id: aspectId }) =>
    TRIUMPH_STAGES.flatMap((stage) => {
      const row = store.get("TriumphDay", { game_id: gameId, aspect: aspectId, stage });
      return row && Number(row.day) > day.index ? [entryOf(aspectId, stage, Number(row.day))] : [];
    }),
  );
  return { ownAspect, todayIndex: day.index, activeOwn, allScheduled };
}
