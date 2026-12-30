import { blitzPlaces, type BlitzPlace, readSettledBlitzRace, SETTLED_BLITZ_RACE_MODELS } from "@bibliothecadao/eternum";
import { readGameRows } from "@bibliothecadao/eternum/game-sync";
import type { GameRef } from "@bibliothecadao/eternum/shard";
import { queryOptions, skipToken, useQueries, useQuery } from "@tanstack/react-query";

import { requireOpenShard } from "@/runtime/world/shards";
import { type DirectoryGame, gameRefOf } from "@/shell/herald";

export const PODIUM = 3;

export const onPodium = ({ place, points }: Pick<BlitzPlace, "place" | "points">): boolean =>
  place <= PODIUM && points > 0;

const standingsOf = (ref: GameRef | null) =>
  queryOptions({
    queryKey: ["shell", "blitz-standings", ref?.chainId, ref?.gameId],
    queryFn: ref ? () => readFinishedPlaces(ref) : skipToken,
    staleTime: Infinity,
  });

const settledBlitzOf = (game: DirectoryGame): GameRef | null =>
  game.mode === "blitz" && game.status === "Settled" ? gameRefOf(game) : null;

export const useBlitzStandings = (game: DirectoryGame) => useQuery(standingsOf(settledBlitzOf(game)));

export const useBlitzStandingsOf = (games: readonly DirectoryGame[]) =>
  useQueries({ queries: games.map((game) => standingsOf(settledBlitzOf(game))) });

const readFinishedPlaces = async (ref: GameRef): Promise<BlitzPlace[]> => {
  const shard = await requireOpenShard(ref.chainId);
  const rows = await readGameRows(shard.url, { id: ref.gameId, models: SETTLED_BLITZ_RACE_MODELS });
  return blitzPlaces(readSettledBlitzRace(rows), 0n);
};
