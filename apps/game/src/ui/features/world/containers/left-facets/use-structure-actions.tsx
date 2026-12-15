import { words } from "@/ui/design-system/kit/words";
import { canIssueOrders, useActNowRefusal } from "@/utils/can-issue-orders";
import { useFactView } from "@/hooks/use-fact-view";
import { playerStructuresView } from "@/sync/fact-views";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { usePopoverStore } from "@/hooks/store/use-popover-store";
import { configManager } from "@bibliothecadao/eternum";
import { LeftView } from "@/types";
import { useGameFinished } from "@/ui/features/world/containers/top-header/game-clock";

export interface StructureAction {
  id: "build" | "military";
  label: string;
  active: boolean;
  /** Why the action cannot be taken now (before play opens), or null. */
  refusal: string | null;
  onClick: () => void;
}

type NativeCommand = Parameters<typeof configManager.isCommandEnabled>[0];

const ACTION_COMMANDS: Record<StructureAction["id"], NativeCommand[]> = {
  build: ["PlaceBuildings"],
  military: ["CreateExplorer", "ManageTroops"],
};

export const isStructureActionEnabled = (
  id: StructureAction["id"],
  isCommandEnabled: (command: NativeCommand) => boolean,
): boolean => ACTION_COMMANDS[id].some(isCommandEnabled);

export function useStructureActions(): StructureAction[] | null {
  const structureEntityId = useUIStore((state) => state.structureEntityId);
  const isOwnStructure = useFactView(playerStructuresView).some(
    (structure) => structure.entityId === structureEntityId,
  );
  const view = useUIStore((state) => state.leftNavigationView);
  const setView = useUIStore((state) => state.setLeftNavigationView);
  const closePopover = usePopoverStore((state) => state.close);
  const ordersAllowed = useUIStore(canIssueOrders);
  const refusal = useActNowRefusal();
  const finished = useGameFinished();

  if (!ordersAllowed || finished) return null;
  if (!isOwnStructure) return null;

  const toggleView = (target: LeftView) => () => {
    closePopover();
    setView(view === target ? LeftView.None : target);
  };
  const actions: StructureAction[] = [
    {
      id: "build",
      label: words.build,
      active: view === LeftView.ConstructionView,
      onClick: toggleView(LeftView.ConstructionView),
      refusal,
    },
    {
      id: "military",
      label: words.military,
      active: view === LeftView.MilitaryView,
      onClick: toggleView(LeftView.MilitaryView),
      refusal,
    },
  ];
  return actions.filter((action) =>
    isStructureActionEnabled(action.id, (command) => configManager.isCommandEnabled(command)),
  );
}
