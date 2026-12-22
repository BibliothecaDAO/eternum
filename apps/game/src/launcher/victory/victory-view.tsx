import type { BlitzPlace } from "@bibliothecadao/eternum";
import { formatExact, formatOrdinal, sharedWords } from "@bibliothecadao/types";
import { useCallback, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { type DirectoryGame, gameRefOf, useRealmsPlayer } from "@/shell/herald";
import { useFinishedGame } from "@/shell/season-tab/finished-game";
import { gameOfResults, resultsHref } from "@/shell/season-tab/results-link";
import type { PlaceScreen } from "@/three/launcher/place";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { words } from "@/ui/design-system/kit/words";
import { openXPost } from "@/utils/x-post";

import { ISLANDS_PATH } from "../places-route";
import { usePlaceView } from "../use-place-view";
import { useBlitzStandings } from "./blitz-standings";
import { StandingsWindow } from "./standings-window";
import { type VictoryFacts, victoryScreen } from "./victory-screen";

const BLITZ = sharedWords.gameModeNames.blitz;

const isWon = ({ place, points }: BlitzPlace): boolean => place === 1 && points > 0;

const shareResult = (game: DirectoryGame, { place, points }: BlitzPlace): void => {
  const line = `${BLITZ} · ${formatOrdinal(place)} · ${formatExact(points)} ${words.result.points}`;
  const url = new URL(resultsHref(gameRefOf(game)), window.location.origin).href;
  if (!navigator.share) return openXPost(line, url);
  void navigator.share({ text: line, url }).catch((error: unknown) => {
    if ((error as { name?: string }).name !== "AbortError") openXPost(line, url);
  });
};

const Drawn = ({ facts }: { facts: VictoryFacts }) => {
  usePlaceView(useCallback((screen: PlaceScreen) => victoryScreen(facts, screen), [facts]));
  return null;
};

export const VictoryView = () => {
  const navigate = useNavigate();
  const { id } = useParams();
  const game = useFinishedGame(useMemo(() => gameOfResults(id), [id]));
  const { data: viewer } = useRealmsPlayer();
  const [listing, setListing] = useState(false);
  const settled = game?.status === "Settled";
  const standings = useBlitzStandings(game && settled ? gameRefOf(game) : null);
  if (!game) return null;

  const own = viewer ? BigInt(viewer) : null;
  const mine = standings.data?.find(({ player }) => player === own) ?? null;
  const facts: VictoryFacts = {
    title: mine && isWon(mine) ? words.fightResult.victory : BLITZ,
    line: settled ? null : words.result.counting,
    figures: mine
      ? [
          { value: formatOrdinal(mine.place), caption: words.launcherVictory.place },
          { value: formatExact(mine.points), caption: words.result.points },
        ]
      : [],
    failure: standings.isError ? { line: failureLine("results"), retry: () => void standings.refetch() } : null,
    playAgain: () => navigate(ISLANDS_PATH),
    home: () => navigate("/"),
    results: standings.data ? () => setListing(true) : null,
    share: mine && (() => shareResult(game, mine)),
  };
  return (
    <>
      <Drawn facts={facts} />
      {listing && standings.data && (
        <StandingsWindow places={standings.data} own={own} onClose={() => setListing(false)} />
      )}
    </>
  );
};
