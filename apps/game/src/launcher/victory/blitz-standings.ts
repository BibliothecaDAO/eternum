import { blitzPlaces, type BlitzPlace, readSettledBlitzRace, SETTLED_BLITZ_RACE_MODELS } from "@bibliothecadao/eternum";
import { readGameRows } from "@bibliothecadao/eternum/game-sync";
import type { GameRef } from "@bibliothecadao/eternum/shard";
import { skipToken, useQuery } from "@tanstack/react-query";

import { requireOpenShard } from "@/runtime/world/shards";

export const useBlitzStandings = (ref: GameRef | null) =>
  useQuery({
    queryKey: ["shell", "blitz-standings", ref?.chainId, ref?.gameId],
    queryFn: ref ? () => readFinishedPlaces(ref) : skipToken,
    staleTime: Infinity,
  });

const readFinishedPlaces = async (ref: GameRef): Promise<BlitzPlace[]> => {
  const shard = await requireOpenShard(ref.chainId);
  const rows = await readGameRows(shard.url, { id: ref.gameId, models: SETTLED_BLITZ_RACE_MODELS });
  return blitzPlaces(readSettledBlitzRace(rows), 0n);
};
