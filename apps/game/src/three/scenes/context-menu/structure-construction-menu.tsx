import { buildingMeaning } from "@/ui/design-system/domain-icon-meaning";
import { iconUrl, resourceMeaning } from "@/ui/design-system/icon-meaning";
import { LeftView } from "@/types";
import { getGameModeConfig } from "@/config/game-modes";
import { ContextMenuAction } from "@/types/context-menu";
import type { ReactNode } from "react";
import { Icon, type IconMeaning } from "@/ui/design-system/icon";
import { HudChip } from "@/ui/design-system/kit/hud-elements";
import { resolveConstructionBuildability } from "@bibliothecadao/eternum/automation";
import type { GameClientSetup as SetupResult } from "@bibliothecadao/eternum/game-client";
import { getRealmInfo, configManager, getEntityName, resolveUseSimpleCost } from "@bibliothecadao/eternum";
import {
  BuildingType,
  buildingName,
  HexEntityInfo,
  ResourcesIds,
  findResourceById,
  getBuildingFromResource,
  resourceName,
  StructureType,
  structureName as structureKindName,
} from "@bibliothecadao/types";
import { getPlayerDisplayName } from "@/services/identity/player-profiles";
import { safeInteger } from "@bibliothecadao/eternum/game-client";
import { CONSTRUCTION_WORDS } from "@/ui/design-system/kit/words";

type Store = SetupResult["store"];

interface CreateConstructionMenuParams {
  structure: HexEntityInfo;
  store: Store;
  simpleCostEnabled: boolean;
  selectConstructionBuilding: (building: BuildingType, view: LeftView, resource?: ResourcesIds) => void;
}

const romanToNumber: Record<string, string> = { I: "1", II: "2", III: "3" };

const militaryTierConfig: Array<{
  suffix: string;
  label: string;
  units: Array<{ label: string; building: BuildingType; resource: ResourcesIds }>;
}> = [
  {
    suffix: "tier-1",
    label: CONSTRUCTION_WORDS.tierOne,
    units: [
      {
        label: resourceName(ResourcesIds.Archer, false),
        building: BuildingType.ResourceArcherT1,
        resource: ResourcesIds.Archer,
      },
      {
        label: resourceName(ResourcesIds.Paladin, false),
        building: BuildingType.ResourcePaladinT1,
        resource: ResourcesIds.Paladin,
      },
      {
        label: resourceName(ResourcesIds.Knight, false),
        building: BuildingType.ResourceKnightT1,
        resource: ResourcesIds.Knight,
      },
    ],
  },
  {
    suffix: "tier-2",
    label: CONSTRUCTION_WORDS.tierTwo,
    units: [
      {
        label: resourceName(ResourcesIds.ArcherT2, false),
        building: BuildingType.ResourceArcherT2,
        resource: ResourcesIds.ArcherT2,
      },
      {
        label: resourceName(ResourcesIds.PaladinT2, false),
        building: BuildingType.ResourcePaladinT2,
        resource: ResourcesIds.PaladinT2,
      },
      {
        label: resourceName(ResourcesIds.KnightT2, false),
        building: BuildingType.ResourceKnightT2,
        resource: ResourcesIds.KnightT2,
      },
    ],
  },
  {
    suffix: "tier-3",
    label: CONSTRUCTION_WORDS.tierThree,
    units: [
      {
        label: resourceName(ResourcesIds.ArcherT3, false),
        building: BuildingType.ResourceArcherT3,
        resource: ResourcesIds.ArcherT3,
      },
      {
        label: resourceName(ResourcesIds.PaladinT3, false),
        building: BuildingType.ResourcePaladinT3,
        resource: ResourcesIds.PaladinT3,
      },
      {
        label: resourceName(ResourcesIds.KnightT3, false),
        building: BuildingType.ResourceKnightT3,
        resource: ResourcesIds.KnightT3,
      },
    ],
  },
];

const toSlug = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "-");

/** A building's painting as its menu item's lead; a disabled item dims it with the rest of the item. */
const createResourceIconComponent = (meaning: IconMeaning): ReactNode => <Icon name={meaning} size={16} />;

const createTierIconComponent = (tierLabel: string): ReactNode => <HudChip>{tierLabel}</HudChip>;

export const createConstructionMenu = ({
  structure,
  store,
  simpleCostEnabled: requestedSimpleCost,
  selectConstructionBuilding,
}: CreateConstructionMenuParams): ContextMenuAction => {
  const structureId = BigInt(structure.id);
  const idString = structureId.toString();
  const structureEntityId = safeInteger(structureId);
  const mode = getGameModeConfig();
  const frontier = mode.id === "frontier";
  const simpleCostEnabled = resolveUseSimpleCost(configManager.buildingCostMode, requestedSimpleCost);

  const realmInfo = getRealmInfo(structureEntityId, store, getPlayerDisplayName);
  const structureName = getEntityName(structureEntityId, store) ?? structureKindName(StructureType.Realm);

  const makeBuildingAction = ({
    suffix,
    label,
    icon,
    building,
    view,
    resource,
    iconComponent,
    disabled,
    hint,
  }: {
    suffix: string;
    label: string;
    icon?: string;
    building: BuildingType;
    view: LeftView;
    resource?: ResourcesIds;
    iconComponent?: ReactNode;
    disabled?: boolean;
    hint?: string;
  }): ContextMenuAction => ({
    id: `structure-${idString}-${suffix}`,
    label,
    icon,
    iconComponent,
    disabled,
    hint,
    onSelect: () => {
      if (disabled) {
        return;
      }
      selectConstructionBuilding(building, view, resource);
    },
  });

  const createActionWithAvailability = ({
    suffix,
    label,
    icon,
    building,
    resource,
    iconResource,
  }: {
    suffix: string;
    label: string;
    icon?: string;
    building: BuildingType;
    resource?: ResourcesIds;
    iconResource: IconMeaning;
  }): ContextMenuAction | null => {
    const buildability = resolveConstructionBuildability({
      entityId: structureEntityId,
      buildingType: building,
      useSimpleCost: simpleCostEnabled,
      store,
      realm: realmInfo,
      mode,
    });
    const canBuild = buildability.canSubmit;

    return makeBuildingAction({
      suffix,
      label,
      icon,
      building,
      view: LeftView.ConstructionView,
      resource,
      iconComponent: createResourceIconComponent(iconResource),
      disabled: !canBuild,
      hint: buildability.reason,
    });
  };

  const realmResourceActions: ContextMenuAction[] = (realmInfo?.resources ?? [])
    .map((resourceId) => {
      const typedResourceId = resourceId as ResourcesIds;
      const building = getBuildingFromResource(typedResourceId);
      const resource = findResourceById(typedResourceId);

      if (!building || !resource) {
        return null;
      }

      const icon = iconUrl(resourceMeaning(typedResourceId));

      return createActionWithAvailability({
        suffix: `resource-${resourceId}`,
        label: resourceName(typedResourceId, frontier),
        icon,
        building,
        resource: typedResourceId,
        iconResource: resourceMeaning(typedResourceId),
      });
    })
    .filter((action): action is ContextMenuAction => action !== null);

  const economicActions: ContextMenuAction[] = [
    { suffix: "economic-farm", building: BuildingType.ResourceWheat, resource: ResourcesIds.Wheat },
    { suffix: "economic-workers-hut", building: BuildingType.WorkersHut },
    { suffix: "economic-storehouse", building: BuildingType.Storehouse },
    { suffix: "economic-market", building: BuildingType.ResourceDonkey, resource: ResourcesIds.Donkey },
  ]
    // Each named and painted as every card, list and build order names and paints it.
    .map((economic) =>
      createActionWithAvailability({
        ...economic,
        label: buildingName(economic.building, frontier),
        iconResource: buildingMeaning(economic.building, frontier),
      }),
    )
    .filter((action): action is ContextMenuAction => action !== null);

  const militaryTierActions: ContextMenuAction[] = militaryTierConfig.map(({ suffix, label, units }) => {
    const tierNumber = suffix.match(/\d+/)?.[0];
    const romanMatch = label.match(/Tier\s+(I{1,3})/i);
    const fromRoman = romanMatch ? romanToNumber[romanMatch[1].toUpperCase()] : undefined;
    const tierLabel = tierNumber ? `T${tierNumber}` : fromRoman ? `T${fromRoman}` : label.replace(/Tier\s+/i, "T");
    const requiresStandardMode = suffix !== "tier-1";
    const tierDisabled = requiresStandardMode && simpleCostEnabled;

    return {
      id: `structure-${idString}-military-${suffix}`,
      label,
      iconComponent: createTierIconComponent(tierLabel),
      childTitle: CONSTRUCTION_WORDS.tierUnits(label),
      childSubtitle: structureName,
      onSelect: () => {},
      disabled: tierDisabled,
      hint: tierDisabled ? CONSTRUCTION_WORDS.laborModeOnly : undefined,
      children: units
        .map(({ label: unitLabel, building, resource }) => {
          return createActionWithAvailability({
            suffix: `military-${suffix}-${toSlug(unitLabel)}`,
            label: unitLabel,
            icon: iconUrl(resourceMeaning(resource)),
            building,
            resource,
            iconResource: resourceMeaning(resource),
          });
        })
        .filter((action): action is ContextMenuAction => action !== null),
    };
  });

  const constructionCategories: ContextMenuAction[] = [
    {
      id: `structure-${idString}-construction-resources`,
      label: CONSTRUCTION_WORDS.resourceBuildings,
      icon: iconUrl("resources"),
      childTitle: CONSTRUCTION_WORDS.resourceBuildings,
      childSubtitle: structureName,
      onSelect: () => {},
      children: realmResourceActions.length > 0 ? realmResourceActions : undefined,
      disabled: realmResourceActions.length === 0,
    },
    {
      id: `structure-${idString}-construction-economic`,
      label: CONSTRUCTION_WORDS.economicBuildings,
      icon: iconUrl("build"),
      childTitle: CONSTRUCTION_WORDS.economicBuildings,
      childSubtitle: structureName,
      onSelect: () => {},
      children: economicActions,
    },
    {
      id: `structure-${idString}-construction-military`,
      label: CONSTRUCTION_WORDS.militaryBuildings,
      icon: iconUrl("military"),
      childTitle: CONSTRUCTION_WORDS.selectTier,
      childSubtitle: structureName,
      onSelect: () => {},
      children: militaryTierActions,
    },
  ].filter((action) => !action.children || action.children.length > 0);

  const constructionAction: ContextMenuAction = {
    id: `structure-${idString}-construction`,
    label: CONSTRUCTION_WORDS.construction,
    icon: iconUrl("build"),
    childTitle: CONSTRUCTION_WORDS.selectCategory,
    childSubtitle: structureName,
    children: constructionCategories,
    onSelect: () => {},
  };

  return constructionAction;
};
