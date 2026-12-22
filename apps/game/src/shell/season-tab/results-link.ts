import type { GameRef } from "@bibliothecadao/eternum/shard";
import { formatAmount } from "@bibliothecadao/types";

/**
 * A finished game's Results page, named by the game's own identity: /results/<chain>-<game>. Every way to a game's
 * results (the finished pill, its doorway, Play's card, a history row, Share) goes through here.
 */
export const resultsHref = (game: GameRef) => `/results/${game.chainId}-${game.gameId}`;

export const gameEndHref = (game: GameRef) => `${resultsHref(game)}?end`;
export const isGameEnd = (search: string): boolean => new URLSearchParams(search).has("end");

/** The game a Results address names, or null for one that names none. */
export const gameOfResults = (id: string | undefined): GameRef | null => {
  const match = /^(0x[0-9a-fA-F]+)-(\d+)$/.exec(id ?? "");
  return match ? { chainId: match[1], gameId: Number(match[2]) } : null;
};

export const shareLine = (title: string, rank: number, field: string) => `${title} · #${formatAmount(rank)} ${field}`;
