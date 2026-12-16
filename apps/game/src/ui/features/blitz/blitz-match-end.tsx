import { gameEndTimeline } from "@/three/effects/endgame/sequence";
import { HudPanel } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
import { SeeResults, useOpenResults } from "@/ui/features/world/containers/top-header/see-results";
import { useEffect, useState, useSyncExternalStore } from "react";

export const BlitzMatchEnd = ({ finished }: { finished: boolean }) => {
  const opening = useResultsOpenWhenTheMatchEnds(finished);
  if (!finished) return null;
  return (
    <div className="pointer-events-auto grid shrink-0" data-blitz-match-end>
      <HudPanel label={words.topBar.gameEnded} collapsible={false}>
        {opening && <p role="status">{words.topBar.resultsSoon}</p>}
        <SeeResults />
      </HudPanel>
    </div>
  );
};

const useResultsOpenWhenTheMatchEnds = (finished: boolean): boolean => {
  const openResults = useOpenResults();
  const [watched] = useState(!finished);
  const opening = watched && finished;
  const played = useSyncExternalStore(gameEndTimeline.subscribe, () => gameEndTimeline.frame.finished);
  useEffect(() => {
    if (opening && played) openResults();
  }, [opening, played, openResults]);
  return opening;
};
