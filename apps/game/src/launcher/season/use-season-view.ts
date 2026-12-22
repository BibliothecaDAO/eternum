import { aspects, type AspectId, formatDate, orderAspect, validUnixSeconds } from "@bibliothecadao/types";
import { isSameStarknetAddress } from "@realms-world/identity";
import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { usePlayerNames } from "@/hooks/use-player-profile";
import { isGameOver } from "@/runtime/world/directory";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { paintingSources } from "@/ui/design-system/kit/paintings";
import { words } from "@/ui/design-system/kit/words";
import { seasonWinner } from "@/ui/features/frontier/board/season-pool";

import { aspectCardsOf, raceTowersOf } from "@/shell/aspect-cards";
import { openedFrom } from "@/shell/frame/opened-from";
import { entryHref } from "@/shell/game-links";
import {
  type AspectSeasonGame,
  type DirectoryGame,
  gameRefOf,
  isAspectSeason,
  useAllAspectRosters,
  useDirectory,
  useLeaderboards,
  useSettledGames,
} from "@/shell/herald";
import { ageOf } from "@/shell/play/ages";
import { usePlayerLink } from "@/shell/profile/player-route";
import {
  aspectRaceStandings,
  directoryDay,
  endedSeasons,
  seasonDayLabel,
  seasonDaysOf,
  seasonEnded,
  seasonPlayerAspect,
  seasonPlayerHome,
  seasonTitle,
  stageTriumphsOf,
} from "@/shell/season";
import { chooseSeason, seasonRealm } from "@/shell/season-pick";
import { useWallClockMinutes } from "@/shell/use-now";
import { gloryRowOf, mergeAspectRosters } from "@/shell/season-tab/glory-rows";
import { isSeasonOne } from "@/shell/season-tab/archive/season-one";
import { gameOfResults, resultsHref } from "@/shell/season-tab/results-link";
import type { PastSeasonRow, RosterRow, RosterState, SeasonView, StandingState } from "./season-screen";

import { faceOf } from "./player-face";
import { outcomeOf, useBoardOnlySeason, useFinishedSeason, useRaceResult } from "./use-season-result";

export const useSeasonView = (newsUnread: boolean, address: string | null) => {
  const [board, setBoard] = useState<AspectId | 0>(0);
  const named = useMemo(() => (address === null ? null : gameOfResults(address)), [address]);
  const current = useSeason();
  const finished = useFinishedSeason(named);
  const { season, past, failure, pending } = address === null ? current : finished;
  const roster = useRoster(season, board);
  const pastRows = usePastSeasons(past);
  const standing = useStanding(season);
  const now = useWallClockMinutes();
  const navigate = useNavigate();
  const here = useLocation();
  useReportedFailure(failure?.error);
  const result = useRaceResult(address === null ? null : season);
  const boardOnly = useBoardOnlySeason(finished.boardOnly);
  const race = season && aspectRaceStandings(season.aspect_race, season.aspect_members ?? null);

  const view = ((): SeasonView => {
    if (failure) return { state: "failed", line: failureLine("season"), retry: () => void failure.refetch() };
    if (pending) return { state: "loading" };
    if (address !== null && !season && !boardOnly) return { state: "missing" };
    if (boardOnly) return { state: "race", past: [], race: boardOnly };
    if (!season || !race) return { state: "none", past: pastRows };
    const over = isGameOver(season);
    const day = directoryDay(season, now);
    const ownAspect = seasonPlayerAspect(season);
    return {
      state: "race",
      past: pastRows,
      race: {
        gameName: ageOf("frontier").name,
        status: over
          ? seasonEnded(season)
          : [seasonTitle(season), seasonDayLabel(day.day, seasonDaysOf(season))].filter(Boolean).join(" · "),
        over,
        seeSeason:
          address === null && over && ownAspect !== null
            ? () => navigate(resultsHref(gameRefOf(season)), { state: openedFrom(here) })
            : null,
        players: season.player_count,
        newsUnread,
        outcome: address === null ? null : outcomeOf(race.winner),
        note: isSeasonOne(gameRefOf(season)) ? words.recap.seasonOneScale : null,
        result: address === null ? null : result,
        goal: race.finishHeight,
        cards: aspectCardsOf({
          byAspect: race.byAspect,
          finishHeight: race.finishHeight,
          ownAspect,
          triumphs: stageTriumphsOf(season.aspect_race),
          race: season.aspect_race,
          dayIndex: day.day !== undefined ? day.day - 1 : null,
          secondsLeft: day.secondsLeft,
        }),
        board,
        roster,
        standing,
      },
    };
  })();
  return {
    view,
    chooseBoard: setBoard,
    towers: race ? raceTowersOf(race.byAspect) : [],
    finishHeight: race?.finishHeight ?? 0,
  };
};

const useReportedFailure = (error: unknown) =>
  useEffect(() => {
    if (error) console.error("shell_read_failed", { service: "season", error });
  }, [error]);

const useSeason = () => {
  const directory = useDirectory();
  const settled = useSettledGames();
  const listed = directory.data?.games ?? [];
  const ended = endedSeasons(listed, settled.data ?? []);
  const live = chooseSeason(
    listed.filter((game) => game.status === "Live" && isAspectSeason(game)),
    true,
  );
  const failure = directory.isError ? directory : !live && settled.isError ? settled : undefined;
  const pending = directory.isPending || (!live && settled.isPending);
  const chosen = pending ? undefined : (live ?? ended.find(isAspectSeason));
  const season: AspectSeasonGame | null = isAspectSeason(chosen) ? chosen : null;
  return { season, past: pending ? [] : ended.filter((game) => game !== season), failure, pending };
};

const useRoster = (season: AspectSeasonGame | null, board: AspectId | 0): RosterState => {
  const rosters = useAllAspectRosters(season && gameRefOf(season));
  const names = usePlayerNames();
  const playerLink = usePlayerLink();
  const shown = aspects
    .map(({ id }, index) => ({ aspect: id, roster: rosters[index] }))
    .filter(({ aspect }) => board === 0 || aspect === board);
  const failed = shown.flatMap(({ roster }) => (roster?.isError ? [roster] : []));
  useReportedFailure(failed[0]?.error);
  if (failed.length > 0) return { state: "failed", retry: () => failed.forEach((roster) => void roster.refetch()) };
  const served = shown.flatMap(({ aspect, roster }) => (roster?.data ? [{ aspect, roster: roster.data }] : []));
  if (!season || served.length < shown.length) return { state: "loading" };
  const ownHome = seasonRealm(season)?.entity_id.toString() ?? null;
  const { total, rows } = mergeAspectRosters(served);
  return {
    state: "ready",
    ...boardWords(board, total, seasonPlayerAspect(season)),
    rows: rows.map(({ aspect, rank, member }): RosterRow => {
      const { glory, ...row } = gloryRowOf(rank, member, member.entity_id === ownHome);
      return {
        ...row,
        aspect,
        figures: [{ icon: "victory", value: glory, label: words.aspectPage.glory }],
        face: faceOf(names, member.owner),
        open: playerLink(member.owner),
      };
    }),
  };
};

const boardWords = (board: AspectId | 0, total: number, ownAspect: AspectId | null) => {
  if (board === 0) return { heading: words.season.globalRoster(total), empty: words.season.boardEmpty };
  const name = aspects.find(({ id }) => id === board)!.name;
  return {
    heading: board === ownAspect ? words.season.aspectRoster(total) : words.season.aspectPlayers(name, total),
    empty: words.season.aspectRosterEmpty(name),
  };
};

const useStanding = (season: AspectSeasonGame | null): StandingState | null => {
  const navigate = useNavigate();
  const { name, order, aspect } = seasonPlayerHome(season);
  if (!season || !name || aspect === null) return null;
  const { finishHeight, byAspect } = aspectRaceStandings(season.aspect_race, season.aspect_members ?? null);
  const { height } = byAspect[aspect];
  return {
    name,
    aspect,
    order: order && { orderId: order.orderId, orderName: order.orderName },
    height,
    finishHeight,
    enter: season.status === "Live" ? () => navigate(entryHref(season)) : null,
  };
};

const usePastSeasons = (past: readonly DirectoryGame[]): PastSeasonRow[] => {
  const boards = useLeaderboards(past);
  const names = usePlayerNames();
  const navigate = useNavigate();
  const here = useLocation();
  return past.map((season, index) => ({
    key: `${season.chainId}:${season.game_id}`,
    title: seasonTitle(season),
    detail:
      validUnixSeconds(season.clock.end_at) !== null
        ? `${words.play.ended} ${formatDate(season.clock.end_at)}`
        : undefined,
    picture: paintingSources(ageOf("frontier").painting).src,
    winner: isAspectSeason(season) ? winningAspect(season) : winningPlayer(boards[index]?.data, names),
    open: () => navigate(resultsHref(gameRefOf(season)), { state: openedFrom(here) }),
  }));
};

const winningAspect = (season: AspectSeasonGame): PastSeasonRow["winner"] => {
  const { winner } = aspectRaceStandings(season.aspect_race, season.aspect_members ?? null);
  return winner ? { name: winner.name, aspect: winner.id, medal: false } : null;
};

const winningPlayer = (
  board: ReturnType<typeof useLeaderboards>[number]["data"],
  names: ReturnType<typeof usePlayerNames>,
): PastSeasonRow["winner"] => {
  const winner = board && seasonWinner(board);
  if (!winner) return null;
  if (typeof winner === "string") return { name: words.prizeUnheld[winner], aspect: null, medal: true };
  const entry = board.entries.find(({ address }) => isSameStarknetAddress(address, winner.address));
  return { name: names.text(winner.address), aspect: entry ? orderAspect(entry.order) : null, medal: true };
};
