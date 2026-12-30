import { frontierPaintedBuildingPath } from "../structures/frontier-painted-buildings";
import { isProceduralOutpostKitPath, OUTPOST_PATHS } from "../structures/outpost-kit";
import { isBaseRealmKitPath } from "../structures/base-realm-kit";
import { REALM_PATHS } from "../structures/realm-design";
import { StructureProgress } from "@bibliothecadao/eternum";
import {
  BuildingType,
  RealmLevelNames,
  RealmLevels,
  ResourceMiningTypes,
  ResourcesIds,
  StructureType,
  MineKinds,
} from "@bibliothecadao/types";
import { Color } from "three";
import { HyperstructureTypesNames } from "../types";
import { HYPERSTRUCTURE_MODEL_PATH } from "../structures/hyperstructure-design";
import { PROCEDURAL_RIFT_PATH, PROCEDURAL_RIFT_TILE_PATH } from "../structures/reward-tile-kit";
import { FALLEN_REALM_MODEL_PATHS, SUPPLY_POST_MODEL_PATH } from "../structures/frontier-beast";
import { modelPath } from "../utils/model-url";

export const HEX_SIZE = 1;

export const PREVIEW_BUILD_COLOR_VALID = 0x00a300;
export const PREVIEW_BUILD_COLOR_INVALID = 0xff0000;

const BUILDINGS_MODELS_PATH = modelPath("new-buildings-opt/");

enum BuildingFilenames {
  Bank = "bank.glb",
  ArcheryRange = "archerrange.glb",
  Barracks = "barracks.glb",
  Castle = "castle1.glb",
  Farm = "farm.glb",
  FishingVillage = "fishery.glb",
  FragmentMine = "mine.glb",
  Market = "market.glb",
  Resource = "mine.glb",
  Stable = "stable.glb",
  Storehouse = "storehouse.glb",
  WorkersHut = "workers_hut.glb",
  Workshop = "workshop.glb",
  Forge = "forge.glb",
  Mine = "mine.glb",
  LumberMill = "lumber_mill.glb",
  Dragonhide = "dragonhide.glb",
}

export const RiftModelPath = PROCEDURAL_RIFT_PATH;
const RIFT_MODEL_PATH = RiftModelPath;

export const VILLAGE_MODEL_PATH: string = OUTPOST_PATHS.village;
export const CAMP_MODEL_PATH: string = OUTPOST_PATHS.camp;
export const REALM_MODEL_PATHS = {
  [RealmLevelNames.Settlement]: REALM_PATHS[0],
  [RealmLevelNames.City]: REALM_PATHS[1],
  [RealmLevelNames.Kingdom]: REALM_PATHS[2],
  [RealmLevelNames.Empire]: REALM_PATHS[3],
} as const;

export function isRealmModelPath(path: string): boolean {
  return isBaseRealmKitPath(path) || REALM_PATHS.includes(path);
}

export function isSettlementModelPath(path: string): boolean {
  return isProceduralOutpostKitPath(path) || path === SUPPLY_POST_MODEL_PATH || isRealmModelPath(path);
}

export function settlementModelKind(path: string): "realm" | "village" {
  return isRealmModelPath(path) || path === SUPPLY_POST_MODEL_PATH ? "realm" : "village";
}

export const structureTypeToBuildingType: Record<StructureType, BuildingType> = {
  [StructureType.Bank]: BuildingType.ResourceDonkey,
  [StructureType.Realm]: BuildingType.ResourceLabor,
  [StructureType.Mine]: BuildingType.ResourceAncientFragment,
  [StructureType.Hyperstructure]: BuildingType.ResourceLabor,
  [StructureType.Village]: BuildingType.ResourceLabor,
  [StructureType.Camp]: BuildingType.ResourceLabor,
  [StructureType.Rift]: BuildingType.ResourceEssence,
  [StructureType.Ruin]: BuildingType.ResourceLabor,
  [StructureType.Beasts]: BuildingType.ResourceLabor,
  [StructureType.DeepSite]: BuildingType.ResourceLabor,
  [StructureType.VeilBoss]: BuildingType.ResourceLabor,
  [StructureType.DeepShadow]: BuildingType.ResourceLabor,
};

export const castleLevelToRealmCastle: Record<RealmLevels, RealmLevelNames> = {
  [RealmLevels.Settlement]: RealmLevelNames.Settlement,
  [RealmLevels.City]: RealmLevelNames.City,
  [RealmLevels.Kingdom]: RealmLevelNames.Kingdom,
  [RealmLevels.Empire]: RealmLevelNames.Empire,
};

export const hyperstructureStageToModel: Record<StructureProgress, HyperstructureTypesNames> = {
  [StructureProgress.STAGE_1]: HyperstructureTypesNames.STAGE_1,
  [StructureProgress.STAGE_2]: HyperstructureTypesNames.STAGE_2,
  [StructureProgress.STAGE_3]: HyperstructureTypesNames.STAGE_3,
};

export enum BUILDINGS_GROUPS {
  BUILDINGS = "buildings",
  RESOURCES_MINING = "resources_mining",
  HYPERSTRUCTURE = "hyperstructure",
  REALMS = "realms",
  VILLAGE = "village",
}

export type BUILDINGS_CATEGORIES_TYPES =
  | BuildingType
  | ResourceMiningTypes
  | RealmLevelNames
  | HyperstructureTypesNames
  | StructureType.Village
  | StructureType.Camp;

export const buildingModelPaths = () => {
  return {
    [BUILDINGS_GROUPS.BUILDINGS]: {
      [BuildingType.None]: BUILDINGS_MODELS_PATH + BuildingFilenames.Farm,
      [BuildingType.ResourceArcherT1]: BUILDINGS_MODELS_PATH + BuildingFilenames.ArcheryRange,
      [BuildingType.ResourceArcherT2]: BUILDINGS_MODELS_PATH + BuildingFilenames.ArcheryRange,
      [BuildingType.ResourceArcherT3]: BUILDINGS_MODELS_PATH + BuildingFilenames.ArcheryRange,
      [BuildingType.ResourceKnightT1]: BUILDINGS_MODELS_PATH + BuildingFilenames.Barracks,
      [BuildingType.ResourceKnightT2]: BUILDINGS_MODELS_PATH + BuildingFilenames.Barracks,
      [BuildingType.ResourceKnightT3]: BUILDINGS_MODELS_PATH + BuildingFilenames.Barracks,
      [BuildingType.ResourcePaladinT1]: BUILDINGS_MODELS_PATH + BuildingFilenames.Stable,
      [BuildingType.ResourcePaladinT2]: BUILDINGS_MODELS_PATH + BuildingFilenames.Stable,
      [BuildingType.ResourcePaladinT3]: BUILDINGS_MODELS_PATH + BuildingFilenames.Stable,
      [BuildingType.ResourceLabor]: BUILDINGS_MODELS_PATH + BuildingFilenames.Workshop,
      [BuildingType.ResourceWheat]: BUILDINGS_MODELS_PATH + BuildingFilenames.Farm,
      [BuildingType.ResourceFish]: BUILDINGS_MODELS_PATH + BuildingFilenames.FishingVillage,
      [BuildingType.ResourceAncientFragment]: BUILDINGS_MODELS_PATH + BuildingFilenames.FragmentMine,
      [BuildingType.ResourceEssence]: PROCEDURAL_RIFT_TILE_PATH,
      [BuildingType.ResourceDonkey]: BUILDINGS_MODELS_PATH + BuildingFilenames.Market,
      [BuildingType.Storehouse]: BUILDINGS_MODELS_PATH + BuildingFilenames.Storehouse,
      [BuildingType.WorkersHut]: BUILDINGS_MODELS_PATH + BuildingFilenames.WorkersHut,
      [BuildingType.ResourceDragonhide]: BUILDINGS_MODELS_PATH + BuildingFilenames.Dragonhide,
      [BuildingType.ResourceResearch]: BUILDINGS_MODELS_PATH + BuildingFilenames.Castle,
      [BuildingType.RationsDepot]: frontierPaintedBuildingPath(BuildingType.RationsDepot)!,
      [BuildingType.SupplyYard]: BUILDINGS_MODELS_PATH + BuildingFilenames.Market,
      [BuildingType.ScoutsLodge]: BUILDINGS_MODELS_PATH + BuildingFilenames.Stable,
      [BuildingType.ConscriptionCamp]: BUILDINGS_MODELS_PATH + BuildingFilenames.Barracks,
      [BuildingType.LaborStore]: frontierPaintedBuildingPath(BuildingType.LaborStore)!,
      [BuildingType.WheatStore]: frontierPaintedBuildingPath(BuildingType.WheatStore)!,
      [BuildingType.TroopStore]: frontierPaintedBuildingPath(BuildingType.TroopStore)!,
      [BuildingType.Pond]: frontierPaintedBuildingPath(BuildingType.Pond)!,
      [BuildingType.Garden]: frontierPaintedBuildingPath(BuildingType.Garden)!,
      [BuildingType.Meadow]: frontierPaintedBuildingPath(BuildingType.Meadow)!,
      [BuildingType.Orchard]: frontierPaintedBuildingPath(BuildingType.Orchard)!,
      [BuildingType.Grove]: frontierPaintedBuildingPath(BuildingType.Grove)!,
      [BuildingType.Pasture]: frontierPaintedBuildingPath(BuildingType.Pasture)!,
      [BuildingType.DonkeyStable]: frontierPaintedBuildingPath(BuildingType.DonkeyStable)!,
      [BuildingType.Armory]: frontierPaintedBuildingPath(BuildingType.Armory)!,
      [BuildingType.Tavern]: frontierPaintedBuildingPath(BuildingType.Tavern)!,
    },
    [BUILDINGS_GROUPS.RESOURCES_MINING]: {
      [ResourceMiningTypes.Forge]: BUILDINGS_MODELS_PATH + BuildingFilenames.Forge,
      [ResourceMiningTypes.Mine]: BUILDINGS_MODELS_PATH + BuildingFilenames.Mine,
      [ResourceMiningTypes.LumberMill]: BUILDINGS_MODELS_PATH + BuildingFilenames.LumberMill,
      [ResourceMiningTypes.Dragonhide]: BUILDINGS_MODELS_PATH + BuildingFilenames.Dragonhide,
    },
    [BUILDINGS_GROUPS.REALMS]: REALM_MODEL_PATHS,
    [BUILDINGS_GROUPS.VILLAGE]: {
      [StructureType.Village]: VILLAGE_MODEL_PATH,
      [StructureType.Camp]: CAMP_MODEL_PATH,
    },
    [BUILDINGS_GROUPS.HYPERSTRUCTURE]: {
      [HyperstructureTypesNames.STAGE_1]: HYPERSTRUCTURE_MODEL_PATH,
      [HyperstructureTypesNames.STAGE_2]: HYPERSTRUCTURE_MODEL_PATH,
      [HyperstructureTypesNames.STAGE_3]: HYPERSTRUCTURE_MODEL_PATH,
    },
  };
};

export function getStructureModelPaths(): Record<StructureType, string[]> {
  return {
    [StructureType.Realm]: REALM_PATHS,
    [StructureType.Hyperstructure]: [HYPERSTRUCTURE_MODEL_PATH],
    [StructureType.Bank]: [BUILDINGS_MODELS_PATH + BuildingFilenames.Bank],
    [StructureType.Mine]: Object.values(MineKinds).map((kind) => kind.model),
    [StructureType.Village]: [VILLAGE_MODEL_PATH],
    [StructureType.Camp]: [CAMP_MODEL_PATH],
    [StructureType.Rift]: [RIFT_MODEL_PATH],
    [StructureType.Ruin]: [...FALLEN_REALM_MODEL_PATHS],
    [StructureType.Beasts]: [],
    [StructureType.DeepSite]: [],
    [StructureType.VeilBoss]: [SUPPLY_POST_MODEL_PATH],
    [StructureType.DeepShadow]: [],
  };
}

export const MinesMaterialsParams: Record<number, { color: Color; emissive: Color; emissiveIntensity: number }> = {
  [ResourcesIds.Copper]: {
    color: new Color(0.86, 0.26, 0.0),
    emissive: new Color(6.71, 0.25, 0.08),
    emissiveIntensity: 5.9,
  },
  [ResourcesIds.ColdIron]: {
    color: new Color(0.69, 0.63, 0.99),
    emissive: new Color(0.76, 1.63, 6.82),
    emissiveIntensity: 5.9,
  },
  [ResourcesIds.Ignium]: {
    color: new Color(0.97, 0.03, 0.03),
    emissive: new Color(6.31, 0.13, 0.04),
    emissiveIntensity: 8.6,
  },
  [ResourcesIds.Gold]: {
    color: new Color(0.99, 0.83, 0.3),
    emissive: new Color(9.88, 6.79, 3.02),
    emissiveIntensity: 4.9,
  },
  [ResourcesIds.Silver]: {
    color: new Color(0.93, 0.93, 0.93),
    emissive: new Color(3.55, 3.73, 5.51),
    emissiveIntensity: 8.6,
  },
  [ResourcesIds.AlchemicalSilver]: {
    color: new Color(0.93, 0.93, 0.93),
    emissive: new Color(1.87, 4.57, 9.33),
    emissiveIntensity: 8.4,
  },
  [ResourcesIds.Adamantine]: {
    color: new Color(0.0, 0.27, 1.0),
    emissive: new Color(1.39, 0.52, 8.16),
    emissiveIntensity: 10,
  },
  [ResourcesIds.Diamonds]: {
    color: new Color(1.6, 1.47, 1.96),
    emissive: new Color(0.8, 0.73, 5.93),
    emissiveIntensity: 0.2,
  },
  [ResourcesIds.Sapphire]: {
    color: new Color(0.23, 0.5, 0.96),
    emissive: new Color(0, 0, 5.01),
    emissiveIntensity: 2.5,
  },
  [ResourcesIds.Ruby]: {
    color: new Color(0.86, 0.15, 0.15),
    emissive: new Color(2.59, 0.0, 0.0),
    emissiveIntensity: 4,
  },
  [ResourcesIds.DeepCrystal]: {
    color: new Color(1.21, 2.7, 3.27),
    emissive: new Color(0.58, 0.77, 3),
    emissiveIntensity: 5,
  },
  [ResourcesIds.TwilightQuartz]: {
    color: new Color(0.43, 0.16, 0.85),
    emissive: new Color(0.0, 0.03, 4.25),
    emissiveIntensity: 5.7,
  },
  [ResourcesIds.EtherealSilica]: {
    color: new Color(0.06, 0.73, 0.51),
    emissive: new Color(0.0, 0.12, 0.0),
    emissiveIntensity: 2,
  },
  [ResourcesIds.Stone]: {
    color: new Color(0.38, 0.38, 0.38),
    emissive: new Color(0, 0, 0),
    emissiveIntensity: 0,
  },
  [ResourcesIds.Coal]: {
    color: new Color(0.18, 0.18, 0.18),
    emissive: new Color(0, 0, 0),
    emissiveIntensity: 0,
  },
  [ResourcesIds.Obsidian]: {
    color: new Color(0.06, 0.06, 0.06),
    emissive: new Color(0, 0, 0),
    emissiveIntensity: 1,
  },
  [ResourcesIds.TrueIce]: {
    color: new Color(3.0, 3.0, 3.8),
    emissive: new Color(1.0, 1.0, 1),
    emissiveIntensity: 4,
  },
  [ResourcesIds.AncientFragment]: {
    color: new Color(0.25, 0.45, 0.15),
    emissive: new Color(0.0, 0.5, 0.03),
    emissiveIntensity: 0.8,
  },
};

export { SPIRE_MODEL_PATH } from "../structures/spire-kit";
