import { type ChainTick, useTickSelection } from "@/hooks/helpers/use-native-facts";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { useRealmLevelUp } from "@/ui/modules/entity-details/hooks/use-realm-level-up";
import { safeInteger, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";
import type { BuildingType } from "@bibliothecadao/types";
import { useCallback, useEffect } from "react";

import { FIRST_BUILD, FIRST_BUILD_MODELS, lacksFirstBuild } from "./first-build";
import { FARM, readWheatNeed, WHEAT_NEED_MODELS } from "./wheat-need";

const WANTED_BUILD_MODELS = [...FIRST_BUILD_MODELS, ...WHEAT_NEED_MODELS] as const;

export const RealmCalls = ({ realm }: { realm: NativeRows["Structure"] | null }) => {
  const wantedBuild = useWantedBuild(realm);
  const castleUpgrade = useCastleUpgrade(realm);
  const callForRealm = useUIStore((state) => state.callForRealm);
  useEffect(() => {
    callForRealm({ wantedBuild, castleUpgrade });
    return () => callForRealm({ wantedBuild: null, castleUpgrade: null });
  }, [wantedBuild, castleUpgrade, callForRealm]);
  return null;
};

const useWantedBuild = (realm: NativeRows["Structure"] | null): BuildingType | null => {
  const select = useCallback(
    (store: NativeFactStore, { blockTimestamp: now, defaultTick }: ChainTick) => {
      if (!realm) return null;
      if (lacksFirstBuild(store, safeInteger(realm.entity_id))) return FIRST_BUILD;
      return readWheatNeed(store, realm, { now, defaultTick })?.farm.kind === "payable" ? FARM : null;
    },
    [realm],
  );
  return useTickSelection(WANTED_BUILD_MODELS, select);
};

const useCastleUpgrade = (realm: NativeRows["Structure"] | null): string | null => {
  const levelUp = useRealmLevelUp(realm ? safeInteger(realm.entity_id) : null);
  return levelUp?.mode === "level-up" && levelUp.ready ? levelUp.word : null;
};
