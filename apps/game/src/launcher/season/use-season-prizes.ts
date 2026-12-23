import { readGameRows } from "@bibliothecadao/eternum/game-sync";
import {
  type PrizePoolStanding,
  prizePoolStandings,
  RACE_TERM_MODELS,
  raceTermsOf,
  THREE_POOL_MODELS,
} from "@bibliothecadao/types";
import { skipToken, useQuery } from "@tanstack/react-query";

import { requireOpenShard } from "@/runtime/world/shards";
import { type AspectSeasonGame, gameRefOf } from "@/shell/herald";
import { seasonRealm } from "@/shell/season-pick";
import { raceRows } from "@/shell/value/season-reward";

import { useReportedFailure } from "../windows/service-failure";

const readPrizes = async (season: AspectSeasonGame, home: bigint | null): Promise<PrizePoolStanding[] | null> => {
  const { chainId, gameId } = gameRefOf(season);
  const { url } = await requireOpenShard(chainId);
  const terms = raceTermsOf(raceRows(await readGameRows(url, { id: gameId, models: RACE_TERM_MODELS })));
  if (!terms.sharesThreePools) return null;
  const rows = raceRows(await readGameRows(url, { id: gameId, models: THREE_POOL_MODELS }));
  return prizePoolStandings(home, terms.winner, rows);
};

export const useSeasonPrizes = (season: AspectSeasonGame | null): PrizePoolStanding[] | null => {
  const entity = (season && seasonRealm(season))?.entity_id;
  const home = entity === undefined ? null : BigInt(entity);
  const ref = season && gameRefOf(season);
  const { data, error } = useQuery({
    queryKey: ["season-prizes", ref?.chainId, ref?.gameId, String(home)],
    queryFn: season ? () => readPrizes(season, home) : skipToken,
  });
  useReportedFailure("season", error);
  return data ?? null;
};
