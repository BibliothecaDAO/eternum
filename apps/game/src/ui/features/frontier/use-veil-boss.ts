import { type ChainTick, useTickSelection } from "@/hooks/helpers/use-native-facts";
import {
  type NativeFactStore,
  type NativeRows,
  readVeilBossStanding,
  VEIL_BOSS_MODELS,
  type VeilBossStanding,
} from "@bibliothecadao/eternum/game-client";
import { useCallback } from "react";

export const useVeilBoss = (realm: NativeRows["Structure"] | null): VeilBossStanding | null => {
  const select = useCallback(
    (store: NativeFactStore, { blockTimestamp }: ChainTick) =>
      realm && readVeilBossStanding(store, realm, blockTimestamp),
    [realm],
  );
  return useTickSelection(VEIL_BOSS_MODELS, select);
};
