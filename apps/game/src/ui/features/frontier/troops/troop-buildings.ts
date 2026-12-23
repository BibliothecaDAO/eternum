import type { BuildingType, TroopType } from "@bibliothecadao/types";

import { FRONTIER_STORES, storeMadeBy } from "../stores";

const TROOP_STORES = Object.values(FRONTIER_STORES).filter(
  (store): store is Extract<(typeof FRONTIER_STORES)[keyof typeof FRONTIER_STORES], { troop: TroopType }> =>
    "troop" in store,
);

export const buildingForTroop = (category: TroopType): BuildingType => {
  const entry = TROOP_STORES.find((store) => store.troop === category);
  if (!entry) throw new Error(`No Frontier building trains troop ${category}`);
  return entry.made.category;
};

export const troopForBuilding = (category: BuildingType): TroopType | undefined => {
  const kind = storeMadeBy(category);
  if (!kind) return undefined;
  const store = FRONTIER_STORES[kind];
  return "troop" in store ? store.troop : undefined;
};
