import { type ChainTick, useTickSelection } from "@/hooks/helpers/use-native-facts";
import { bankedCounterTarget } from "@/ui/motion/moments/banked-flight";
import type { ExpeditionRules } from "@bibliothecadao/eternum";
import type { NativeFactStore, NativeRows } from "@bibliothecadao/eternum/game-client";
import { BuildingType, buildingOpensAtLevel } from "@bibliothecadao/types";
import { useMemo } from "react";

import { usePartShown } from "../opening/opening-context";
import { readRealmStores, REALM_STORE_MODELS } from "../realm-stores";
import { FRONTIER_STORES, STORE_KINDS, type StoreKind } from "../stores";
import { keepWhileStoresReadTheSame } from "./stores-read-the-same";
import type { StoreReading } from "./status-strip";

export const useStoreReadings = (
  realm: NativeRows["Structure"] | null,
  rules: ExpeditionRules,
  isAsked: boolean,
  kinds?: readonly StoreKind[],
): StoreReading[] => {
  const select = useMemo(() => {
    const keep = keepWhileStoresReadTheSame();
    return (store: NativeFactStore, { defaultTick }: ChainTick) => {
      const readings = readingsOf(realm && readRealmStores(store, realm, rules, defaultTick));
      return isAsked ? readings : keep(readings);
    };
  }, [realm, rules, isAsked]);
  const readings = useTickSelection(REALM_STORE_MODELS, select);
  const shown: Partial<Record<StoreKind, boolean>> = {
    essence: usePartShown("essence-store"),
    archers: realm !== null && realm.base.level >= buildingOpensAtLevel(BuildingType.ResourceArcherT1),
    scouts: realm !== null && realm.base.level >= buildingOpensAtLevel(BuildingType.ScoutsLodge),
  };
  return (kinds ?? STORE_KINDS.filter((kind) => shown[kind] ?? true)).map((kind) => readings[kind]);
};

const readingsOf = (stores: ReturnType<typeof readRealmStores> | null): Record<StoreKind, StoreReading> =>
  Object.fromEntries(STORE_KINDS.map((kind) => [kind, readingOf(kind, stores?.[kind])])) as Record<
    StoreKind,
    StoreReading
  >;

const readingOf = (
  kind: StoreKind,
  store: ReturnType<typeof readRealmStores>[StoreKind] | undefined,
): StoreReading => ({
  kind,
  amount: store?.amount,
  limit: store?.limit,
  filled: store?.filled,
  perHour: store?.perHour,
  castleOnly: store?.castleOnly,
  fullIn: store?.fullIn,
  tone: store?.tone ?? "calm",
  flyTarget: storeFlyTarget(kind),
});

/** Where a payout of a store lands: its banked counter. Troops at home take no flight of their own; their plate still
 * names a landing target so the strip stays uniform. */
export const storeFlyTarget = (kind: StoreKind): string =>
  kind === "troops" ? "troops-at-home" : bankedCounterTarget(FRONTIER_STORES[kind].resource);
