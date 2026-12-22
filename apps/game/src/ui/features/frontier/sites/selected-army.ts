import { useCallback } from "react";

import { type ChainTick, useTickSelection } from "@/hooks/helpers/use-native-facts";
import { useAccountAddress } from "@/hooks/store/use-account-store";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { canIssueOrders } from "@/utils/can-issue-orders";
import { configManager, entityMapPosition, isViewerOwner } from "@bibliothecadao/eternum";
import { currentArmy, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";

const ARMY_MODELS = ["ExplorerTroops", "Structure", "TileOccupancy", "DeepArmy", "PowerEffects", "ArmyDay"] as const;

/** The army the player has selected, where it stands, when it is theirs and orders are allowed: a site's actor. */
type SelectedOwnArmy = { army: NativeRows["ExplorerTroops"]; armyTile: { col: number; row: number; alt: boolean } };

export const useSelectedOwnArmy = (): SelectedOwnArmy | null => {
  const viewer = useAccountAddress();
  const selectedId = useUIStore((state) => state.entityActions.selectedEntityId);
  const ordersAllowed = useUIStore(canIssueOrders);
  const armyId = ordersAllowed ? selectedId : null;
  const select = useCallback(
    (store: NativeFactStore, { defaultTick }: ChainTick) =>
      armyId === null ? null : readOwnArmy(store, armyId, viewer, defaultTick),
    [armyId, viewer],
  );
  return useTickSelection(ARMY_MODELS, select);
};

const readOwnArmy = (
  store: NativeFactStore,
  armyId: number,
  viewer: ReturnType<typeof useAccountAddress>,
  timestamp: number,
): SelectedOwnArmy | null => {
  const gameId = configManager.getActiveGameId();
  const army = store.get("ExplorerTroops", { game_id: gameId, explorer_id: armyId });
  if (!army) return null;
  const home = store.get("Structure", { game_id: gameId, entity_id: army.owner });
  if (!home || !isViewerOwner(home.owner, viewer)) return null;
  const position = entityMapPosition(store, gameId, army.explorer_id);
  return {
    army: currentArmy(store, army, timestamp),
    armyTile: { col: position.x, row: position.y, alt: position.alt },
  };
};
