import { configManager, readSeasonPass } from "@bibliothecadao/eternum";
import type { NativeFactStore, NativeModelName } from "@bibliothecadao/eternum/game-client";

import { useNativeSelection, useOptionalNativeSelection } from "@/hooks/helpers/use-native-facts";
import { parseFeltAddress } from "@/hooks/use-player-aspect";

const SEAL_MODELS: readonly NativeModelName[] = ["Seal"];

export const readSealHolder = (
  store: NativeFactStore,
  gameId: number,
  address: string | bigint | null | undefined,
): boolean => {
  const account = parseFeltAddress(address);
  return account !== null && readSeasonPass(store, gameId, account).known?.present === true;
};

export const useSealHolder = (address: string | bigint | null | undefined, explicit?: boolean): boolean => {
  const live = useOptionalNativeSelection(
    SEAL_MODELS,
    (store) => readSealHolder(store, configManager.getActiveGameId(), address),
    false,
    explicit === undefined,
  );
  return explicit ?? live;
};

export const useSealHolders = (addresses: readonly string[]): ReadonlySet<string> =>
  useNativeSelection<ReadonlySet<string>>(
    SEAL_MODELS,
    (store) => new Set(addresses.filter((address) => readSealHolder(store, configManager.getActiveGameId(), address))),
  );
