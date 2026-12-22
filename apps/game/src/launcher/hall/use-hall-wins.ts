import { formatAmount, formatOrdinal, sharedWords } from "@bibliothecadao/types";

import { gameRefOf, useLeaderboards, useRecentResults } from "@/shell/herald";
import { ageOf } from "@/shell/play/ages";
import { ageOfGame, gameTitle } from "@/shell/season-tab/history-row";
import { resultsHref } from "@/shell/season-tab/results-link";
import { useWallClockSeconds } from "@/shell/use-now";
import { clockLine } from "@/ui/design-system/kit/clock-chip";
import { findOwnEntry, wholeLords } from "@/ui/features/frontier/board/standings";

import { useReportedFailure } from "../windows/service-failure";

const SHOWN = 8;
const PODIUM = 3;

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

export const useHallWins = (account: string): HallWinsView => {
  const history = useRecentResults(SHOWN, account);
  const games = history.data?.games ?? [];
  const boards = useLeaderboards(games);
  const now = useWallClockSeconds();
  useReportedFailure("results", history.error);
  if (history.isError) return { state: "failed", retry: () => void history.refetch() };
  if (history.isPending) return { state: "loading" };
  if (games.length === 0) return { state: "none" };
  const wins = games.map((game, index): HallWin => {
    const entries = boards[index]?.data?.entries;
    const own = entries && findOwnEntry(entries, account);
    const lords = own ? wholeLords(own.rewards.lords) : 0;
    return {
      key: `${game.chainId}:${game.game_id}`,
      title: gameTitle(game),
      ended: clockLine(null, game.clock.end_at, now),
      painting: ageOf(ageOfGame(game)).painting,
      place: own ? formatOrdinal(own.rank) : sharedWords.unknown,
      isPodium: own !== undefined && own.rank <= PODIUM,
      lords: lords > 0 ? formatAmount(lords) : null,
      href: resultsHref(gameRefOf(game)),
    };
  });
  return { state: "played", wins };
};
