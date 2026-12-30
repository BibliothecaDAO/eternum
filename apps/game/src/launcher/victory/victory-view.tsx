import type { BlitzPlace } from "@bibliothecadao/eternum";
import { formatExact, formatOrdinal, sharedWords } from "@bibliothecadao/types";
import { useCallback, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { type DirectoryGame, gameRefOf, useRealmsPlayer } from "@/shell/herald";
import { useFinishedGame } from "@/shell/season-tab/finished-game";
import { gameOfResults } from "@/shell/season-tab/results-link";
import type { PlaceScreen } from "@/three/launcher/place";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { words } from "@/ui/design-system/kit/words";

import { useSeasonVictory } from "../season/use-season-victory";
import { GAMES_PATH } from "../places-route";
import { shareResults } from "../share-results";
import { usePlaceDoors } from "../use-place-doors";
import { usePlaceView } from "../use-place-view";
import { onPodium, useBlitzStandings } from "./blitz-standings";
import { StandingsWindow } from "./standings-window";
import { type VictoryFacts, victoryScreen } from "./victory-screen";

const isWon = (place: BlitzPlace): boolean => place.place === 1 && onPodium(place);

const shareResult = (game: DirectoryGame, { place, points }: BlitzPlace): void => {
  const line = `${sharedWords.gameModeNames.blitz} · ${formatOrdinal(place)} · ${formatExact(points)} ${words.result.points}`;
  shareResults(gameRefOf(game), line);
};

const Drawn = ({ facts }: { facts: VictoryFacts }) => {
  const ways = usePlaceDoors();
  usePlaceView(useCallback((screen: PlaceScreen) => victoryScreen(facts, ways, screen), [facts, ways]));
  return null;
};

export const VictoryView = () => {
  const { id } = useParams();
  const game = useFinishedGame(useMemo(() => gameOfResults(id), [id]));
  if (!game) return null;
  return game.mode === "frontier" ? <SeasonVictory season={game} /> : <BlitzVictory game={game} />;
};

const SeasonVictory = ({ season }: { season: DirectoryGame }) => <Drawn facts={useSeasonVictory(season)} />;

const BlitzVictory = ({ game }: { game: DirectoryGame }) => {
  const navigate = useNavigate();
  const { data: viewer } = useRealmsPlayer();
  const [listing, setListing] = useState(false);
  const settled = game.status === "Settled";
  const standings = useBlitzStandings(game);

  const own = viewer ? BigInt(viewer) : null;
  const mine = standings.data?.find(({ player }) => player === own) ?? null;
  const facts: VictoryFacts = {
    title: mine && isWon(mine) ? words.fightResult.victory : sharedWords.gameModeNames.blitz,
    line: settled ? null : words.result.counting,
    figures: mine
      ? [
          { value: formatOrdinal(mine.place), caption: words.launcherVictory.place },
          { value: formatExact(mine.points), caption: words.result.points },
        ]
      : [],
    failure: standings.isError ? { line: failureLine("results"), retry: () => void standings.refetch() } : null,
    playAgain: () => navigate(GAMES_PATH),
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
