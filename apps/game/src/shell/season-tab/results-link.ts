import type { GameRef } from "@bibliothecadao/eternum/shard";
import { formatAmount } from "@bibliothecadao/types";

export const gameKeyOf = ({ chainId, gameId }: GameRef): string => `${chainId}-${gameId}`;

export const resultsHref = (game: GameRef) => `/results/${gameKeyOf(game)}`;

export const gameEndHref = (game: GameRef) => `${resultsHref(game)}?end`;
export const isGameEnd = (search: string): boolean => new URLSearchParams(search).has("end");

/** The game a Results address names, or null for one that names none. */
export const gameOfResults = (id: string | undefined): GameRef | null => {
  const match = /^(0x[0-9a-fA-F]+)-(\d+)$/.exec(id ?? "");
  return match ? { chainId: match[1], gameId: Number(match[2]) } : null;
};

export const shareLine = (title: string, rank: number, field: string) => `${title} · #${formatAmount(rank)} ${field}`;
