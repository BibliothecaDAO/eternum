import { BuildingType, ID } from "@bibliothecadao/types";
import type { NativeFactStore } from "../client/native-fact-store";
import { configManager } from "../managers/config-manager";
import { buildingCopiesCost, buildingCopyMultiplier } from "./building-copy-cost";
import { buildingLine } from "./building-line";
import { getBuildingCount } from "./packed-data";

export const getBuildingQuantity = (entityId: ID, buildingType: BuildingType, store: NativeFactStore) =>
  getBuildingCount(buildingType, packedBuildingCounts(store, configManager.getActiveGameId(), entityId));

/** A structure's building counts, every category's: a row not yet written holds none. */
const packedBuildingCounts = (store: NativeFactStore, gameId: number, entityId: ID): bigint[] => {
  const key = { game_id: gameId, entity_id: entityId };
  const buildings = store.get("StructureBuildings", key);
  return [
    buildings?.packed_counts_1 ?? 0n,
    buildings?.packed_counts_2 ?? 0n,
    buildings?.packed_counts_3 ?? 0n,
    store.get("StructureBuildingsMore", key)?.packed_counts_4 ?? 0n,
  ];
};

export const getBuildingCosts = (
  realmEntityId: ID | undefined,
  store: NativeFactStore,
  buildingCategory: BuildingType,
  copies = 1,
) => {
  if (realmEntityId === undefined) return undefined;
  if (!store.get("Structure", { game_id: configManager.getActiveGameId(), entity_id: realmEntityId })) return undefined;
  const costs = configManager.getBuildingCosts(buildingCategory);
  if (!costs) return undefined;

  const increaseBps = configManager.getBuildingBaseCostPercentIncrease();
  const standing = countedBuildingsStanding(realmEntityId, buildingCategory, store);
  return costs.map((cost) => ({
    resource: cost.resource,
    amount: buildingCopiesCost(cost.amount, standing, copies, increaseBps),
  }));
};

export const buildingCostRise = (
  realmEntityId: ID,
  buildingCategory: BuildingType,
  store: NativeFactStore,
): { standing: number; times: number } => {
  const increaseBps = configManager.getBuildingBaseCostPercentIncrease();
  const standing = countedBuildingsStanding(realmEntityId, buildingCategory, store);
  return { standing, times: buildingCopyMultiplier(standing, increaseBps) };
};

export const getBuiltCopies = (realmEntityId: ID, building: BuildingType, store: NativeFactStore): number => {
  const counted = getBuildingQuantity(realmEntityId, building, store);
  return building === BuildingType.ResourceLabor ? Math.max(0, counted - 1) : counted;
};

const countedBuildingsStanding = (realmEntityId: ID, buildingCategory: BuildingType, store: NativeFactStore) =>
  buildingLine(buildingCategory)
    .map((level) => getBuiltCopies(realmEntityId, level, store))
    .reduce((total, copies) => total + copies, 0);
