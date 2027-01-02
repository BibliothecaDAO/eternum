import { type AspectId, aspectName, aspects, formatCount } from "@bibliothecadao/types";
import { useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import { usePlayerNames } from "@/hooks/use-player-profile";
import { isGameOver } from "@/runtime/world/directory";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { words } from "@/ui/design-system/kit/words";
import { seasonWinner } from "@/ui/features/frontier/board/season-pool";

import { aspectCardsOf, raceTowersOf } from "@/shell/aspect-cards";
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
import { usePlayerLink } from "@/shell/profile/player-route";
import {
  aspectRaceStandings,
  directoryDay,
  endedOn,
  endedSeasons,
  isDayTurning,
  seasonDayLabel,
  seasonDaysOf,
  seasonEnded,
  seasonPlayerAspect,
  seasonTitle,
} from "@/shell/season";
import { chooseSeason, seasonRealm } from "@/shell/season-pick";
import { useWallClockMinutes } from "@/shell/use-now";
import { raceClock } from "@/shell/season-tab/race-pace";
import { gloryRowOf, mergeAspectRosters } from "@/shell/season-tab/glory-rows";
import { isSeasonOne, seasonOneLords, seasonOnePaid } from "@/shell/season-tab/archive/season-one";
import { aspectMeaning } from "@/ui/design-system/icon-meaning";
import { gameOfResults, resultsHref } from "@/shell/season-tab/results-link";
import { boardLeftOpen, leaveBoardOpen } from "./board-left-open";
import { emptyBoardWords } from "./race-parts";
import type { PastSeasonRow, RosterRow, RosterState, SeasonEnd, SeasonView } from "./season-screen";

import { useReportedFailure } from "../windows/service-failure";
import { faceOf } from "./player-face";
import {
  BEST_PLAYERS,
  outcomeOf,
  prizeText,
  useBoardOnlySeason,
  useFinishedSeason,
  useRaceResult,
} from "./use-season-result";

export const useSeasonView = (address: string | null) => {
  const { board, stands, chooseBoard } = useBoard();
  const named = useMemo(() => (address === null ? null : gameOfResults(address)), [address]);
  const current = useSeason();
  const finished = useFinishedSeason(named);
  const { season, past, failure, pending } = address === null ? current : finished;
  const roster = useRoster(season, board);
  const everyone = useRoster(season, 0);
  const pastRows = usePastSeasons(past);
  const now = useWallClockMinutes();
  useReportedFailure("season", failure?.error);
  const result = useRaceResult(season && isGameOver(season) && seasonPlayerAspect(season) !== null ? season : null);
  const boardOnly = useBoardOnlySeason(finished.boardOnly);
  const race = season && aspectRaceStandings(season.aspect_race, season.aspect_members ?? null);

  const over = season !== null && isGameOver(season);
  const ownAspect = season && seasonPlayerAspect(season);
  const towers = race ? raceTowersOf(race.byAspect, { running: !over, ownAspect }) : [];

  const view = ((): SeasonView => {
    if (failure) return { state: "failed", line: failureLine("season"), retry: () => void failure.refetch() };
    if (boardOnly)
      return {
        state: "race",
        past: [],
        race: { ...boardOnly, stands, roster: leftOpen(boardOnly.roster, stands.left) },
      };
    if (pending || !season || !race) return { state: "loading" };
    const day = directoryDay(season, now);
    return {
      state: "race",
      past: pastRows,
      race: {
        title: seasonTitle(season),
        clock: raceClock(season.clock, now, over, season.clock_scale),
        day: seasonDayLabel(day.day, seasonDaysOf(season)) ?? "",
        status: over
          ? seasonEnded(season)
          : [seasonTitle(season), seasonDayLabel(day.day, seasonDaysOf(season))].filter(Boolean).join(" · "),
        over,
        begins: !over && towers.every(({ height }) => height === 0),
        outcome: over ? outcomeOf(race.winner, seasonTitle(season)) : null,
        ended: endedOn(season),
        end: over ? endOf(season, race, everyone) : undefined,
        result,
        cards: aspectCardsOf({
          byAspect: race.byAspect,
          finishHeight: race.finishHeight,
          ownAspect,
          race: season.aspect_race,
          dayTurning: isDayTurning(season, now),
        }),
        board,
        roster: leftOpen(roster, stands.left),
        stands,
      },
    };
  })();
  return {
    season,
    view,
    chooseBoard,
    towers,
    ownAspect,
    finishHeight: race?.finishHeight ?? 0,
    currentTitle: currentTitleBeside(address, current.season),
  };
};

const endOf = (
  season: AspectSeasonGame,
  { standings, winner }: Pick<ReturnType<typeof aspectRaceStandings>, "standings" | "winner">,
  everyone: RosterState,
): SeasonEnd => {
  const [first, second] = standings.toSorted((one, other) => other.height - one.height);
  const paidIn = isSeasonOne(gameRefOf(season)) ? seasonOnePaid : null;
  const whole = paidIn?.();
  return {
    ahead:
      winner !== null && first && second && first.height > second.height
        ? words.seasonBoard.progressAhead(first.height - second.height, aspectName(second.id))
        : null,
    best: everyone.state === "ready" ? everyone.rows.slice(0, BEST_PLAYERS) : [],
    ranked: words.seasonBoard.byGlory(formatCount(season.player_count, words.count.player)),
    paid:
      paidIn && whole
        ? {
            ...whole,
            parts: aspects
              .map(({ id, name }) => ({ id, name, ...paidIn(id) }))
              .toSorted((one, other) => other.lords - one.lords)
              .map(({ id, name, lords, players }) => ({
                key: name,
                icon: aspectMeaning(id),
                title: name,
                detail: words.seasonBoard.paidTo(formatCount(players, words.count.player)),
                lords,
              })),
          }
        : null,
    stood: [],
  };
};

const currentTitleBeside = (address: string | null, current: AspectSeasonGame | null): string | null => {
  if (address === null || !current || resultsHref(gameRefOf(current)).endsWith(`/${address}`)) return null;
  return seasonTitle(current);
};

const useBoard = () => {
  const [{ board, at }, setStanding] = useState(() => boardLeftOpen() ?? { board: 0 as AspectId | 0, at: 0 });
  const offset = useRef(at);
  const chooseBoard = (chosen: AspectId | 0) => {
    offset.current = 0;
    setStanding({ board: chosen, at: 0 });
  };
  const stands = {
    at,
    moved: (to: number) => {
      offset.current = to;
    },
    left: () => leaveBoardOpen({ board, at: offset.current }),
  };
  return { board, stands, chooseBoard };
};

const leftOpen = (roster: RosterState, leave: () => void): RosterState =>
  roster.state !== "ready"
    ? roster
    : {
        ...roster,
        rows: roster.rows.map(({ open, ...row }) => ({
          ...row,
          open:
            open &&
            (() => {
              leave();
              open();
            }),
        })),
      };

const isUnread = ({ isError, data }: { isError: boolean; data: unknown }): boolean => isError && data === undefined;

const useSeason = () => {
  const directory = useDirectory();
  const settled = useSettledGames();
  const listed = directory.data?.games ?? [];
  const ended = endedSeasons(listed, settled.data ?? []);
  const live = chooseSeason(
    listed.filter((game) => game.status === "Live" && isAspectSeason(game)),
    true,
  );
  const failure = isUnread(directory) ? directory : !live && isUnread(settled) ? settled : undefined;
  const pending = directory.isPending || (!live && settled.isPending);
  const chosen = pending ? undefined : (live ?? ended.find(isAspectSeason));
  const season: AspectSeasonGame | null = isAspectSeason(chosen) ? chosen : null;
  return { season, past: pending ? [] : ended.filter((game) => game !== season), failure, pending };
};

const useRoster = (season: AspectSeasonGame | null, board: AspectId | 0): RosterState => {
  const rosters = useAllAspectRosters(season && gameRefOf(season));
  const names = usePlayerNames();
  const playerLink = usePlayerLink(season && gameRefOf(season));
  const shown = aspects
    .map(({ id }, index) => ({ aspect: id, roster: rosters[index] }))
    .filter(({ aspect }) => board === 0 || aspect === board);
  const failed = shown.flatMap(({ roster }) => (roster && isUnread(roster) ? [roster] : []));
  useReportedFailure("season", failed[0]?.error);
  if (failed.length > 0) return { state: "failed", retry: () => failed.forEach((roster) => void roster.refetch()) };
  const served = shown.flatMap(({ aspect, roster }) => (roster?.data ? [{ aspect, roster: roster.data }] : []));
  if (!season || served.length < shown.length) return { state: "loading" };
  const ownHome = seasonRealm(season)?.entity_id.toString() ?? null;
  const { total, rows } = mergeAspectRosters(served);
  return {
    state: "ready",
    players: total,
    empty: emptyBoardWords(board),
    rows: rows.map(({ aspect, rank, member }): RosterRow => {
      const { glory, ...row } = gloryRowOf(rank, member, member.entity_id === ownHome);
      const openPlayer = playerLink(member.owner);
      return {
        ...row,
        aspect,
        figure: { value: glory, label: words.aspectPage.glory },
        prize: isSeasonOne(gameRefOf(season)) ? prizeText(seasonOneLords(Number(member.entity_id))) : undefined,
        face: faceOf(names, member.owner),
        open: openPlayer,
      };
    }),
  };
};

const usePastSeasons = (past: readonly DirectoryGame[]): PastSeasonRow[] => {
  const boards = useLeaderboards(past);
  const names = usePlayerNames();
  const navigate = useNavigate();
  return past.map((season, index) => ({
    key: `${season.chainId}:${season.game_id}`,
    title: seasonTitle(season),
    detail: endedOn(season),
    winner: isAspectSeason(season) ? winningAspect(season) : winningPlayer(boards[index]?.data, names),
    open: () => navigate(resultsHref(gameRefOf(season))),
  }));
};

const winningAspect = (season: AspectSeasonGame): PastSeasonRow["winner"] => {
  const { winner } = aspectRaceStandings(season.aspect_race, season.aspect_members ?? null);
  return winner ? { line: words.aspectPage.won(winner.name), aspect: winner.id } : null;
};

const winningPlayer = (
  board: ReturnType<typeof useLeaderboards>[number]["data"],
  names: ReturnType<typeof usePlayerNames>,
): PastSeasonRow["winner"] => {
  const winner = board && seasonWinner(board);
  if (!winner) return null;
  if (typeof winner === "string") return { line: words.prizeUnheld[winner], aspect: null };
  return { line: words.aspectPage.won(names.text(winner.address)), aspect: null };
};
