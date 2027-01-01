import { armyOaths, RESOURCE_PRODUCTION_MODELS } from "@bibliothecadao/eternum";
import { useCallback } from "react";

import { type ChainTick, useTickSelection } from "@/hooks/helpers/use-native-facts";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { pinsOrder } from "@/three/scenes/worldmap-order-request";
import { computeEffectiveStaminaCost } from "@/lib/army-stamina/path-cost";
import { realmWait, staminaWaitSeconds, type Stock, type Wait } from "@/ui/design-system/kit/reasons";
import { knownAmount } from "@/ui/utils/utils";
import { orderFood } from "./order-tip";
import {
  type ActionPath,
  ActionPaths,
  ActionType,
  configManager,
  FELT_CENTER,
  getBalance,
  ResourceManager,
  StaminaManager,
} from "@bibliothecadao/eternum";
import {
  type AmbushRisk,
  ambushRisk,
  DARK_GROWTH_MODELS,
  darkGrowthPercent,
} from "@bibliothecadao/eternum/expeditions";
import { resolveExplorerTroops, STAMINA_MODELS } from "@bibliothecadao/eternum/troop-stamina";
import { ResourcesIds, type Troops } from "@bibliothecadao/types";
import { safeInteger, type NativeFactStore } from "@bibliothecadao/eternum/game-client";

const ORDER_MODELS = [...STAMINA_MODELS, ...RESOURCE_PRODUCTION_MODELS, ...DARK_GROWTH_MODELS, "PowerEffects"] as const;

/** A cost the army or its realm pays, held against what it has, with the exact wait when it is short. */
export type Cost = { cost: number; held: number | undefined; wait: Wait | undefined };

/** The order the player has pinned for the selected army: where it goes, and what it pays and earns. */
export type ArmyOrder = {
  kind: "explore" | "move";
  target: { col: number; row: number };
  stamina: Cost;
  wheat: Cost;
  guardGrowth?: number;
  ambush?: AmbushRisk;
};

/** Whether a cost is covered now; unknown is never covered. */
export const isCovered = ({ cost, held }: Cost): boolean => held !== undefined && held >= cost;

/**
 * The pinned order over the game's facts: the selected army and the tile the player tapped (or hovers on a desktop),
 * when that tile is one to explore or move to. Null otherwise.
 */
export const useArmyOrder = (): ArmyOrder | null => useOrderAt(useUIStore((state) => state.entityActions.hoveredHex));

export const useIsOrderOpen = (): boolean =>
  useUIStore(({ entityActions: { selectedEntityId, actionPaths, hoveredHex, nextOrder } }) => {
    if (selectedEntityId === null) return false;
    return (
      nextOrder?.entityId === selectedEntityId ||
      (hoveredHex !== null && pinsOrder(actionPaths.get(ActionPaths.posKey(hoveredHex, true))))
    );
  });

/** The selected army's order at a tile (normalized), when it can explore or move there; null otherwise. */
export const useOrderAt = (target: { col: number; row: number } | null): ArmyOrder | null => {
  const { selectedEntityId, actionPaths } = useUIStore((state) => state.entityActions);
  const select = useCallback(
    (store: NativeFactStore, { defaultTick }: ChainTick) =>
      selectedEntityId === null || selectedEntityId === undefined || !target
        ? null
        : readOrderAt(store, selectedEntityId, actionPaths.get(ActionPaths.posKey(target, true)), target, defaultTick),
    [selectedEntityId, actionPaths, target],
  );
  return useTickSelection(ORDER_MODELS, select);
};

const contractHexOf = ({ col, row }: { col: number; row: number }) => ({
  col: col + FELT_CENTER(),
  row: row + FELT_CENTER(),
});

const readOrderAt = (
  store: NativeFactStore,
  explorerId: number,
  path: ActionPath[] | undefined,
  target: { col: number; row: number },
  tick: number,
): ArmyOrder | null => {
  if (!path || !pinsOrder(path)) return null;
  const actionType = ActionPaths.getActionType(path);
  const gameId = configManager.getActiveGameId();
  const army = store.get("ExplorerTroops", { game_id: gameId, explorer_id: explorerId });
  if (!army) return null;
  const troops = resolveExplorerTroops(store, army, tick);
  if (!troops) return null;
  const explore = actionType === ActionType.Explore;

  const staminaCost = computeEffectiveStaminaCost(
    path.slice(1),
    actionType,
    configManager.getExploreStaminaCost(troops.category, armyOaths(store, army)),
  );
  const staminaHeld = Number(StaminaManager.getStamina(troops, tick).amount);
  // Frontier's preset charges no fish; the wheat is the order's whole food.
  const wheatCost = orderFood(path, troops).wheat;
  const wheat = realmStock(store, safeInteger(army.owner), ResourcesIds.Wheat, tick);

  return {
    kind: explore ? "explore" : "move",
    target,
    stamina: {
      cost: staminaCost,
      held: staminaHeld,
      wait: staminaHeld < staminaCost ? staminaWaitFor(troops, staminaCost, tick) : undefined,
    },
    wheat: { cost: wheatCost, held: wheat.held, wait: realmWait(wheat, wheatCost) },
    guardGrowth: explore ? darkGrowthPercent(store, gameId, contractHexOf(target)) : undefined,
    ambush: explore ? ambushRisk(store, gameId, contractHexOf(target), army) : undefined,
  };
};

/**
 * The stamina the selected army holds now, and when it reaches `need`: an attack's cost held against what it has.
 */
export const useArmyStamina = (explorerId: number | null, need: number): Cost | undefined => {
  const select = useCallback(
    (store: NativeFactStore, { defaultTick }: ChainTick) =>
      explorerId === null ? undefined : readArmyStamina(store, explorerId, need, defaultTick),
    [explorerId, need],
  );
  return useTickSelection(ORDER_MODELS, select);
};

const readArmyStamina = (store: NativeFactStore, explorerId: number, need: number, tick: number): Cost | undefined => {
  const army = store.get("ExplorerTroops", { game_id: configManager.getActiveGameId(), explorer_id: explorerId });
  const troops = army && resolveExplorerTroops(store, army, tick);
  if (!troops) return undefined;
  const held = Number(StaminaManager.getStamina(troops, tick).amount);
  return {
    cost: need,
    held,
    wait: held < need ? staminaWaitFor(troops, need, tick) : undefined,
  };
};

const staminaWaitFor = (troops: Troops, need: number, timestamp: number): number | undefined =>
  staminaWaitSeconds(StaminaManager.getStaminaWait(troops, need, timestamp));

export const realmStock = (
  store: Parameters<typeof getBalance>[3],
  realmId: number,
  resource: ResourcesIds,
  tick: number,
): Stock => ({
  held: knownAmount(getBalance(realmId, resource, tick, store).balance),
  perHour: realmPerHour(store, realmId, resource, tick),
  limit: knownAmount(new ResourceManager(store, realmId).storeLimit(resource)),
});

/** What the realm makes of a resource an hour at the rates running now; undefined where it holds none of it. */
export const realmPerHour = (
  store: Parameters<typeof getBalance>[3],
  realmId: number,
  resourceId: ResourcesIds,
  tick: number,
): number | undefined => madePerHour(new ResourceManager(store, realmId), resourceId, tick);

export const madePerHour = (manager: ResourceManager, resourceId: ResourcesIds, tick: number): number | undefined => {
  const production = manager.productionData(resourceId, tick);
  return production && production.productionPerSecond * 3_600;
};
