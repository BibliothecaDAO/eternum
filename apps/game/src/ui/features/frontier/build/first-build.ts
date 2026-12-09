import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { configManager, getBuildingQuantity } from "@bibliothecadao/eternum";
import { safeInteger, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { BuildingType } from "@bibliothecadao/types";
import { useCallback, useEffect } from "react";

/** The building a realm raises first: the Barracks. */
export const FIRST_BUILD = BuildingType.ResourceKnightT1;
export const FIRST_BUILD_MODELS = ["StructureBuildings"] as const;

export const lacksFirstBuild = (store: NativeFactStore, realmId: number): boolean | undefined => {
  const keys = { game_id: configManager.getActiveGameId(), entity_id: realmId };
  if (store.get("StructureBuildings", keys)) return getBuildingQuantity(realmId, FIRST_BUILD, store) === 0;
  return store.absenceKnown("StructureBuildings", keys).known ? true : undefined;
};

/**
 * A Frontier realm's first build (the owner's pick F3, 4 November 2026): the Barracks, which trains its armies, while the
 * realm has none. The realm's board lights a plot for it and the build sheet opens on it; none once it stands.
 */
export const useFirstBuild = (realm: NativeRows["Structure"] | null): BuildingType | null => {
  const realmId = realm ? safeInteger(realm.entity_id) : null;
  const select = useCallback(
    (store: NativeFactStore) => (realmId !== null && lacksFirstBuild(store, realmId) ? FIRST_BUILD : null),
    [realmId],
  );
  return useNativeSelection(FIRST_BUILD_MODELS, select);
};

/** Names the first build to the realm's board and the build sheet; none once the HUD leaves. */
export const useMarkFirstBuild = (building: BuildingType | null) => {
  const setFirstBuild = useUIStore((state) => state.setFirstBuild);
  useEffect(() => {
    setFirstBuild(building);
    return () => setFirstBuild(null);
  }, [building, setFirstBuild]);
};

export function disclosedBuildOptions<Option extends { category: BuildingType; standing: unknown }>(
  options: Option[] | undefined,
  listOpen: boolean,
): Option[] | undefined {
  if (listOpen || !options) return options;
  const barracks = options.find(({ category }) => category === FIRST_BUILD);
  return barracks?.standing === "open" ? [barracks] : options;
}
