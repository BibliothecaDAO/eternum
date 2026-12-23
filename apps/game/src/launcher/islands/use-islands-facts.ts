import { sharedWords } from "@bibliothecadao/types";
import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { primeGameEntry } from "@/game-entry-preload";
import { isGameLive } from "@/runtime/world/directory";
import { entryHref } from "@/shell/game-links";
import { type DirectoryGame, gameRefOf } from "@/shell/herald";
import type { PlayItem } from "@/shell/play/play-board";
import { type PlayFacts, usePlayFacts } from "@/shell/play/play-facts";
import { directoryDay, endedOn, seasonDayLabel, seasonDaysOf, seasonEnded, seasonTitle } from "@/shell/season";
import { isRehearsal } from "@/shell/season-pick";
import { resultsHref } from "@/shell/season-tab/results-link";
import { useRequestSignIn } from "@/shell/sign-in/connect";
import type { Island } from "@/three/launcher/island-ports";
import { countdownLine } from "@/ui/design-system/kit/clock-chip";
import { words } from "@/ui/design-system/kit/words";

import { usePlaceFailure } from "../place-failure";
import { NEXT_SEASON_PATH } from "../places-route";
import { useRaceRank } from "../race-rank";
import { usePurse } from "../use-purse";
import { CLOSED, type IslandEntry, type IslandGame, type IslandsFacts, type IslandSign } from "./islands-screen";
import { useBlitzIsland } from "./use-blitz-island";

const { frontier: FRONTIER, blitz: BLITZ } = sharedWords.gameModeNames;

const NEXT_SEASON = "next-season";

const dayOf = (game: DirectoryGame, now: number) => seasonDayLabel(directoryDay(game, now).day, seasonDaysOf(game));

const signLine = ({ game, verb }: PlayItem, now: number): string => {
  if (verb === "results") return seasonEnded(game);
  if (!isGameLive(game)) return countdownLine("starts", game.clock.start_main_at, now);
  return dayOf(game, now) ?? seasonTitle(game);
};

const stateOf = ({ game, verb }: PlayItem, now: number): string => {
  if (verb === "results") return endedOn(game);
  if (!isGameLive(game)) return countdownLine("starts", game.clock.start_main_at, now);
  return [words.blitzQueue.openNow, dayOf(game, now)].filter(Boolean).join(" · ");
};

const nameOf = (game: DirectoryGame): string =>
  [seasonTitle(game), words.gameSpeed(game.clock_scale)].filter(Boolean).join(" · ");

const useGameDoor = ({ signedIn, opening }: PlayFacts) => {
  const navigate = useNavigate();
  const requestSignIn = useRequestSignIn();
  const toGate = { word: words.app.enter, press: () => navigate(NEXT_SEASON_PATH) };
  const doorOf = ({ game, verb }: PlayItem): Omit<IslandEntry, "note"> | null => {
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
    ? { name: words.seasonNamed(opening.season), line: countdownLine("starts", opening.startsAt, now) }
    : null;

const useFrontierIsland = (facts: PlayFacts): { sign: IslandSign; enter: IslandEntry | null } => {
  const { board, signedIn, now } = facts;
  const { toGate, doorOf } = useGameDoor(facts);
  const upcoming = upcomingSeason(facts);
  const items = board ? [board.lead, ...board.others].filter((each) => each !== null) : [];
  const [only] = items;
  const rank = useRaceRank(signedIn && items.length === 1 && only?.verb !== "results" ? only!.game : null);
  const games: IslandGame[] = [
    ...(upcoming ? [{ key: NEXT_SEASON, name: upcoming.name, state: upcoming.line, entry: toGate }] : []),
    ...items.map((item) => ({
      key: item.key,
      name: nameOf(item.game),
      state: stateOf(item, now),
      entry: doorOf(item),
    })),
  ];
  if (games.length > 1) return { sign: { games }, enter: null };
  if (upcoming)
    return { sign: { line: upcoming.line, open: true }, enter: { ...toGate, note: `${FRONTIER} · ${upcoming.line}` } };
  if (!only) return { sign: CLOSED, enter: null };
  const door = doorOf(only);
  const title = seasonTitle(only.game);
  const note =
    only.verb === "results"
      ? title
      : rank === null
        ? `${FRONTIER} · ${title}`
        : words.launcherIslands.youAre(FRONTIER, rank);
  return { sign: { line: signLine(only, now), open: true }, enter: door && { ...door, note } };
};

export const useIslandsFacts = () => {
  const navigate = useNavigate();
  const facts = usePlayFacts();
  const { signedIn, now } = facts;
  const frontier = useFrontierIsland(facts);
  const blitz = useBlitzIsland(signedIn, now);
  const purse = usePurse();
  const [picked, choose] = useState<Island | null>(null);
  const chosen = picked ?? (frontier.sign === CLOSED && blitz.sign.open ? "blitz" : "frontier");
  const screen: IslandsFacts = {
    signs: { frontier: frontier.sign, blitz: blitz.sign, eternum: CLOSED },
    chosen,
    choose,
    enter:
      chosen === "frontier"
        ? frontier.enter
        : blitz.join && { word: words.app.enter, note: `${BLITZ} · ${blitz.sign.line}`, press: blitz.join },
    failure: usePlaceFailure(facts),
    purse,
    open: (path) => navigate(path),
  };
  return { screen, queue: blitz.queue, leaveQueue: blitz.leave };
};
