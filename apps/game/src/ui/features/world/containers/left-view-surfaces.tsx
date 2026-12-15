import { canIssueOrders } from "@/utils/can-issue-orders";
import { useGameModeConfig } from "@/config/game-modes/use-game-mode-config";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { resolveLeftViewSurface } from "./left-view-policy";
import { LeftView } from "@/types";
import { PopoverPanel } from "@/ui/design-system/molecules/popover";
import { BaseSheet } from "@/ui/features/settlement/base/base-sheet";
import { categoryCan } from "@/ui/lib/structure-capabilities";
import { MilitaryModal } from "@/ui/features/world/containers/military-modal";
import { StructureEditPopup } from "@/ui/features/world/components/structure-edit-popup";
import { setEntityNameLocalStorage, configManager } from "@bibliothecadao/eternum";
import { useNativeRow } from "@/hooks/helpers/use-native-facts";
import { useFactView } from "@/hooks/use-fact-view";
import { playerStructuresView } from "@/sync/fact-views";
import { type ID } from "@bibliothecadao/types";
import { memo, useCallback } from "react";
import { safeInteger } from "@bibliothecadao/eternum/game-client";
import { words } from "@/ui/design-system/kit/words";

/**
 * The view surfaces — `leftNavigationView` is their open state; each is one popover panel whose frame (header
 * strip, close) is the shared one. The work surfaces hang from the top centre on every layout, desktop or compact.
 */
export const LeftViewSurfaces = memo(() => {
  const ordersAllowed = useUIStore(canIssueOrders);
  if (!ordersAllowed) return null;
  return (
    <>
      <ActiveViewSurface />
      <StructureEditSurface />
    </>
  );
});

LeftViewSurfaces.displayName = "LeftViewSurfaces";

const ActiveViewSurface = () => {
  const surface = useUIStore((state) => resolveLeftViewSurface(state.leftNavigationView));
  const setView = useUIStore((state) => state.setLeftNavigationView);
  const structureEntityId = useUIStore((state) => state.structureEntityId);
  // Esc handling lives inside each view's popover panel, so we don't double-bind it here.
  const closeView = useCallback(() => setView(LeftView.None), [setView]);

  if (surface === "build") {
    return <BaseSurface structureEntityId={structureEntityId} onClose={closeView} />;
  }
  if (surface === "military") {
    return (
      <PopoverPanel
        id="military"
        ariaLabel={words.military}
        anchor="top-center"
        className="w-auto p-0"
        onDismiss={closeView}
      >
        <MilitaryModal structureEntityId={structureEntityId} />
      </PopoverPanel>
    );
  }
  return null;
};

const BaseSurface = ({ structureEntityId, onClose }: { structureEntityId: ID; onClose: () => void }) => {
  const realm = useNativeRow("Structure", {
    game_id: configManager.getActiveGameId(),
    entity_id: structureEntityId,
  });
  const held = useFactView(playerStructuresView).some((structure) => structure.entityId === structureEntityId);
  return held && realm && categoryCan(realm.base.category, "builds") ? (
    <BaseSheet realm={realm} onClose={onClose} />
  ) : null;
};

const StructureEditSurface = () => {
  const mode = useGameModeConfig();
  const pendingRenameStructureEntityId = useUIStore((state) => state.pendingRenameStructureEntityId);
  const setPendingRenameStructureEntityId = useUIStore((state) => state.setPendingRenameStructureEntityId);
  const bumpStructureNameVersion = useUIStore((state) => state.bumpStructureNameVersion);

  const handleNameChange = useCallback(
    (entityId: ID, newName: string) => {
      setEntityNameLocalStorage(entityId, newName);
      setPendingRenameStructureEntityId(null);
      bumpStructureNameVersion();
    },
    [bumpStructureNameVersion, setPendingRenameStructureEntityId],
  );

  const pendingRenameStructure = useNativeRow(
    "Structure",
    pendingRenameStructureEntityId === null
      ? undefined
      : { game_id: configManager.getActiveGameId(), entity_id: pendingRenameStructureEntityId },
  );
  const pendingRenameMetadata = pendingRenameStructure ? mode.structure.getName(pendingRenameStructure) : null;
  const editingStructureId =
    pendingRenameStructureEntityId !== null ? safeInteger(pendingRenameStructureEntityId) : null;

  if (pendingRenameStructureEntityId === null || !pendingRenameMetadata || editingStructureId === null) return null;

  return (
    <PopoverPanel
      id="structure-edit"
      ariaLabel={words.structurePanel.editStructure}
      anchor="top-center"
      className="w-auto p-0"
      onDismiss={() => setPendingRenameStructureEntityId(null)}
    >
      <StructureEditPopup
        currentName={pendingRenameMetadata.name}
        originalName={pendingRenameMetadata.originalName ?? pendingRenameMetadata.name}
        onConfirm={(newName) => handleNameChange(editingStructureId, newName)}
        onCancel={() => setPendingRenameStructureEntityId(null)}
      />
    </PopoverPanel>
  );
};
