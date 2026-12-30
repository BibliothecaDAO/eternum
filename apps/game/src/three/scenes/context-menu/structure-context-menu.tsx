import { iconUrl } from "@/ui/design-system/icon-meaning";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { isAddressEqualToAccount } from "@/three/utils";
import { openArmyDeployment } from "@/ui/features/military/utils/open-army-deployment";
import type { GameClientSetup as SetupResult } from "@bibliothecadao/eternum/game-client";
import { configManager, getStructureName } from "@bibliothecadao/eternum";
import { HexEntityInfo, HexPosition } from "@bibliothecadao/types";
import { SceneName } from "../../types/common";
import { words } from "@/ui/design-system/kit/words";

type Store = SetupResult["store"];

interface OpenStructureContextMenuParams {
  event: MouseEvent;
  structure: HexEntityInfo;
  hexCoords: HexPosition;
  store: Store;
}

const resolveStructureTitle = (structure: HexEntityInfo, store: Store) => {
  const structureRow = store.get("Structure", { game_id: configManager.getActiveGameId(), entity_id: structure.id });
  return structureRow ? getStructureName(structureRow, store).name : "Structure";
};

export const openStructureContextMenu = ({ event, structure, hexCoords, store }: OpenStructureContextMenuParams) => {
  const uiStore = useUIStore.getState();
  const idString = structure.id.toString();
  const isOwner = isAddressEqualToAccount(structure.owner);

  const openArmyCreationModal = (isExplorer: boolean) => {
    if (!isOwner) {
      return;
    }
    uiStore.setStructureEntityId(structure.id);
    openArmyDeployment({ structureId: structure.id, isExplorer });
  };

  const actions = [
    {
      id: `structure-${idString}-attack`,
      label: words.deploy.createAttackArmy,
      icon: iconUrl("military"),
      onSelect: () => {
        openArmyCreationModal(true);
      },
    },
    // A defense army needs a guard slot, which only some games grant.
    ...(configManager.hasGuardSlots()
      ? [
          {
            id: `structure-${idString}-defense`,
            label: words.deploy.createDefenseArmy,
            icon: iconUrl("defend"),
            onSelect: () => {
              openArmyCreationModal(false);
            },
          },
        ]
      : []),
  ];
  // A menu offers a choice. A game whose realm has the one order (no guards, no build menus) gives it from its dock
  // and from the tiles beside the realm, so there the realm opens no menu.
  if (actions.length < 2) return;

  uiStore.openContextMenu({
    id: `structure-${idString}`,
    title: resolveStructureTitle(structure, store),
    subtitle: `(${hexCoords.col}, ${hexCoords.row})`,
    position: { x: event.clientX, y: event.clientY },
    scene: SceneName.WorldMap,
    metadata: {
      entityId: structure.id,
      entityType: "structure",
      hex: hexCoords,
    },
    actions,
  });
};
