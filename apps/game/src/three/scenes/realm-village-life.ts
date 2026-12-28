import { readPlotBoost, ResourceManager, storeHolds, type TileManager } from "@bibliothecadao/eternum";
import { readRealmCart, safeInteger, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { BUILDINGS_CENTER, getProducedResource, type HexPosition, type ResourcesIds } from "@bibliothecadao/types";

import type { VillageLife } from "../terrain/village-lanes";

type RealmBuildings = ReturnType<TileManager["existingBuildings"]>;

export const readVillageLife = (
  store: NativeFactStore,
  realm: NativeRows["Structure"],
  buildings: RealmBuildings,
  now: number,
): VillageLife => {
  const stores = new ResourceManager(store, safeInteger(realm.entity_id), realm.game_id);
  return {
    plots: buildings.filter(isOnPlot).map(({ col, row, category, facing, paused }) => {
      const boost = readPlotBoost(store, realm, { col, row }, category);
      return {
        col,
        row,
        category,
        facing,
        paused,
        boost: boost?.kind === "gets" ? boost.bps : 0,
        full: storedAt(category).some((resource) => isStoreFull(stores, resource, now)),
      };
    }),
    cart: readRealmCart(store, realm, now) !== null,
  };
};

const isOnPlot = ({ col, row }: HexPosition): boolean => col !== BUILDINGS_CENTER[0] || row !== BUILDINGS_CENTER[1];

const storedAt = (category: RealmBuildings[number]["category"]): readonly ResourcesIds[] => {
  const produced = getProducedResource(category);
  return storeHolds(category) ?? (produced === undefined ? [] : [produced]);
};

const isStoreFull = (stores: ResourceManager, resource: ResourcesIds, now: number): boolean =>
  stores.storeLimit(resource) !== undefined &&
  stores.balanceWithProduction(now, resource)?.hasReachedMaxCapacity === true;
