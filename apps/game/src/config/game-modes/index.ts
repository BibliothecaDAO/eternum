import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { configManager, getEntityInfo, getStructureName, nativeGameModeOfFamily } from "@bibliothecadao/eternum";
import {
  BuildingType,
  isFrontierBuilding,
  type ContractAddress,
  type ID,
  StructureType,
  structureName,
  structurePlural,
} from "@bibliothecadao/types";

export type GameModeId = ReturnType<typeof nativeGameModeOfFamily>;

export interface GameModeConfig {
  id: GameModeId;
  displayName: string;
  labels: {
    realm: string;
    realms: string;
    village: string;
    villages: string;
  };
  ui: {
    showAutomation: boolean;
    /**
     * The build pickers beside a plot's own sheet: the scene's popover on an empty plot and the realm menu's
     * Construction entry. Frontier builds only from its build sheet on a tapped plot.
     */
    showBuildMenus: boolean;
  };
  rules: {
    isBuildingTypeAllowed: (key: string) => boolean;
  };
  structure: {
    getName: typeof getStructureName;
    getTypeName: (structureType: StructureType, mineKind?: number) => string | undefined;
    getEntityInfo: (
      entityId: ID,
      playerAccount: ContractAddress | null,
      store: NativeFactStore,
    ) => ReturnType<typeof getEntityInfo>;
  };
}

const BASE_BUILDING_EXCLUSIONS = new Set<string>([
  // Frontier's training buildings stand only on its realm boards.
  "RationsDepot",
  "SupplyYard",
  "ScoutsLodge",
  "ConscriptionCamp",
  "Resource",
  "Castle",
  "Bank",
  "FragmentMine",
  "None",
  "Settlement",
  "Hyperstructure",
  "Storehouse",
]);

export const BLITZ_BUILDING_EXCLUSIONS = new Set<keyof typeof BuildingType>(["ResourceFish", "ResourceResearch"]);

const buildStructureHelpers = () => ({
  // A mode names the active game's structures, from the active game's facts.
  getName: getStructureName,
  getTypeName: (type: StructureType, mineKind?: number) => structureName(type, mineKind),
  getEntityInfo: (entityId: ID, playerAccount: ContractAddress | null, store: NativeFactStore) =>
    getEntityInfo(entityId, playerAccount, store),
});

const buildBuildingRule = (extraExclusions: Set<string>) => (key: string) => {
  if (!key || !Number.isNaN(Number(key))) return false;
  if (BASE_BUILDING_EXCLUSIONS.has(key)) return false;
  if (extraExclusions.has(key)) return false;
  return key in BuildingType;
};

const blitzConfig: GameModeConfig = {
  id: "blitz",
  displayName: "Blitz",
  labels: {
    realm: "Realm",
    realms: "Realms",
    village: "Camp",
    villages: "Camps",
  },
  ui: {
    showAutomation: true,
    showBuildMenus: true,
  },
  rules: {
    isBuildingTypeAllowed: buildBuildingRule(BLITZ_BUILDING_EXCLUSIONS),
  },
  structure: buildStructureHelpers(),
};

const frontierConfig: GameModeConfig = {
  ...blitzConfig,
  id: "frontier",
  displayName: "Frontier",
  structure: buildStructureHelpers(),
  labels: {
    ...blitzConfig.labels,
    village: structureName(StructureType.Camp),
    villages: structurePlural(StructureType.Camp),
  },
  ui: {
    ...blitzConfig.ui,
    showAutomation: false,
    showBuildMenus: false,
    // A Frontier session opens on the realm, where the day's first build and deploy happen.
  },
  rules: {
    isBuildingTypeAllowed: (key) =>
      Object.entries(BuildingType).some(
        ([name, value]) => name === key && typeof value === "number" && isFrontierBuilding(value),
      ),
  },
};

const GAME_MODE_CONFIGS: Record<GameModeId, GameModeConfig> = {
  frontier: frontierConfig,
  blitz: blitzConfig,
};

export function getGameModeConfig(family = configManager.getFamily()): GameModeConfig {
  return GAME_MODE_CONFIGS[nativeGameModeOfFamily(family)];
}
export const getGameModeId = (): GameModeId => getGameModeConfig().id;
