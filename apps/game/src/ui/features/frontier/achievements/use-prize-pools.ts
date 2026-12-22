import { raceRows } from "@/shell/value/season-reward";
import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { configManager } from "@bibliothecadao/eternum";
import { type NativeFactStore, type NativeRows, requireShard } from "@bibliothecadao/eternum/game-client";
import { readGameRows } from "@bibliothecadao/eternum/game-sync";
import {
  type PrizePoolStanding,
  prizePoolStandings,
  RACE_TERM_MODELS,
  raceTermsOf,
  THREE_POOL_MODELS,
} from "@bibliothecadao/types";
import { useQuery } from "@tanstack/react-query";

const REFRESH_MS = 30_000;

const gameSharesPools = (store: NativeFactStore): boolean => {
  const game_id = configManager.getActiveGameId();
  const release = store.get("GameRelease", { game_id });
  if (!release) return false;
  const terms = raceTermsOf({
    of: (model) => (model === "GameRelease" ? [{ ...release }] : []),
    uint: (value) => BigInt(String(value)),
  });
  return terms.sharesThreePools;
};

export const useSharesPrizePools = (): boolean => useNativeSelection(["GameRelease"], gameSharesPools);

export const usePrizePools = (home: NativeRows["Structure"]["entity_id"]): PrizePoolStanding[] | undefined => {
  const { url } = requireShard();
  const gameId = configManager.getActiveGameId();
  return useQuery({
    queryKey: ["prize-pools", url, gameId, String(home)],
    queryFn: async () => {
      const rows = raceRows(
        await readGameRows(url, { id: gameId, models: [...RACE_TERM_MODELS, ...THREE_POOL_MODELS] }),
      );
      return prizePoolStandings(home, raceTermsOf(rows).winner, rows);
    },
    refetchInterval: REFRESH_MS,
  }).data;
};
