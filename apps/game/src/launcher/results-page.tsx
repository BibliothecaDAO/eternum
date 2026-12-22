import { useEffect, useMemo } from "react";
import { useParams } from "react-router-dom";

import { gameKey } from "@/shell/play/play-board";
import { markResultsSeen } from "@/shell/play/seen-results";
import { useFinishedGame } from "@/shell/season-tab/finished-game";
import { gameOfResults } from "@/shell/season-tab/results-link";

import { PlacePage } from "./place-page";
import { LostPage } from "./windows/lost-page";

export const ResultsPage = () => {
  const { id } = useParams();
  const ref = useMemo(() => gameOfResults(id), [id]);
  const game = useFinishedGame(ref);
  useEffect(() => {
    if (ref) markResultsSeen(gameKey({ chainId: ref.chainId, game_id: ref.gameId }));
  }, [ref]);
  if (ref && game === undefined) return null;
  if (game?.mode === "blitz") return <PlacePage name="victory" />;
  return game?.mode === "frontier" ? <PlacePage name="season" /> : <LostPage />;
};
