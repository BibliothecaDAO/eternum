import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { primeGameEntry } from "@/game-entry-preload";
import { isGameLive } from "@/runtime/world/directory";
import { entryHref } from "@/shell/game-links";
import { type DirectoryGame, gameRefOf } from "@/shell/herald";
import type { PlayItem } from "@/shell/play/play-board";
import { type PlayFacts, usePlayFacts } from "@/shell/play/play-facts";
import { directoryDay, endedOn, seasonDayLabel, seasonDaysOf, seasonTitle } from "@/shell/season";
import { isRehearsal } from "@/shell/season-pick";
import { resultsHref } from "@/shell/season-tab/results-link";
import { useRequestSignIn } from "@/shell/sign-in/connect";
import { countdownLine } from "@/ui/design-system/kit/clock-chip";
import { words } from "@/ui/design-system/kit/words";

import { usePlaceFailure } from "../place-failure";
import { NEXT_SEASON_PATH } from "../places-route";
import { usePlaceDoors } from "../use-place-doors";
import { usePurse } from "../use-purse";
import { type IslandEntry, type IslandGame, type IslandGames, ISLANDS, type IslandsFacts } from "./islands-screen";
import { useBlitzIsland } from "./use-blitz-island";

const NEXT_SEASON = "next-season";

const dayOf = (game: DirectoryGame, now: number) => seasonDayLabel(directoryDay(game, now).day, seasonDaysOf(game));

const stateOf = ({ game, verb }: PlayItem, now: number): string => {
  if (verb === "results") return endedOn(game) ?? words.play.ended;
  if (!isGameLive(game)) return countdownLine("starts", game.clock.start_main_at, now);
  return [words.blitzQueue.openNow, dayOf(game, now)].filter(Boolean).join(" · ");
};

const nameOf = (game: DirectoryGame): string =>
  [seasonTitle(game), words.gameSpeed(game.clock_scale)].filter(Boolean).join(" · ");

const useGameDoor = ({ signedIn, opening }: PlayFacts) => {
  const navigate = useNavigate();
  const requestSignIn = useRequestSignIn();
  const toGate = { word: words.app.enter, press: () => navigate(NEXT_SEASON_PATH) };
  const doorOf = ({ game, verb }: PlayItem): IslandEntry | null => {
    if (verb === "results") return { word: words.app.results, press: () => navigate(resultsHref(gameRefOf(game))) };
    if (!isGameLive(game)) return opening && !isRehearsal(game) ? toGate : null;
    return {
      word: words.app.enter,
      href: signedIn ? entryHref(game) : undefined,
      press: () => {
        primeGameEntry();
        if (signedIn) navigate(entryHref(game));
        else requestSignIn(entryHref(game));
      },
    };
  };
  return { toGate, doorOf };
};

const upcomingSeason = ({ opening, board, now }: PlayFacts) =>
  opening && board && (!board.lead || board.lead.verb === "results")
    ? { name: words.seasonNamed(opening.season), state: countdownLine("starts", opening.startsAt, now) }
    : null;

const useFrontierGames = (facts: PlayFacts): readonly IslandGame[] => {
  const { board, now } = facts;
  const { toGate, doorOf } = useGameDoor(facts);
  const upcoming = upcomingSeason(facts);
  const items = board ? [board.lead, ...board.others].filter((each) => each !== null) : [];
  return [
    ...(upcoming ? [{ key: NEXT_SEASON, ...upcoming, entry: toGate }] : []),
    ...items.map((item) => ({
      key: item.key,
      name: nameOf(item.game),
      state: stateOf(item, now),
      entry: doorOf(item),
    })),
  ];
};

const isStillRead = ({ board, gaps }: PlayFacts): boolean =>
  board === undefined || gaps.some(({ service, kind }) => service === "season" && kind === "pending");

const pickedFrom = (games: IslandGames, key: string | null): IslandGame | null => {
  const all = ISLANDS.flatMap((island) => games[island]);
  return all.find((game) => game.key === key) ?? all.find(({ entry }) => entry !== null) ?? all[0] ?? null;
};

export const useIslandsFacts = () => {
  const facts = usePlayFacts();
  const frontier = useFrontierGames(facts);
  const blitz = useBlitzIsland(facts.signedIn);
  const purse = usePurse();
  const ways = usePlaceDoors();
  const [pickedKey, pick] = useState<string | null>(null);
  const games = isStillRead(facts) ? null : { frontier, blitz: blitz.games, eternum: [] };
  const screen: IslandsFacts = {
    games,
    picked: games && pickedFrom(games, pickedKey),
    pick,
    failure: usePlaceFailure(facts),
    purse,
    ways,
  };
  return { screen, queue: blitz.queue, leaveQueue: blitz.leave };
};
