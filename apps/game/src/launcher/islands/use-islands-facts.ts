import { sharedWords } from "@bibliothecadao/types";
import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { primeGameEntry } from "@/game-entry-preload";
import { isGameLive } from "@/runtime/world/directory";
import { entryHref } from "@/shell/game-links";
import { gameRefOf } from "@/shell/herald";
import type { PlayItem } from "@/shell/play/play-board";
import { type PlayFacts, usePlayFacts } from "@/shell/play/play-facts";
import { directoryDay, seasonDayLabel, seasonDaysOf, seasonEnded, seasonTitle } from "@/shell/season";
import { resultsHref } from "@/shell/season-tab/results-link";
import { useRequestSignIn } from "@/shell/sign-in/connect";
import type { Island } from "@/three/launcher/island-ports";
import { countdownLine } from "@/ui/design-system/kit/clock-chip";
import { words } from "@/ui/design-system/kit/words";

import { usePlaceFailure } from "../place-failure";
import { NEXT_SEASON_PATH } from "../places-route";
import { useRaceRank } from "../race-rank";
import { usePurse } from "../use-purse";
import type { IslandSign, IslandsFacts } from "./islands-screen";
import { useBlitzIsland } from "./use-blitz-island";

const { frontier: FRONTIER, blitz: BLITZ } = sharedWords.gameModeNames;
const CLOSED: IslandSign = { line: words.launcherIslands.notOpenYet, open: false };

const frontierLine = ({ game, verb }: PlayItem, now: number): string => {
  if (verb === "results") return seasonEnded(game);
  if (!isGameLive(game)) return countdownLine("starts", game.clock.start_main_at, now);
  return seasonDayLabel(directoryDay(game, now).day, seasonDaysOf(game)) ?? seasonTitle(game);
};

const useFrontierEntry = (item: PlayItem | null, signedIn: boolean): IslandsFacts["enter"] => {
  const navigate = useNavigate();
  const requestSignIn = useRequestSignIn();
  const rank = useRaceRank(signedIn && item && item.verb !== "results" ? item.game : null);
  if (!item || item.verb === null) return null;
  const { game, verb } = item;
  if (verb === "results")
    return {
      word: words.app.results,
      note: seasonTitle(game),
      press: () => navigate(resultsHref(gameRefOf(game))),
    };
  if (!isGameLive(game)) return null;
  return {
    word: words.app.enter,
    note: rank === null ? `${FRONTIER} · ${seasonTitle(game)}` : words.launcherIslands.youAre(FRONTIER, rank),
    href: signedIn ? entryHref(game) : undefined,
    press: () => {
      primeGameEntry();
      if (signedIn) navigate(entryHref(game));
      else requestSignIn(entryHref(game));
    },
  };
};

const usePreseason = ({ opening, board, now }: PlayFacts) => {
  const navigate = useNavigate();
  if (!opening || !board || (board.lead && board.lead.verb !== "results")) return null;
  const line = countdownLine("starts", opening.startsAt, now);
  return {
    sign: { line, open: true },
    enter: { word: words.app.enter, note: `${FRONTIER} · ${line}`, press: () => navigate(NEXT_SEASON_PATH) },
  };
};

const useFrontierGames = (items: readonly PlayItem[]) => {
  const [picked, pick] = useState<string | null>(null);
  const item = items.find(({ key }) => key === picked) ?? items[0] ?? null;
  if (!item || items.length === 1) return { item, games: null };
  const games: NonNullable<IslandsFacts["games"]> = {
    choices: items.map(({ key, game }) => ({ key, label: seasonTitle(game) })),
    chosen: item.key,
    choose: pick,
  };
  return { item, games };
};

export const useIslandsFacts = () => {
  const navigate = useNavigate();
  const requestSignIn = useRequestSignIn();
  const facts = usePlayFacts();
  const { board, signedIn, now } = facts;
  const preseason = usePreseason(facts);
  const { item, games } = useFrontierGames(
    board ? [board.lead, ...board.rehearsals].filter((each) => each !== null) : [],
  );
  const frontier = useFrontierEntry(item, signedIn);
  const blitz = useBlitzIsland(signedIn, now);
  const purse = usePurse();
  const [picked, choose] = useState<Island | null>(null);
  const signs: IslandsFacts["signs"] = {
    frontier: preseason ? preseason.sign : item ? { line: frontierLine(item, now), open: true } : CLOSED,
    blitz: blitz.sign,
    eternum: CLOSED,
  };
  const chosen = picked ?? (preseason || item || !blitz.sign.open ? "frontier" : "blitz");
  const joinBlitz = signedIn ? blitz.join : () => requestSignIn();
  const screen: IslandsFacts = {
    signs,
    chosen,
    choose,
    games: chosen === "frontier" && !preseason ? games : null,
    enter:
      chosen === "frontier"
        ? (preseason?.enter ?? frontier)
        : joinBlitz && { word: words.app.enter, note: `${BLITZ} · ${blitz.sign.line}`, press: joinBlitz },
    results: chosen === "frontier" && preseason && item?.verb === "results" ? frontier : null,
    failure: usePlaceFailure(facts),
    purse,
    open: (path) => navigate(path),
  };
  return { screen, queue: blitz.queue, leaveQueue: blitz.leave };
};
