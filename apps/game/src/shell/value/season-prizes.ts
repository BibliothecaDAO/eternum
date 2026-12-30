import type { GameRef } from "@bibliothecadao/eternum/shard";
import { type HeraldGameSnapshot, readGameRows } from "@bibliothecadao/eternum/game-sync";
import {
  type PrizePoolStanding,
  prizePoolStandings,
  RACE_TERM_MODELS,
  type RaceRows,
  raceTermsOf,
  THREE_POOL_MODELS,
} from "@bibliothecadao/types";
import { skipToken, useQuery } from "@tanstack/react-query";

import { requireOpenShard } from "@/runtime/world/shards";

import { type AspectSeasonGame, gameRefOf } from "../herald";
import { seasonRealm } from "../season-pick";

const UNDECIDED_REFRESH_MS = 60_000;

export interface SeasonPrizes {
  pools: PrizePoolStanding[];
  decided: boolean;
}

const raceRows = (snapshot: HeraldGameSnapshot): RaceRows => ({
  of: (model) => snapshot.models.find((each) => each.model === model)?.rows.map(({ value }) => value) ?? [],
  uint: (value) => BigInt(String(value)),
});

export const readSeasonPrizes = async (
  url: string,
  gameId: number,
  home: bigint | null,
): Promise<SeasonPrizes | null> => {
  const rows = raceRows(await readGameRows(url, { id: gameId, models: [...RACE_TERM_MODELS, ...THREE_POOL_MODELS] }));
  const { sharesThreePools, winner } = raceTermsOf(rows);
  if (!sharesThreePools) return null;
  return { pools: prizePoolStandings(home, winner, rows), decided: rows.of("RaceResult").length > 0 };
};

export const lordsWonIn = ({ pools }: SeasonPrizes): bigint =>
  pools.reduce((sum, { share }) => sum + (share ?? 0n), 0n);

export const seasonPrizesKey = ({ chainId, gameId }: GameRef, status: string, home: bigint | null) =>
  ["season-prizes", chainId, gameId, status, String(home)] as const;

export const useSeasonPrizes = (season: AspectSeasonGame | null) => {
  const entity = (season && seasonRealm(season))?.entity_id;
  const home = entity === undefined ? null : BigInt(entity);
  const ref = season && gameRefOf(season);
  return useQuery({
    queryKey: season && ref ? seasonPrizesKey(ref, season.status, home) : ["season-prizes", "none"],
    queryFn: ref
      ? async () => readSeasonPrizes((await requireOpenShard(ref.chainId)).url, ref.gameId, home)
      : skipToken,
    staleTime: ({ state }) => (state.data?.decided ? Infinity : UNDECIDED_REFRESH_MS),
    refetchInterval: ({ state }) => (state.data?.decided === false ? UNDECIDED_REFRESH_MS : false),
  });
};
