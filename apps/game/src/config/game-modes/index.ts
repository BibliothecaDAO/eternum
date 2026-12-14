import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import {
  blitzFindGains,
  configManager,
  getEntityInfo,
  getStructureName,
  nativeGameModeOfFamily,
} from "@bibliothecadao/eternum";
import {
  BLITZ_BUILDING_TYPES,
  BuildingType,
  FRONTIER_BUILDING_TYPES,
  blitzStructureName,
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
    findGains: (...find: Parameters<typeof blitzFindGains>) => ReturnType<typeof blitzFindGains>;
    getEntityInfo: (
      entityId: ID,
      playerAccount: ContractAddress | null,
      store: NativeFactStore,
    ) => ReturnType<typeof getEntityInfo>;
  };
}

const buildStructureHelpers = () => ({
  // A mode names the active game's structures, from the active game's facts.
  getName: getStructureName,
  getTypeName: (type: StructureType, mineKind?: number) => structureName(type, mineKind),
  findGains: () => undefined,
  getEntityInfo: (entityId: ID, playerAccount: ContractAddress | null, store: NativeFactStore) =>
    getEntityInfo(entityId, playerAccount, store),
});

const raisesOnly =
  (buildings: readonly BuildingType[]): GameModeConfig["rules"]["isBuildingTypeAllowed"] =>
  (key) =>
    buildings.some((building) => BuildingType[building] === key);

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
    showBuildMenus: true,
  },
  rules: {
    isBuildingTypeAllowed: raisesOnly(BLITZ_BUILDING_TYPES),
  },
  structure: { ...buildStructureHelpers(), getTypeName: blitzStructureName, findGains: blitzFindGains },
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
    showBuildMenus: false,
    // A Frontier session opens on the realm, where the day's first build and deploy happen.
  },
  rules: {
    isBuildingTypeAllowed: raisesOnly(FRONTIER_BUILDING_TYPES),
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
