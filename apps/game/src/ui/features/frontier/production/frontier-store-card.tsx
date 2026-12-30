import { type ChainTick, useTickSelection } from "@/hooks/helpers/use-native-facts";
import { openArmyDeployment } from "@/ui/features/military/utils/open-army-deployment";
import { buildingOutputLevel, type ExpeditionRules, ResourceManager } from "@bibliothecadao/eternum";
import { safeInteger, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";

import { useGoToFrontierPlace } from "../frontier-home";
import { REALM_STORE_MODELS, readRealmStores } from "../realm-stores";
import { storeMakerLines } from "./store-makers";
import { FRONTIER_STORES, isMadeStore, type MadeStore } from "../stores";
import type { StoreCardView } from "../frame/store-card";
import { useCallback } from "react";

/** The stores whose ring or plate opens a card: those a building makes (Essence has no building and no limit). */
export type CardStore = MadeStore;

export const useStoreCard = (
  rules: ExpeditionRules,
  realm: NativeRows["Structure"] | null,
  store: CardStore | null,
  onDone: () => void,
): StoreCardView | null => {
  const goToPlace = useGoToFrontierPlace(realm);
  const select = useCallback(
    (facts: NativeFactStore, { defaultTick }: ChainTick) =>
      realm && store ? readStoreLine(facts, realm, rules, store, defaultTick) : null,
    [realm, rules, store],
  );
  const line = useTickSelection(REALM_STORE_MODELS, select);
  if (!realm || !line) return null;
  return {
    line,
    spend: (at) => {
      onDone();
      if (at === "realm") goToPlace(false);
      else openArmyDeployment({ structureId: safeInteger(realm.entity_id), isExplorer: true });
    },
    build: () => {
      onDone();
      goToPlace(false);
    },
  };
};

const readStoreLine = (
  facts: NativeFactStore,
  realm: NativeRows["Structure"],
  rules: ExpeditionRules,
  store: CardStore,
  tick: number,
): StoreCardView["line"] => {
  const reading = readRealmStores(facts, realm, rules, tick)?.[store];
  const {
    resource,
    made: { category },
  } = FRONTIER_STORES[store];
  const manager = new ResourceManager(facts, safeInteger(realm.entity_id));
  return {
    kind: store,
    perHour: reading?.perHour,
    castleOnly: reading?.castleOnly,
    level: buildingOutputLevel(facts, realm.game_id, realm.entity_id, category),
    held: reading?.amount,
    limit: reading?.limit,
    filled: reading?.filled,
    tone: reading?.tone ?? "calm",
    fullIn: reading?.fullIn,
    noBuilding: manager.current(resource)?.production?.building_count === 0,
    makers: storeMakerLines(facts, realm, resource, tick),
  };
};

/** Whether a store's ring or plate opens a card. */
export const isCardStore = isMadeStore;
