import { useAccountStore } from "@/hooks/store/use-account-store";
import { configManager } from "@bibliothecadao/eternum";
import { readHerald, requireShard } from "@bibliothecadao/eternum/game-client";
import type { HeraldFrontierLeaderboard } from "@bibliothecadao/eternum/game-sync";
import { useQuery } from "@tanstack/react-query";

import { ownRank } from "./standings";
import { useAspectBoard } from "../aspect/aspect-page";
import { useRacesAspects } from "../aspect/races-aspects";

const REFRESH_MS = 30_000;

/**
 * Frontier's season board from Herald's read model: sites cleared, then deepest depth, then who reached the count
 * first. Herald ranks; the client only reads, and an unknown board shows as "—".
 */
export const useSeasonBoard = (enabled = true) => useFrontierBoard((board) => board.entries, enabled);

/** Herald's Frontier board for the active game, its entries and prizes, read through `select`. */
const useFrontierBoard = <T,>(select: (board: HeraldFrontierLeaderboard) => T, enabled = true) => {
  // A Season 1 game races Aspects: Herald serves no player ranking for it, so nothing asks.
  const races = useRacesAspects();
  const shard = requireShard();
  const gameId = configManager.getActiveGameId();
  return useQuery({
    enabled: enabled && races === false,
    queryKey: ["frontierSeasonBoard", shard.url, gameId],
    queryFn: () => readHerald(shard.url, "leaderboard", { id: gameId }),
    select,
    refetchInterval: REFRESH_MS,
  });
};

const useSeasonViewer = () => useAccountStore((state) => state.account?.address ?? null);

/** The player's season rank as the Menu's Season row shows it: "—" while unknown, none for a viewer without a realm. */
export const useSeasonRank = (): string | null => {
  const race = useAspectBoard();
  const legacy = useSeasonBoard();
  const viewer = useSeasonViewer();
  if (!race.known) return null;
  if (race.known.race) {
    const board = race.known.race;
    const rank = board.standings.find((row) => row.aspect === board.own?.aspect)?.rank;
    return rank === undefined ? "" : `#${rank}`;
  }
  const rank = ownRank(legacy.data, viewer);
  return rank === undefined ? null : rank === null ? "" : `#${rank}`;
};
