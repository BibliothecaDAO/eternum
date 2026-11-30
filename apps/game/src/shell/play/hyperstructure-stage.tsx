import "./hyperstructure-stage.css";

import type { HeraldAspectRace } from "@bibliothecadao/eternum/game-sync";
import { aspects, type AspectId } from "@bibliothecadao/types";

import { CardGrid } from "@/ui/design-system/kit/hud-elements";
import { dayLeftCompact } from "@/ui/design-system/kit/words";
import { AspectRaceCanvas } from "@/ui/features/frontier/aspect/aspect-race-canvas";
import { AspectStatusCard } from "@/ui/features/frontier/aspect/aspect-status-card";
import {
  boonBadgesFromTriumphs,
  buildAspectTriumphs,
  heraldBaneBadge,
  type AspectCardData,
} from "@/ui/features/frontier/aspect/aspect-status-model";

import { type AspectRaceStanding, RACE_STAGE_COUNT, SEASON_DEEP, type stageTriumphsOf } from "../season";

type StageTriumph = ReturnType<typeof stageTriumphsOf>[number];

export const HyperstructureRaceStage = ({
  byAspect,
  finishHeight,
  ownAspect,
  triumphs,
  race,
  dayIndex = null,
  secondsLeft,
  compact = false,
}: {
  byAspect: Readonly<Record<AspectId, AspectRaceStanding>>;
  finishHeight: number;
  ownAspect: AspectId | null;
  triumphs: readonly StageTriumph[];
  race?: HeraldAspectRace;
  dayIndex?: number | null;
  secondsLeft?: number;
  compact?: boolean;
}) => {
  const standings = aspects.map(({ id }) => ({
    aspectId: id,
    height: byAspect[id].height,
    finished: byAspect[id].finished,
  }));
  const timeLeft = dayLeftCompact(secondsLeft);
  const altarThreshold = race?.altar_threshold;

  return (
    <div className={compact ? "hyper-stage hyper-stage--compact" : "hyper-stage"} data-hyperstructure-stage>
      <AspectRaceCanvas
        standings={standings}
        finishHeight={finishHeight}
        deep={SEASON_DEEP}
        surface={compact ? "shell-compact" : "shell"}
      />
      <CardGrid as="div" className={compact ? "hyper-stage__grid hyper-stage__grid--compact" : "hyper-stage__grid"}>
        {aspects.map(({ id }) => {
          const row = byAspect[id];
          const daysMap = new Map((race?.triumph_days?.[id] ?? []).map((entry) => [entry.stage, entry.day]));
          const chips = buildAspectTriumphs(triumphs, daysMap, dayIndex, timeLeft);
          const baneBadge = heraldBaneBadge(race?.active_banes?.[id], timeLeft);
          const badges = [...boonBadgesFromTriumphs(chips), ...(baneBadge ? [baneBadge] : [])];
          const altar =
            altarThreshold !== undefined && altarThreshold > 0 && race?.altars
              ? { charge: race.altars[id] ?? 0, threshold: altarThreshold }
              : null;
          const card: AspectCardData = {
            aspectId: id,
            rank: row.rank,
            height: row.height,
            finishHeight,
            stage: row.stage,
            stages: RACE_STAGE_COUNT,
            members: row.members,
            own: ownAspect === id,
            altar,
            badges,
            triumphs: chips,
          };
          return <AspectStatusCard key={id} card={card} surface="shell" compact={compact} />;
        })}
      </CardGrid>
    </div>
  );
};
