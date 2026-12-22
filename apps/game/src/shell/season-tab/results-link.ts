import type { GameRef } from "@bibliothecadao/eternum/shard";
import { formatAmount } from "@bibliothecadao/types";

/**
 * A finished game's Results page, named by the game's own identity: /results/<chain>-<game>. Every way to a game's
 * results (the finished pill, its doorway, Play's card, a history row, Share) goes through here. A list opens it with
 * `openedFrom`, and the page then offers no Continue: its place, lit, leads back to the list (spec 08).
 */
export const resultsHref = (game: GameRef) => `/results/${game.chainId}-${game.gameId}`;

const END = "end";
export const gameEndHref = (game: GameRef) => `${resultsHref(game)}?${END}`;
export const isGameEnd = (search: string): boolean => new URLSearchParams(search).has(END);

/** The game a Results address names, or null for one that names none. */
export const gameOfResults = (id: string | undefined): GameRef | null => {
  const match = /^(0x[0-9a-fA-F]+)-(\d+)$/.exec(id ?? "");
  return match ? { chainId: match[1], gameId: Number(match[2]) } : null;
};

export const shareLine = (title: string, rank: number, field: string) => `${title} · #${formatAmount(rank)} ${field}`;
