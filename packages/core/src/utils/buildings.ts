import { BuildingType, ID } from "@bibliothecadao/types";
import type { NativeFactStore } from "../client/native-fact-store";
import { configManager } from "../managers/config-manager";
import { buildingCopyCost, buildingCopyMultiplier } from "./building-cost-mode";
import { buildingLine } from "./building-line";
import { getBuildingCount } from "./packed-data";

export const getBuildingQuantity = (entityId: ID, buildingType: BuildingType, store: NativeFactStore) => {
  const structureBuildings = store.get("StructureBuildings", {
    game_id: configManager.getActiveGameId(),
    entity_id: entityId,
  });

  const buildingCount = getBuildingCount(buildingType, [
    structureBuildings?.packed_counts_1 || 0n,
    structureBuildings?.packed_counts_2 || 0n,
    structureBuildings?.packed_counts_3 || 0n,
  ]);
  return buildingCount;
};

export const getBuildingCosts = (
  realmEntityId: ID | undefined,
  store: NativeFactStore,
  buildingCategory: BuildingType,
  useSimpleCost: boolean,
) => {
  if (realmEntityId === undefined) return undefined;
  if (!store.get("Structure", { game_id: configManager.getActiveGameId(), entity_id: realmEntityId })) return undefined;
  const costs = configManager.getBuildingCosts(buildingCategory, useSimpleCost);
  if (!costs) return undefined;

  const increaseBps = configManager.getBuildingBaseCostPercentIncrease();
  const standing = countedBuildingsStanding(realmEntityId, buildingCategory, store);
  return costs.map((cost) => ({
    resource: cost.resource,
    amount: buildingCopyCost(cost.amount, standing, increaseBps),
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
