import "./season-ending.css";

import type { AspectId } from "@bibliothecadao/types";
import type { ReactNode } from "react";

import { useSeasonEndingStore } from "@/hooks/store/use-season-ending-store";
import { AspectMark } from "@/ui/design-system/aspect-mark";
import { words } from "@/ui/design-system/kit/words";
import { aspectName } from "@bibliothecadao/types";

import { SeasonWonBy } from "./season-race-recap";

const finishEnding = () => useSeasonEndingStore.getState().finish();

interface SeasonEndingProps {
  winner: AspectId;
  mistLifted: boolean;
  children: ReactNode;
}

export const SeasonEnding = ({ winner, mistLifted, children }: SeasonEndingProps) => (
  <div className="ui season-ending" data-season-ending onClick={finishEnding}>
    <span className="season-ending__line" role="status">
      <AspectMark aspect={winner} size={88} decorative />
      <span className="season-ending__words text-app-ink">
        <SeasonWonBy aspect={winner} name={aspectName(winner)} />
      </span>
      {mistLifted && <span className="season-ending__mist text-app-ink">{words.seasonEndings.lifted}</span>}
    </span>
    {children}
  </div>
);
