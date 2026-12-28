import { useGame } from "@/hooks/context/game-context";
import { useSelectArmyOnMap } from "@/hooks/helpers/use-navigate";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { canIssueOrders } from "@/utils/can-issue-orders";
import { configManager } from "@bibliothecadao/eternum";
import { useEffect, useRef } from "react";
import { onArmyPickedOnMap } from "@/three/scenes/worldmap-army-pick";
import { afterFrameIsDrawn } from "@/utils/frame-or-timeout";
import type { NativeFactStore, NativeRows } from "@bibliothecadao/eternum/game-client";

import { useFrameForm } from "../frame/use-frame";
import { useDockArmyIds } from "../hud/dock-armies";

export const useArmyPanelOpens = (
  realm: NativeRows["Structure"] | null,
  openPanel: () => void,
): { open: (explorerId: number) => void; returnTo: (explorerId: number) => boolean } => {
  const { setup } = useGame();
  const armyIds = useDockArmyIds(realm);
  const open = (explorerId: number) => {
    if (canIssueOrders() && armyIds.includes(explorerId)) openPanel();
    useUIStore.getState().selectOnMap({ kind: "army", entityId: explorerId, tile: "own" });
  };
  useArmyPickedOnMapOpens(realm !== null, open);
  return {
    open,
    returnTo: (explorerId) => {
      if (!armyStands(setup.store, explorerId)) return false;
      // Back on its own tile with nothing pinned: no order bar offers a move to where the card's target stood.
      useUIStore.getState().updateEntityActionHoveredHex(null);
      useUIStore.getState().selectOnMap({ kind: "army", entityId: explorerId, tile: "own" });
      return true;
    },
  };
};

export const openOncePickIsDrawn = async (
  explorerId: number,
  openArmy: (explorerId: number) => void,
): Promise<void> => {
  await afterFrameIsDrawn();
  if (useUIStore.getState().entityActions.selectedEntityId === explorerId) openArmy(explorerId);
};

const useArmyPickedOnMapOpens = (isOwnRealm: boolean, open: (explorerId: number) => void) => {
  const opens = useFrameForm() === "desktop" && isOwnRealm;
  const openNow = useRef(open);
  useEffect(() => {
    openNow.current = open;
  });
  useEffect(() => {
    if (!opens) return;
    return onArmyPickedOnMap((explorerId) => void openOncePickIsDrawn(explorerId, (id) => openNow.current(id)));
  }, [opens]);
};

/** The army is on the map now, as the store reads at the moment (an outcome's facts land before the HUD renders). */
const armyStands = (store: NativeFactStore, explorerId: number): boolean =>
  store.get("ExplorerTroops", { game_id: configManager.getActiveGameId(), explorer_id: explorerId }) != null;

/**
 * Picks one of the realm's armies from the HUD (a dock's token or row): the map frames and selects it, and the selection
 * holds now, while the map takes the request.
 */
export const usePickArmy = (): ((explorerId: number) => void) => {
  const selectArmy = useSelectArmyOnMap();
  return (explorerId) => pickArmy(selectArmy, explorerId);
};

const pickArmy = (selectArmy: (explorerId: number) => void, explorerId: number) => {
  useUIStore.getState().selectOnMap({ kind: "army", entityId: explorerId, tile: null });
  selectArmy(explorerId);
};
