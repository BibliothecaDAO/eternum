import { useEffect, useMemo } from "react";
import { useParams } from "react-router-dom";

import { gameKey } from "@/shell/play/play-board";
import { markResultsSeen } from "@/shell/play/seen-results";
import { useFinishedGame } from "@/shell/season-tab/finished-game";
import { gameOfResults } from "@/shell/season-tab/results-link";

import { PlacePage } from "./place-page";

export const ResultsPage = () => {
  const { id } = useParams();
  const ref = useMemo(() => gameOfResults(id), [id]);
  const game = useFinishedGame(ref);
  useEffect(() => {
    if (ref) markResultsSeen(gameKey({ chainId: ref.chainId, game_id: ref.gameId }));
  }, [ref]);
  if (ref && game === undefined) return null;
  return <PlacePage name={game?.mode === "blitz" ? "victory" : "season"} />;
};
