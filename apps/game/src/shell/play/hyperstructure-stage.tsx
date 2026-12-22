import "./hyperstructure-stage.css";

import type { HeraldAspectRace } from "@bibliothecadao/eternum/game-sync";
import { aspects, type AspectId } from "@bibliothecadao/types";

import { AppChip } from "@/ui/design-system/kit/app-elements";
import { CardGrid } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
import { AspectRaceCanvas } from "@/ui/features/frontier/aspect/aspect-race-canvas";
import { AspectStatusCard } from "@/ui/features/frontier/aspect/aspect-status-card";
import { altarFill, type AspectCardData } from "@/ui/features/frontier/aspect/aspect-status-model";
import { facesInForce } from "@/ui/features/frontier/day/boon-face";

import { type AspectRaceStanding, SEASON_DEEP } from "../season";

export const HyperstructureRaceStage = ({
  byAspect,
  finishHeight,
  ownAspect,
  race,
  compact = false,
}: {
  byAspect: Readonly<Record<AspectId, AspectRaceStanding>>;
  finishHeight: number;
  ownAspect: AspectId | null;
  race: HeraldAspectRace;
  compact?: boolean;
}) => {
  const standings = aspects.map(({ id }) => ({
    aspectId: id,
    height: byAspect[id].height,
    finished: byAspect[id].finished,
  }));

  return (
    <div className={compact ? "hyper-stage hyper-stage--compact" : "hyper-stage"} data-hyperstructure-stage>
      <div className="hyper-stage__race">
        <AspectRaceCanvas
          standings={standings}
          finishHeight={finishHeight}
          deep={SEASON_DEEP}
          surface={compact ? "shell-compact" : "shell"}
        />
        <span className="hyper-stage__goal" data-race-goal>
          <AppChip icon="crown">{words.seasonBoard.goal(finishHeight)}</AppChip>
        </span>
      </div>
      <CardGrid as="div" className={compact ? "hyper-stage__grid hyper-stage__grid--compact" : "hyper-stage__grid"}>
        {aspects.map(({ id }) => {
          const row = byAspect[id];
          const boons = race.boons?.[id];
          const card: AspectCardData = {
            aspectId: id,
            height: row.height,
            finishHeight,
            members: row.members,
            own: ownAspect === id,
            altar: race.altars && race.altar_threshold ? altarFill(race.altars[id], race.altar_threshold) : null,
            effects: boons ? facesInForce(boons) : [],
          };
          return <AspectStatusCard key={id} card={card} compact={compact} />;
        })}
      </CardGrid>
    </div>
  );
};
