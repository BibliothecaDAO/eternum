import type { HeraldFrontierLeaderboard, HeraldFrontierLeaderboardEntry } from "@bibliothecadao/eternum/game-sync";
import type { GameRef } from "@bibliothecadao/eternum/shard";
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
import { ageOf } from "@/shell/play/ages";
import {
  type AspectSeasonGame,
  type DirectoryGame,
  gameRefOf,
  isAspectSeason,
  useLeaderboard,
  useRealmsPlayer,
} from "@/shell/herald";
import { usePlayerLink } from "@/shell/profile/player-route";
import { aspectRaceStandings, seasonEnded, seasonPlayerHome, seasonTitle } from "@/shell/season";
import { entryHref } from "@/shell/game-links";
import { archivedSeason } from "@/shell/season-tab/archive/archive";
import { isSeasonOne } from "@/shell/season-tab/archive/season-one";
import { useFinishedGame } from "@/shell/season-tab/finished-game";
import { deedsOf, hasDeeds, type RaceHome, useRaceHome } from "@/shell/season-tab/race-home";
import { shareLine } from "@/shell/season-tab/results-link";
import { words } from "@/ui/design-system/kit/words";
import { seasonPrizeOf, seasonWinner } from "@/ui/features/frontier/board/season-pool";
import { earnedResource, findOwnEntry, wholeLords } from "@/ui/features/frontier/board/standings";

import { shareResults } from "../share-results";
import { faceOf } from "./player-face";
import type { ResultFigure, ResultState, RosterRow, RosterState, SeasonRace } from "./season-screen";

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

export const outcomeOf = (winner: { id: AspectId; name: string } | null): SeasonRace["outcome"] =>
  winner
    ? { line: words.aspectPage.won(winner.name), aspect: winner.id }
    : { line: words.aspectPage.noFinisher, aspect: null };

export const useRaceResult = (season: AspectSeasonGame | null): ResultState | null => {
  const read = useRaceHome(season);
  if (!season || read.state === "none") return null;
  if (read.state === "reading") return { state: "loading" };
  if (read.state === "failed") return { state: "failed", error: read.error, retry: read.retry };
  return hasDeeds(read.home) ? raceResultOf(season, read.home) : null;
};

const raceResultOf = (season: AspectSeasonGame, home: RaceHome): ResultState => {
  const { name, order } = seasonPlayerHome(season);
  const { winner } = aspectRaceStandings(season.aspect_race, season.aspect_members ?? null);
  const field = words.recap.ofAspectRealms(formatAmount(home.members), aspectName(home.aspect));
  const title = seasonTitle(season);
  const line = home.glory > 0 ? shareLine(title, home.rank, field) : `${title} · ${outcomeOf(winner)!.line}`;
  return {
    state: "read",
    name: name ?? words.you,
    aspect: home.aspect,
    order: order && { orderId: order.orderId, orderName: order.orderName },
    figures: [
      ...(home.glory > 0
        ? [
            { value: formatOrdinal(home.rank), label: field },
            { value: formatAmount(home.glory), label: words.aspectPage.glory },
          ]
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
    withdrawHref: withdrawHrefOf(gameRefOf(season)),
  };
};

const withdrawHrefOf = (ref: GameRef): string | null =>
  archivedSeason(ref) || isSeasonOne(ref) ? null : entryHref({ chainId: ref.chainId, game_id: ref.gameId });

const lordsFigure = (lords: number): ResultFigure[] =>
  lords > 0 ? [{ value: formatExact(lords), label: sharedWords.lords }] : [];

export const useBoardOnlySeason = (season: DirectoryGame | null): SeasonRace | null => {
  const board = useLeaderboard(season);
  const { data: viewer } = useRealmsPlayer();
  const names = usePlayerNames();
  const playerLink = usePlayerLink();
  if (!season) return null;
  const entries = board.data?.entries ?? [];
  const own = findOwnEntry(entries, viewer ?? null);
  const winner = board.data && seasonWinner(board.data);
  const rowOf =
    (standings: HeraldFrontierLeaderboard) =>
    (entry: HeraldFrontierLeaderboardEntry): RosterRow => ({
      key: entry.structure_id,
      rank: entry.rank,
      aspect: orderAspect(entry.order),
      owner: entry.address,
      sealed: entry.ancient_seal ?? false,
      own: entry === own,
      order: orderOf(entry),
      figures: boardFigures(entry, standings.prize && (seasonPrizeOf(standings, entry.address) ?? 0)),
      face: faceOf(names, entry.address),
      open: playerLink(entry.address),
    });
  return {
    gameName: ageOf("frontier").name,
    status: seasonEnded(season),
    over: true,
    seeSeason: null,
    outcome:
      winner && typeof winner === "object"
        ? { line: words.aspectPage.won(names.text(winner.address)), aspect: null }
        : null,
    note: null,
    players: season.player_count,
    newsUnread: false,
    goal: null,
    cards: [],
    board: 0,
    roster: boardRoster(board, rowOf),
    standing: null,
    result: board.data && own ? boardResultOf(season, board.data, own, names.text(own.address)) : null,
  };
};

const boardRoster = (
  board: ReturnType<typeof useLeaderboard>,
  rowOf: (standings: HeraldFrontierLeaderboard) => (entry: HeraldFrontierLeaderboardEntry) => RosterRow,
): RosterState => {
  if (board.isError) return { state: "failed", retry: () => void board.refetch() };
  if (!board.data) return { state: "loading" };
  return {
    state: "ready",
    heading: formatCount(board.data.entries.length, words.count.player),
    empty: words.season.boardEmpty,
    rows: board.data.entries.map(rowOf(board.data)),
  };
};

const orderOf = ({ order }: HeraldFrontierLeaderboardEntry) => {
  const { orderId, orderName } = catalogOrder(order);
  return { orderId, orderName };
};

const boardFigures = (
  { sites_cleared }: HeraldFrontierLeaderboardEntry,
  prize: number | null,
): RosterRow["figures"] => [
  { icon: "flag", value: formatExact(sites_cleared.total), label: words.result.sitesCleared },
  ...(prize === null ? [] : [{ icon: "lords" as const, value: formatExact(prize), label: sharedWords.lords }]),
];

const boardResultOf = (
  season: DirectoryGame,
  board: HeraldFrontierLeaderboard,
  own: HeraldFrontierLeaderboardEntry,
  name: string,
): ResultState => {
  const field = words.recap.ofRealms(formatAmount(board.entries.length));
  const { lords, essence, labor } = own.rewards;
  const earned = [
    { icon: "flag", count: own.sites_cleared.total, label: words.result.sitesCleared },
    { icon: "reward-chest", count: own.chests_earned, label: words.result.chests },
    { icon: "lords", count: wholeLords(lords), label: sharedWords.lords },
    { icon: "essence", count: earnedResource(essence), label: words.essence },
    { icon: "labor", count: earnedResource(labor), label: words.labor },
  ] as const;
  return {
    state: "read",
    name,
    aspect: orderAspect(own.order),
    order: orderOf(own),
    figures: [{ value: formatOrdinal(own.rank), label: field }, ...lordsFigure(seasonPrizeOf(board, own.address) ?? 0)],
    deeds: [
      ...earned.flatMap(({ count, ...deed }) => (count > 0 ? [{ ...deed, value: formatShort(count) }] : [])),
      ...(own.deepest_depth > 0
        ? [{ icon: "portal" as const, value: layerName(own.deepest_depth), label: words.result.deepest }]
        : []),
    ],
    share: () => shareResults(gameRefOf(season), shareLine(seasonTitle(season), own.rank, field)),
    withdrawHref: withdrawHrefOf(gameRefOf(season)),
  };
};
