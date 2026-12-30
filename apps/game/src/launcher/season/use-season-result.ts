import type { HeraldFrontierLeaderboard, HeraldFrontierLeaderboardEntry } from "@bibliothecadao/eternum/game-sync";
import {
  aspectName,
  catalogOrder,
  formatAmount,
  formatCount,
  formatExact,
  formatOrdinal,
  formatShort,
  layerName,
  orderAspect,
  sharedWords,
  type AspectId,
} from "@bibliothecadao/types";

import { usePlayerNames } from "@/hooks/use-player-profile";
import {
  type AspectSeasonGame,
  type DirectoryGame,
  gameRefOf,
  isAspectSeason,
  useLeaderboard,
  useRealmsPlayer,
} from "@/shell/herald";
import { usePlayerLink } from "@/shell/profile/player-route";
import { aspectRaceStandings, endedOn, seasonEnded, seasonPlayerHome, seasonTitle } from "@/shell/season";
import { archivedSeason } from "@/shell/season-tab/archive/archive";
import { useFinishedGame } from "@/shell/season-tab/finished-game";
import { deedsOf, hasDeeds, type RaceHome, useRaceHome } from "@/shell/season-tab/race-home";
import { shareLine } from "@/shell/season-tab/results-link";
import { words } from "@/ui/design-system/kit/words";
import { seasonPrizeOf, seasonWinner } from "@/ui/features/frontier/board/season-pool";
import { earnedResource, findOwnEntry, wholeLords } from "@/ui/features/frontier/board/standings";

import { shareResults } from "../share-results";
import { useReportedFailure } from "../windows/service-failure";
import { faceOf } from "./player-face";
import type { ResultFigure, ResultState, RosterRow, RosterState, SeasonEnd, SeasonRace } from "./season-screen";

export const useFinishedSeason = (ref: Parameters<typeof useFinishedGame>[0]) => {
  const game = useFinishedGame(ref);
  const frontier = game?.mode === "frontier" ? game : null;
  const season: AspectSeasonGame | null = isAspectSeason(frontier) ? frontier : null;
  return {
    season,
    boardOnly: frontier !== null && season === null ? frontier : null,
    past: [],
    failure: undefined,
    pending: game === undefined,
  };
};

export const outcomeOf = (winner: { id: AspectId; name: string } | null, season: string): SeasonRace["outcome"] =>
  winner
    ? { line: words.seasonBoard.wonSeason(winner.name, season), aspect: winner.id }
    : { line: words.aspectPage.noFinisher, aspect: null };

export const useRaceResult = (season: AspectSeasonGame | null): ResultState | null => {
  const read = useRaceHome(season);
  useReportedFailure("results", read.state === "failed" ? read.error : null);
  if (!season || read.state === "none") return null;
  if (read.state === "reading") return { state: "loading" };
  if (read.state === "failed") return { state: "failed", retry: read.retry };
  return hasDeeds(read.home) ? raceResultOf(season, read.home) : null;
};

const raceResultOf = (season: AspectSeasonGame, home: RaceHome): ResultState => {
  const { order } = seasonPlayerHome(season);
  const { winner } = aspectRaceStandings(season.aspect_race, season.aspect_members ?? null);
  const field = words.recap.ofAspectRealms(formatAmount(home.members), aspectName(home.aspect));
  const title = seasonTitle(season);
  const line = home.glory > 0 ? shareLine(title, home.rank, field) : `${title} · ${outcomeOf(winner, title)!.line}`;
  return {
    state: "read",
    aspect: home.aspect,
    order: order && { orderId: order.orderId, orderName: order.orderName },
    place: home.glory > 0 ? { value: formatOrdinal(home.rank), label: field } : null,
    figures: [
      ...(home.glory > 0
        ? [{ icon: "crown" as const, value: formatAmount(home.glory), label: words.aspectPage.glory }]
        : []),
      ...lordsFigure(home.lords),
    ],
    deeds: [
      ...(home.sites.total > 0
        ? [{ icon: "flag" as const, value: formatExact(home.sites.total), label: words.result.sitesCleared }]
        : []),
      ...deedsOf(home),
    ],
    share: () => shareResults(gameRefOf(season), line),
  };
};

const lordsFigure = (lords: number): ResultFigure[] =>
  lords > 0 ? [{ icon: "lords", value: formatExact(lords), label: sharedWords.lords }] : [];

export const useBoardOnlySeason = (season: DirectoryGame | null): SeasonRace | null => {
  const board = useLeaderboard(season);
  useReportedFailure("season", board.error);
  const { data: viewer } = useRealmsPlayer();
  const names = usePlayerNames();
  const playerLink = usePlayerLink(season && gameRefOf(season));
  if (!season) return null;
  const entries = board.data?.entries ?? [];
  const own = findOwnEntry(entries, viewer ?? null);
  const winner = board.data && seasonWinner(board.data);
  const wonBy = winner && typeof winner === "object" ? winner.address : null;
  const rowOf =
    (standings: HeraldFrontierLeaderboard) =>
    (entry: HeraldFrontierLeaderboardEntry): RosterRow => ({
      key: entry.structure_id,
      rank: entry.rank,
      aspect: orderAspect(entry.order),
      owner: entry.address,
      gloryRank: undefined,
      own: entry === own,
      figure: { icon: "flag", value: formatExact(entry.sites_cleared.total), label: words.result.sitesCleared },
      prize: prizeText(standings.prize && seasonPrizeOf(standings, entry.address)),
      face: faceOf(names, entry.address),
      open: playerLink(entry.address),
    });
  return {
    title: seasonTitle(season),
    day: "",
    status: seasonEnded(season),
    over: true,
    begins: false,
    outcome:
      wonBy !== null
        ? {
            line: (archivedSeason(gameRefOf(season))?.name ? words.seasonBoard.wonThe : words.seasonBoard.wonSeason)(
              names.text(wonBy),
              seasonTitle(season),
            ),
            aspect: null,
          }
        : null,
    ended: endedOn(season),
    end: board.data ? boardEndOf(board.data, names, wonBy) : undefined,
    cards: [],
    board: 0,
    roster: boardRoster(board, rowOf),
    result: board.data && own ? boardResultOf(season, board.data, own) : null,
  };
};

export const BEST_PLAYERS = 3;

const boardEndOf = (
  board: HeraldFrontierLeaderboard,
  names: ReturnType<typeof usePlayerNames>,
  winner: string | null,
): SeasonEnd => {
  const best = board.entries.slice(0, BEST_PLAYERS);
  const sitesOf = (entry: HeraldFrontierLeaderboardEntry | undefined) => entry?.sites_cleared.total ?? 0;
  const lead = sitesOf(best[0]) - sitesOf(best[1]);
  const awards = board.prize?.awards ?? [];
  return {
    ahead: best[1] && best[0]?.address === winner && lead > 0 ? words.seasonBoard.sitesAhead(lead) : null,
    best: [],
    ranked: words.seasonBoard.bySites(formatCount(board.entries.length, words.count.player)),
    paid:
      awards.length > 0
        ? {
            lords: awards.reduce((sum, { lords }) => sum + Number(lords), 0),
            players: awards.length,
            parts: awards.map(({ rank, address, lords }) => ({
              key: address,
              icon: "crown",
              title: names.text(address),
              detail: formatOrdinal(rank),
              lords: Number(lords),
            })),
          }
        : null,
    stood: best.map((entry, index) => ({
      key: index + 1,
      name: names.text(entry.address),
      sites: sitesOf(entry),
      share: sitesOf(entry) / Math.max(1, sitesOf(best[0])),
    })),
  };
};

const boardRoster = (
  board: ReturnType<typeof useLeaderboard>,
  rowOf: (standings: HeraldFrontierLeaderboard) => (entry: HeraldFrontierLeaderboardEntry) => RosterRow,
): RosterState => {
  if (board.isError && !board.data) return { state: "failed", retry: () => void board.refetch() };
  if (!board.data) return { state: "loading" };
  return {
    state: "ready",
    players: board.data.entries.length,
    empty: words.season.boardEmpty,
    rows: board.data.entries.map(rowOf(board.data)),
  };
};

const orderOf = ({ order }: HeraldFrontierLeaderboardEntry) => {
  const { orderId, orderName } = catalogOrder(order);
  return { orderId, orderName };
};

export const prizeText = (prize: number | null | undefined): string | undefined =>
  prize ? `${formatExact(prize)} ${sharedWords.lords}` : undefined;

const boardResultOf = (
  season: DirectoryGame,
  board: HeraldFrontierLeaderboard,
  own: HeraldFrontierLeaderboardEntry,
): ResultState => {
  const field = words.recap.ofRealms(formatAmount(board.entries.length));
  const { lords, essence, labor } = own.rewards;
  const prize = prizeText(seasonPrizeOf(board, own.address));
  const earned = [
    { icon: "flag", count: own.sites_cleared.total, label: words.result.sitesCleared },
    { icon: "reward-chest", count: own.chests_earned, label: words.result.chests },
    { icon: "lords", count: wholeLords(lords), label: sharedWords.lords },
    { icon: "essence", count: earnedResource(essence), label: words.essence },
    { icon: "labor", count: earnedResource(labor), label: words.labor },
  ] as const;
  return {
    state: "read",
    aspect: orderAspect(own.order),
    order: orderOf(own),
    place: { value: formatOrdinal(own.rank), label: field },
    figures: prize ? [{ icon: "lords", value: prize, label: words.recap.prize }] : [],
    deeds: [
      ...earned.flatMap(({ count, ...deed }) => (count > 0 ? [{ ...deed, value: formatShort(count) }] : [])),
      ...(own.deepest_depth > 0
        ? [{ icon: "portal" as const, value: layerName(own.deepest_depth), label: words.result.deepest }]
        : []),
    ],
    share: () => shareResults(gameRefOf(season), shareLine(seasonTitle(season), own.rank, field)),
  };
};
