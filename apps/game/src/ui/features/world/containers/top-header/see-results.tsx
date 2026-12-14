import { skipGameEnd } from "@/three/effects/endgame/sequence";
import { requireActiveGame } from "@/runtime/world/store";
import { resultsHref } from "@/shell/season-tab/results-link";
import { HudButton } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
import { useNavigate } from "react-router-dom";
import { useGameFinished } from "./game-clock";

export const SeeResults = () => {
  const navigate = useNavigate();
  return (
    <HudButton
      kind="primary"
      onClick={() => {
        skipGameEnd();
        navigate(resultsHref(requireActiveGame()));
      }}
    >
      {words.topBar.seeResults}
    </HudButton>
  );
};

export const ResultsWhenFinished = () =>
  useGameFinished() && (
    <div className="pointer-events-auto grid shrink-0 p-2">
      <SeeResults />
    </div>
  );
