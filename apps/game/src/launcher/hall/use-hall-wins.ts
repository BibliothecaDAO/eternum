import { formatAmount, formatOrdinal, sharedWords } from "@bibliothecadao/types";

import { useQuery } from "@tanstack/react-query";

import { seasonZeroPlayerQuery } from "@/services/identity/season-zero-player";
import { type DirectoryGame, gameRefOf, useLeaderboards, useRecentResults, useSeasonOne } from "@/shell/herald";
import { ageOf } from "@/shell/play/ages";
import { SEASON_ZERO, seasonZeroStanding } from "@/shell/season-tab/archive/archive";
import { isSeasonOne, seasonOneLords, seasonOneRoster } from "@/shell/season-tab/archive/season-one";
import { seasonPlayerAspect } from "@/shell/season";
import { seasonRealm } from "@/shell/season-pick";
import { ageOfGame, gameTitle } from "@/shell/season-tab/game-title";
import { resultsHref } from "@/shell/season-tab/results-link";
import { useWallClockSeconds } from "@/shell/use-now";
import { clockLine } from "@/ui/design-system/kit/clock-line";
import { findOwnEntry, wholeLords } from "@/ui/features/frontier/board/standings";

import { onPodium, PODIUM, useBlitzStandingsOf } from "../victory/blitz-standings";
import { useReportedFailure } from "../windows/service-failure";

const NEWEST_SHOWN = 8;
const SEASONS_KEPT = 50;
const isTopRank = (rank: number): boolean => rank <= PODIUM;

export interface HallWin {
  key: string;
  title: string;
  ended: string;
  painting: ReturnType<typeof ageOf>["painting"];
  place: string;
  isPodium: boolean;
  lords: string | null;
  href: string;
}

export type HallWinsView =
  | { state: "loading" }
  | { state: "none" }
  | { state: "failed"; retry: () => void }
  | { state: "played"; wins: readonly HallWin[] };

const newestFirst = (games: readonly DirectoryGame[]): DirectoryGame[] =>
  games.toSorted((left, right) => right.clock.end_at - left.clock.end_at);

const withEverySeason = (
  newest: readonly DirectoryGame[],
  seasons: readonly DirectoryGame[],
): readonly DirectoryGame[] => {
  const keyOf = ({ chainId, game_id }: DirectoryGame) => `${chainId}:${game_id}`;
  return newestFirst([...new Map([...newest, ...seasons].map((game) => [keyOf(game), game])).values()]);
};

const withSavedSeason = (games: readonly DirectoryGame[], saved: DirectoryGame): DirectoryGame[] =>
  seasonRealm(saved) === null
    ? [...games]
    : newestFirst([...games.filter((game) => !isSeasonOne(gameRefOf(game))), saved]);

const useSeasonZeroWin = (realmsId: string | null) => {
  const read = useQuery({ ...seasonZeroPlayerQuery(realmsId ?? ""), enabled: realmsId !== null });
  const row = read.data?.own ?? null;
  return { ...read, standing: row === null ? null : seasonZeroStanding(row) };
};

const seasonZeroResultOf = (standing: ReturnType<typeof seasonZeroStanding> | null) =>
  standing && {
    rank: standing.rank,
    lords: wholeLords(standing.lords),
    isPodium: standing.rank !== null && isTopRank(standing.rank),
  };

const seasonOneResultOf = (game: DirectoryGame) => {
  const home = isSeasonOne(gameRefOf(game)) ? seasonRealm(game) : null;
  const aspect = home && seasonPlayerAspect(game);
  if (!home || !aspect) return undefined;
  const member = seasonOneRoster(aspect).find(({ entity_id }) => entity_id === String(home.entity_id));
  return member && { rank: member.rank, lords: seasonOneLords(home.entity_id), isPodium: isTopRank(member.rank) };
};

export const useHallWins = (account: string, ownRealmsId: string | null): HallWinsView => {
  const newest = useRecentResults(NEWEST_SHOWN, account);
  const seasons = useRecentResults(SEASONS_KEPT, account, true, "frontier");
  const seasonOne = useSeasonOne();
  const onShards = withEverySeason(newest.data?.games ?? [], seasons.data?.games ?? []);
  const zero = useSeasonZeroWin(ownRealmsId);
  const saved = ownRealmsId === null ? onShards : withSavedSeason(onShards, seasonOne);
  const games = zero.standing ? newestFirst([...saved, SEASON_ZERO]) : saved;
  const boards = useLeaderboards(games);
  const blitzBoards = useBlitzStandingsOf(games);
  const now = useWallClockSeconds();
  const failed = [newest, seasons, zero].filter(({ isError }) => isError);
  useReportedFailure("results", newest.error ?? seasons.error ?? zero.error);
  if (failed.length > 0) return { state: "failed", retry: () => failed.forEach((read) => void read.refetch()) };
  if (newest.isPending || seasons.isPending) return { state: "loading" };
  if (games.length === 0) return { state: ownRealmsId !== null && zero.isPending ? "loading" : "none" };
  const wins = games.map((game, index): HallWin => {
    const entries = boards[index]?.data?.entries;
    const entry = entries && findOwnEntry(entries, account);
    const blitz = blitzBoards[index]?.data?.find(({ player }) => player === BigInt(account));
    const result =
      (game === SEASON_ZERO ? seasonZeroResultOf(zero.standing) : null) ??
      seasonOneResultOf(game) ??
      (entry && { rank: entry.rank, lords: wholeLords(entry.rewards.lords), isPodium: isTopRank(entry.rank) }) ??
      (blitz && { rank: blitz.place, lords: 0, isPodium: onPodium(blitz) });
    return {
      key: `${game.chainId}:${game.game_id}`,
      title: gameTitle(game),
      ended: clockLine(null, game.clock.end_at, now),
      painting: ageOf(ageOfGame(game)).painting,
      place: result && result.rank !== null ? formatOrdinal(result.rank) : sharedWords.unknown,
      isPodium: result?.isPodium ?? false,
      lords: result && result.lords > 0 ? formatAmount(result.lords) : null,
      href: resultsHref(gameRefOf(game)),
    };
  });
  return { state: "played", wins };
};
