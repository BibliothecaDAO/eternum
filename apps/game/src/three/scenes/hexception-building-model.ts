import { ResourceIdToMiningType, StructureProgress } from "@bibliothecadao/eternum";
import {
  type AspectId,
  BUILDINGS_CENTER,
  BuildingType,
  buildingName,
  RealmLevels,
  ResourceMiningTypes,
  ResourcesIds,
  StructureType,
  structureName,
} from "@bibliothecadao/types";
import { byStructureCategory } from "@/lib/structure-category-table";
import { isVillageLikeStructureCategory } from "@/lib/structure-type-utils";
import {
  BUILDINGS_GROUPS,
  type BUILDINGS_CATEGORIES_TYPES,
  castleLevelToRealmCastle,
  hyperstructureStageToModel,
} from "../constants/scene-constants";
import { buildingTierModelPath } from "../structures/building-tiers";
import { frontierPaintedBuildingPath } from "../structures/frontier-painted-buildings";
import { joinedNaturePath } from "../structures/nature-kit";
import { REALM_PATHS, realmModelIndex } from "../structures/realm-design";
import { words } from "@/ui/design-system/kit/words";

export interface BoardBuilding {
  category: BUILDINGS_CATEGORIES_TYPES;
  col: number;
  row: number;
  resource?: ResourcesIds;
  structureType?: StructureType | null;
  tier?: number;
}

/** Labor is shared by Workshops and the board's keep; position identifies the keep. */
export function isCentralKeep(building: BoardBuilding): boolean {
  return building.col === BUILDINGS_CENTER[0] && building.row === BUILDINGS_CENTER[1];
}

export interface BuildingModelSelection {
  group: BUILDINGS_GROUPS;
  type: BUILDINGS_CATEGORIES_TYPES;
  /** The tier's own model, for a building upgraded past tier I. */
  tierPath?: string;
  joins?: number;
}

/**
 * What the keep on a structure's board is called, by the structure's category: the realm's castle by its level, the
 * game mode's word for a village, or a name of its own. A new category fails typecheck here until it has one.
 */
const KEEP_NAMES: Record<StructureType, string> = {
  [StructureType.Realm]: "realm-castle",
  [StructureType.Village]: "village",
  [StructureType.Camp]: "village",
  [StructureType.Bank]: "Bank",
  [StructureType.Hyperstructure]: "Hyperstructure",
  [StructureType.Mine]: "Mine",
  [StructureType.Rift]: "Rift",
  [StructureType.Ruin]: "Ruin",
  [StructureType.Beasts]: "Beasts",
  [StructureType.DeepSite]: "Hyperstructure",
  [StructureType.VeilBoss]: "Beasts",
  [StructureType.DeepShadow]: "Beasts",
};

export function getBuildingDisplayName(
  building: BoardBuilding,
  stage: RealmLevels | StructureProgress,
  villageLabel: string,
  frontier: boolean,
): string {
  const buildingType = building.category as BuildingType;

  if (buildingType === BuildingType.None) {
    return words.slotEmpty;
  }

  if (buildingType === BuildingType.ResourceAncientFragment) {
    return structureName(StructureType.Mine, 2);
  }

  if (buildingType === BuildingType.ResourceLabor) {
    if (!isCentralKeep(building)) return buildingName(BuildingType.ResourceLabor, frontier);
    // The board of a structure whose category is not known yet shows a plain keep.
    if (building.structureType == null) return words.castle;
    const keep = byStructureCategory(KEEP_NAMES, building.structureType, "keep name", words.castle);
    if (keep === "realm-castle") return castleLevelToRealmCastle[stage as RealmLevels] ?? words.castle;
    return keep === "village" ? villageLabel : keep;
  }

  return buildingName(buildingType, frontier);
}

export function resolveBuildingModelSelection(
  building: BoardBuilding,
  context: {
    stage: RealmLevels | StructureProgress;
    mainStructureType?: StructureType;
    wonder: boolean;
    aspect?: AspectId | null;
    frontier?: boolean;
    realmSkin?: number | null;
    joins?: number;
  },
): BuildingModelSelection {
  const { stage, mainStructureType, wonder } = context;
  let group: BUILDINGS_GROUPS;
  let type: BUILDINGS_CATEGORIES_TYPES;

  if (building.resource && (building.resource < 23 || building.resource === ResourcesIds.AncientFragment)) {
    group = BUILDINGS_GROUPS.RESOURCES_MINING;
    type = ResourceIdToMiningType[building.resource] as ResourceMiningTypes;
  } else {
    group = BUILDINGS_GROUPS.BUILDINGS;
    type = building.category;
  }

  if (group === BUILDINGS_GROUPS.BUILDINGS && type === BuildingType.ResourceLabor && isCentralKeep(building)) {
    group = BUILDINGS_GROUPS.REALMS;
    type = castleLevelToRealmCastle[stage];
  }

  if (context.joins) {
    const alone = frontierPaintedBuildingPath(type as BuildingType)!;
    return { group, type, tierPath: joinedNaturePath(alone, context.joins), joins: context.joins };
  }

  const isCenterBuilding = isCentralKeep(building);
  if (isCenterBuilding && isVillageLikeStructureCategory(mainStructureType)) {
    group = BUILDINGS_GROUPS.VILLAGE;
    type = mainStructureType as StructureType.Village | StructureType.Camp;
  }

  if (building.structureType === StructureType.Hyperstructure) {
    group = BUILDINGS_GROUPS.HYPERSTRUCTURE;
    type = hyperstructureStageToModel[stage as StructureProgress];
  }

  const resolvedRealmIndex =
    group === BUILDINGS_GROUPS.REALMS ? realmModelIndex(stage, wonder, context.aspect, context.realmSkin) : -1;
  const tierPath =
    group === BUILDINGS_GROUPS.REALMS && resolvedRealmIndex !== stage
      ? REALM_PATHS[resolvedRealmIndex]
      : group === BUILDINGS_GROUPS.BUILDINGS
        ? context.frontier
          ? (building.tier ?? 1) > 1
            ? (frontierPaintedBuildingPath(type as BuildingType, building.tier) ??
              buildingTierModelPath(type as BuildingType, building.tier))
            : undefined
          : buildingTierModelPath(type as BuildingType, building.tier)
        : undefined;
  return { group, type, tierPath };
}
