import { formatAmount, formatOrdinal, sharedWords } from "@bibliothecadao/types";

import { type DirectoryGame, gameRefOf, useLeaderboards, useRecentResults, useSeasonOne } from "@/shell/herald";
import { ageOf } from "@/shell/play/ages";
import { isSeasonOne, seasonOneLords, seasonOneRoster } from "@/shell/season-tab/archive/season-one";
import { seasonPlayerAspect } from "@/shell/season";
import { seasonRealm } from "@/shell/season-pick";
import { ageOfGame, gameTitle } from "@/shell/season-tab/game-title";
import { resultsHref } from "@/shell/season-tab/results-link";
import { useWallClockSeconds } from "@/shell/use-now";
import { clockLine } from "@/ui/design-system/kit/clock-chip";
import { findOwnEntry, wholeLords } from "@/ui/features/frontier/board/standings";

import { onPodium, PODIUM, useBlitzStandingsOf } from "../victory/blitz-standings";
import { useReportedFailure } from "../windows/service-failure";

const SHOWN = 8;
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

const withSavedSeason = (games: readonly DirectoryGame[], saved: DirectoryGame): DirectoryGame[] =>
  seasonRealm(saved) === null
    ? [...games]
    : [...games.filter((game) => !isSeasonOne(gameRefOf(game))), saved].toSorted(
        (left, right) => right.clock.end_at - left.clock.end_at,
      );

const savedResultOf = (game: DirectoryGame) => {
  const home = isSeasonOne(gameRefOf(game)) ? seasonRealm(game) : null;
  const aspect = home && seasonPlayerAspect(game);
  if (!home || !aspect) return undefined;
  const member = seasonOneRoster(aspect).find(({ entity_id }) => entity_id === String(home.entity_id));
  return member && { rank: member.rank, lords: seasonOneLords(home.entity_id), isPodium: isTopRank(member.rank) };
};

export const useHallWins = (account: string, own: boolean): HallWinsView => {
  const history = useRecentResults(SHOWN, account);
  const seasonOne = useSeasonOne();
  const onShards = history.data?.games ?? [];
  const games = own ? withSavedSeason(onShards, seasonOne) : onShards;
  const boards = useLeaderboards(games);
  const blitzBoards = useBlitzStandingsOf(games);
  const now = useWallClockSeconds();
  useReportedFailure("results", history.error);
  if (history.isError) return { state: "failed", retry: () => void history.refetch() };
  if (history.isPending) return { state: "loading" };
  if (games.length === 0) return { state: "none" };
  const wins = games.map((game, index): HallWin => {
    const entries = boards[index]?.data?.entries;
    const entry = entries && findOwnEntry(entries, account);
    const blitz = blitzBoards[index]?.data?.find(({ player }) => player === BigInt(account));
    const result =
      savedResultOf(game) ??
      (entry && { rank: entry.rank, lords: wholeLords(entry.rewards.lords), isPodium: isTopRank(entry.rank) }) ??
      (blitz && { rank: blitz.place, lords: 0, isPodium: onPodium(blitz) });
    return {
      key: `${game.chainId}:${game.game_id}`,
      title: gameTitle(game),
      ended: clockLine(null, game.clock.end_at, now),
      painting: ageOf(ageOfGame(game)).painting,
      place: result ? formatOrdinal(result.rank) : sharedWords.unknown,
      isPodium: result?.isPodium ?? false,
      lords: result && result.lords > 0 ? formatAmount(result.lords) : null,
      href: resultsHref(gameRefOf(game)),
    };
  });
  return { state: "played", wins };
};
