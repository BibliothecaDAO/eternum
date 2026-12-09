import { useCallback } from "react";

import { useGame } from "@/hooks/context/game-context";
import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import {
  configManager,
  fragmentCommandSold,
  fragmentsSold,
  visibleFragmentsBalance,
  type FragmentSpendCommand,
} from "@bibliothecadao/eternum";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";

const FRAGMENT_MODELS = ["Fragments", "GameRelease", "SliceRules"] as const;

const selectFragmentsSold = (store: NativeFactStore) => fragmentsSold(store, configManager.getActiveGameId());

export const useFragmentsSold = (): boolean => useNativeSelection(FRAGMENT_MODELS, selectFragmentsSold);

export const useFragmentCommandEnabled = (command: FragmentSpendCommand): boolean => {
  const select = useCallback(
    (store: NativeFactStore) => fragmentCommandSold(store, configManager.getActiveGameId(), command),
    [command],
  );
  return useNativeSelection(FRAGMENT_MODELS, select);
};

export const useFragmentsHeld = (): number | null => {
  const { account } = useGame();
  const address = account.account.address;
  const select = useCallback((store: NativeFactStore) => readFragmentsHeld(store, address), [address]);
  return useNativeSelection(FRAGMENT_MODELS, select);
};

const readFragmentsHeld = (store: NativeFactStore, address: string): number | null => {
  const gameId = configManager.getActiveGameId();
  const key = { game_id: gameId, account: BigInt(address) };
  const row = store.get("Fragments", key);
  const balance = row ? Number(row.balance) : store.absenceKnown("Fragments", key).known ? 0 : null;
  return visibleFragmentsBalance(balance, fragmentsSold(store, gameId));
};
