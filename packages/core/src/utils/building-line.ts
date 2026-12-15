import { BLITZ_BUILDING_TYPES, type BlitzBuilding, type BuildingType, type RealmLevels } from "@bibliothecadao/types";
import { nativeBlitzBuildingConstants as raises } from "../../../../contracts/l3/world-native/schema/balance.gen";
import { configManager } from "../managers/config-manager";

export const raisedBuilding = (building: BuildingType): BuildingType | undefined =>
  raises.RAISED_TO[building - 1] || undefined;

export const castleForBuilding = (building: BuildingType): RealmLevels => raises.CASTLE_FOR[building - 1]!;

export const buildingLine = (first: BuildingType): BuildingType[] => {
  if (!configManager.isCommandEnabled("RaiseBuilding")) return [first];
  const line: BuildingType[] = [];
  for (let level: BuildingType | undefined = first; level !== undefined; level = raisedBuilding(level))
    line.push(level);
  return line;
};

export const raisedLineOf = (building: BuildingType): BlitzBuilding | undefined =>
  BLITZ_BUILDING_TYPES.find((first) => {
    const line = buildingLine(first);
    return line.length > 1 && line.includes(building);
  });
