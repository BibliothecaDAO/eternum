import { useNativeFacts } from "@/hooks/helpers/use-native-facts";
import { openArmyDeployment } from "@/ui/features/military/utils/open-army-deployment";
import { buildingOutputLevel, type ExpeditionRules, ResourceManager } from "@bibliothecadao/eternum";
import { safeInteger, type NativeRows } from "@bibliothecadao/eternum/game-client";

import { useGoToFrontierPlace } from "../frontier-home";
import { REALM_STORE_MODELS, useRealmStores } from "../realm-stores";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { storeMakerLines } from "./store-makers";
import { FRONTIER_STORES, isMadeStore, type MadeStore } from "../stores";
import { StoreCard, type StoreLine } from "./store-card";

/** The stores whose ring or plate opens a card: those a building makes (Essence has no building and no limit). */
export type CardStore = MadeStore;

export const FrontierStoreCard = ({
  rules,
  realm,
  store,
  onDone,
}: {
  rules: ExpeditionRules;
  realm: NativeRows["Structure"];
  store: CardStore;
  onDone: () => void;
}) => {
  const facts = useNativeFacts(REALM_STORE_MODELS);
  const reading = useRealmStores(realm, rules)?.[store];
  const tick = useCurrentDefaultTick();
  const goToPlace = useGoToFrontierPlace(realm);
  const {
    resource,
    made: { category },
  } = FRONTIER_STORES[store];
  const manager = new ResourceManager(facts.store, safeInteger(realm.entity_id));
  const line: StoreLine = {
    kind: store,
    perHour: reading?.perHour,
    castleOnly: reading?.castleOnly,
    level: buildingOutputLevel(facts.store, realm.game_id, realm.entity_id, category),
    held: reading?.amount,
    limit: reading?.limit,
    filled: reading?.filled,
    tone: reading?.tone ?? "calm",
    fullIn: reading?.fullIn,
    noBuilding: manager.current(resource)?.production?.building_count === 0,
    makers: storeMakerLines(facts.store, realm, resource, tick),
  };
  return (
    <StoreCard
      line={line}
      onSpend={(at) => {
        onDone();
        if (at === "realm") goToPlace(false);
        else openArmyDeployment({ structureId: safeInteger(realm.entity_id), isExplorer: true });
      }}
      onBuild={() => {
        onDone();
        goToPlace(false);
      }}
    />
  );
};

/** Whether a store's ring or plate opens a card. */
export const isCardStore = isMadeStore;
