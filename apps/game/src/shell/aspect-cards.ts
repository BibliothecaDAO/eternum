import type { HeraldAspectRace } from "@bibliothecadao/eternum/game-sync";
import { aspects, type AspectId } from "@bibliothecadao/types";

import { words } from "@/ui/design-system/kit/words";
import {
  type AspectCardData,
  boonBadgesFromTriumphs,
  buildAspectTriumphs,
  heraldBaneBadge,
} from "@/ui/features/frontier/aspect/aspect-status-model";

import { type AspectRaceStanding, RACE_STAGE_COUNT, type stageTriumphsOf } from "./season";

export interface AspectCardsInput {
  byAspect: Readonly<Record<AspectId, AspectRaceStanding>>;
  finishHeight: number;
  ownAspect: AspectId | null;
  triumphs: ReturnType<typeof stageTriumphsOf>;
  race?: HeraldAspectRace;
  dayIndex?: number | null;
  secondsLeft?: number;
}

export const raceTowersOf = (byAspect: AspectCardsInput["byAspect"]) =>
  aspects.map(({ id }) => ({ aspectId: id, height: byAspect[id].height, finished: byAspect[id].finished }));

export const aspectCardsOf = ({
  byAspect,
  finishHeight,
  ownAspect,
  triumphs,
  race,
  dayIndex = null,
  secondsLeft,
}: AspectCardsInput): AspectCardData[] => {
  const timeLeft = words.dayLeftCompact(secondsLeft);
  return aspects.map(({ id }) => {
    const { height, stage, members } = byAspect[id];
    const daysByStage = new Map((race?.triumph_days?.[id] ?? []).map((entry) => [entry.stage, entry.day]));
    const chips = buildAspectTriumphs(triumphs, daysByStage, dayIndex, timeLeft);
    const bane = heraldBaneBadge(race?.active_banes?.[id], timeLeft);
    return {
      aspectId: id,
      height,
      finishHeight,
      stage,
      stages: RACE_STAGE_COUNT,
      members,
      own: ownAspect === id,
      altar: altarOf(race, id),
      badges: [...boonBadgesFromTriumphs(chips), ...(bane ? [bane] : [])],
      triumphs: chips,
    };
  });
};

const altarOf = (race: HeraldAspectRace | undefined, aspect: AspectId): AspectCardData["altar"] =>
  race?.altars && race.altar_threshold !== undefined && race.altar_threshold > 0
    ? { charge: race.altars[aspect] ?? 0, threshold: race.altar_threshold }
    : null;
