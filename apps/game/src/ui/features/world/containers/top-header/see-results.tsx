import { skipGameEnd } from "@/three/effects/endgame/sequence";
import { requireActiveGame } from "@/runtime/world/store";
import { resultsHref } from "@/shell/season-tab/results-link";
import { HudButton } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
import { useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useGameFinished } from "./game-clock";

export const useOpenResults = () => {
  const navigate = useNavigate();
  return useCallback(() => {
    skipGameEnd();
    navigate(resultsHref(requireActiveGame()));
  }, [navigate]);
};

export const SeeResults = () => (
  <HudButton kind="primary" onClick={useOpenResults()}>
    {words.topBar.seeResults}
  </HudButton>
);

export const ResultsWhenFinished = () =>
  useGameFinished() && (
    <div className="pointer-events-auto grid shrink-0 p-2">
      <SeeResults />
    </div>
  );
