import "./hyperstructure-stage.css";

import { AppChip } from "@/ui/design-system/kit/app-elements";
import { CardGrid } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
import { AspectRaceCanvas } from "@/ui/features/frontier/aspect/aspect-race-canvas";
import { AspectStatusCard } from "@/ui/features/frontier/aspect/aspect-status-card";

import { aspectCardsOf, type AspectCardsInput, raceTowersOf } from "../aspect-cards";
import { SEASON_DEEP } from "../season";

export const HyperstructureRaceStage = (race: AspectCardsInput) => (
  <div className="hyper-stage" data-hyperstructure-stage>
    <div className="hyper-stage__race">
      <AspectRaceCanvas standings={raceTowersOf(race.byAspect)} finishHeight={race.finishHeight} deep={SEASON_DEEP} />
      <span className="hyper-stage__goal" data-race-goal>
        <AppChip icon="crown">{words.seasonBoard.goal(race.finishHeight)}</AppChip>
      </span>
    </div>
    <CardGrid as="div" className="hyper-stage__grid">
      {aspectCardsOf(race).map((card) => (
        <AspectStatusCard key={card.aspectId} card={card} />
      ))}
    </CardGrid>
  </div>
);
