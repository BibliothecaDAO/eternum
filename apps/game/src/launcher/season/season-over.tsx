import { configManager } from "@bibliothecadao/eternum";
import { type AspectId, aspectName } from "@bibliothecadao/types";
import { type ReactNode, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";

import { useNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import { isSeasonEnding, useSeasonEndingStore } from "@/hooks/store/use-season-ending-store";
import { useGameView } from "@/hooks/use-game-view";
import { getActiveGame } from "@/runtime/world";
import { isGameOver } from "@/runtime/world/directory";
import { type DirectoryGame, gameRefOf, isAspectSeason } from "@/shell/herald";
import { useFinishedGame } from "@/shell/season-tab/finished-game";
import { useRaceHome } from "@/shell/season-tab/race-home";
import { gameEndHref } from "@/shell/season-tab/results-link";

import { seasonEndingScreen } from "./season-ending-screen";

const finishEnding = () => void useSeasonEndingStore.getState().finish();

export const SeasonOver = ({ children }: { children: ReactNode }) => {
  useNowSeconds();
  const { gameId, phase } = useSeasonEndingStore();
  if (!configManager.isGameOver()) return children;
  const winner = configManager.raceWinner();
  const isPlayedOnTheMap = winner !== null && gameId === configManager.getActiveGameId();
  if (isPlayedOnTheMap && phase === "playing") return children;
  if (isPlayedOnTheMap && isSeasonEnding(phase))
    return <SeasonEnding winner={winner} mistLifted={phase === "mistBreaks"} />;
  return <ToVictory>{children}</ToVictory>;
};

const useEndedSeason = (): DirectoryGame | null => {
  const chainId = getActiveGame()!.chainId;
  const gameId = configManager.getActiveGameId();
  const found = useFinishedGame(useMemo(() => ({ chainId, gameId }), [chainId, gameId]));
  return found && isGameOver(found) ? found : null;
};

const SeasonEnding = ({ winner, mistLifted }: { winner: AspectId; mistLifted: boolean }) => {
  const ended = useEndedSeason();
  useRaceHome(isAspectSeason(ended) ? ended : null);
  useGameView("notice", "frontier", (look, page) =>
    seasonEndingScreen({ winner, name: aspectName(winner), mistLifted, finish: finishEnding }, look, page),
  );
  return null;
};

const ToVictory = ({ children }: { children: ReactNode }) => {
  const navigate = useNavigate();
  const ended = useEndedSeason();
  const victory = ended && gameEndHref(gameRefOf(ended));
  useEffect(() => {
    if (victory) navigate(victory, { replace: true });
  }, [victory, navigate]);
  return victory ? null : children;
};
