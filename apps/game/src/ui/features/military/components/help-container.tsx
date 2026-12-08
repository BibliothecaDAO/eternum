import { usePopoverStore } from "@/hooks/store/use-popover-store";
import { configManager } from "@bibliothecadao/eternum";
import { ActorType, ID } from "@bibliothecadao/types";
import { useEffect, useMemo, useState } from "react";
import { TransferResourcesContainer } from "./transfer-resources-container";
import { TransferDirection } from "./transfer-troops/transfer-direction";
import { TransferTroopsContainer } from "./transfer-troops-container";
import { TROOP_TRANSFER_WORDS } from "@/ui/design-system/kit/words";

enum TransferType {
  Relics,
  Troops,
}

export const HelpContainer = ({
  selected,
  target,
  allowBothDirections = false,
}: {
  selected: {
    type: ActorType;
    id: ID;
    hex: { x: number; y: number };
  };
  target: {
    type: ActorType;
    id: ID;
    hex: { x: number; y: number };
  };
  allowBothDirections?: boolean;
}) => {
  // Only the transfers the game allows between these two entities get a tab.
  const between =
    selected.type === ActorType.Structure
      ? "from-structure"
      : target.type === ActorType.Structure
        ? "to-structure"
        : "armies";
  const transfers = useMemo(() => configManager.helpTransfers(between), [between]);
  const [transferType, setTransferType] = useState<TransferType>(
    transfers.includes("troops") ? TransferType.Troops : TransferType.Relics,
  );
  const [swapped, setSwapped] = useState<boolean>(false);

  useEffect(() => {
    if (transferType === TransferType.Relics) {
      setSwapped(false);
    }
  }, [transferType]);

  const closeSurface = usePopoverStore((state) => state.closeSurface);

  // Get the current entities we're working with based on direction state
  const baseSelected = swapped ? target : selected;
  const baseTarget = swapped ? selected : target;
  const explorerEntity =
    selected.type === ActorType.Explorer ? selected : target.type === ActorType.Explorer ? target : null;
  const structureEntity =
    selected.type === ActorType.Structure ? selected : target.type === ActorType.Structure ? target : null;
  const currentSelected = transferType === TransferType.Relics && explorerEntity ? explorerEntity : baseSelected;
  const currentTarget = transferType === TransferType.Relics && structureEntity ? structureEntity : baseTarget;

  // Determine the transfer direction based on entity types
  const derivedTransferDirection = (() => {
    if (currentSelected.type === ActorType.Explorer && currentTarget.type === ActorType.Structure) {
      return TransferDirection.ExplorerToStructure;
    }

    if (currentSelected.type === ActorType.Structure && currentTarget.type === ActorType.Explorer) {
      return TransferDirection.StructureToExplorer;
    }

    if (currentSelected.type === ActorType.Explorer && currentTarget.type === ActorType.Explorer) {
      return TransferDirection.ExplorerToExplorer;
    }

    return TransferDirection.ExplorerToStructure;
  })();

  const transferDirection = derivedTransferDirection;
  // Resources leave an army, for a structure or another army: Help puts the army first whenever one is there.
  const resourcesDirection =
    currentSelected.type === ActorType.Explorer && currentTarget.type === ActorType.Explorer
      ? TransferDirection.ExplorerToExplorer
      : TransferDirection.ExplorerToStructure;

  // Handle toggling transfer direction when both entities support it
  const handleToggleDirection = () => {
    if (!allowBothDirections || transferType === TransferType.Relics) {
      return;
    }

    setSwapped((previous) => !previous);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-hud-line bg-hud-well shadow-lg overflow-hidden">
        <div className="flex border-b border-hud-line bg-hud-well">
          {transfers.includes("troops") && (
            <button
              aria-pressed={transferType === TransferType.Troops}
              className={`ui-pick flex-1 flex items-center justify-center gap-2 px-4 py-3 text-hud-strong uppercase tracking-wide border border-transparent transition-all duration-200 ${
                transferType === TransferType.Troops
                  ? "text-hud-accent"
                  : "text-hud-muted hover:text-hud-accent hover:bg-hud-hover"
              }`}
              onClick={() => setTransferType(TransferType.Troops)}
            >
              <span>⚔️</span>
              <span>{TROOP_TRANSFER_WORDS.troops}</span>
            </button>
          )}
          {transfers.includes("relics") && (
            <button
              aria-pressed={transferType === TransferType.Relics}
              className={`ui-pick flex-1 flex items-center justify-center gap-2 px-4 py-3 text-hud-strong uppercase tracking-wide border border-transparent transition-all duration-200 ${
                transferType === TransferType.Relics
                  ? "text-hud-accent"
                  : "text-hud-muted hover:text-hud-accent hover:bg-hud-hover"
              }`}
              onClick={() => setTransferType(TransferType.Relics)}
            >
              <span>💰</span>
              <span>{TROOP_TRANSFER_WORDS.relics}</span>
            </button>
          )}
        </div>

        <div className="bg-hud-well p-4">
          {transferType === TransferType.Relics ? (
            <TransferResourcesContainer
              selectedEntityId={currentSelected.id}
              targetEntityId={currentTarget.id}
              transferDirection={resourcesDirection}
              onTransferComplete={closeSurface}
            />
          ) : (
            <TransferTroopsContainer
              selectedEntityId={currentSelected.id}
              targetEntityId={currentTarget.id}
              selectedHex={currentSelected.hex}
              targetHex={currentTarget.hex}
              transferDirection={transferDirection}
              onTransferComplete={closeSurface}
              onToggleDirection={handleToggleDirection}
              canToggleDirection={allowBothDirections}
            />
          )}
        </div>
      </div>
    </div>
  );
};
