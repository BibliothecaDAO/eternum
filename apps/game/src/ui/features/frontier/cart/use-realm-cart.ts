import { type ChainTick, useTickSelection } from "@/hooks/helpers/use-native-facts";
import {
  type NativeFactStore,
  type NativeRows,
  readRealmCart,
  REALM_CART_MODELS,
  type RealmCart,
} from "@bibliothecadao/eternum/game-client";
import { useCallback } from "react";

export const useRealmCart = (realm: NativeRows["Structure"] | null): RealmCart | null => {
  const select = useCallback(
    (store: NativeFactStore, { blockTimestamp }: ChainTick) => realm && readRealmCart(store, realm, blockTimestamp),
    [realm],
  );
  return useTickSelection(REALM_CART_MODELS, select);
};
