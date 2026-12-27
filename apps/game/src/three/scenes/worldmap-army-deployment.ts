import { canIssueOrders } from "@/utils/can-issue-orders";
import { ActionPaths, ActionType, type ActionPath } from "@bibliothecadao/eternum";
import type { HexPosition } from "@bibliothecadao/types";

export function resolveSpawnActionPath(
  hex: HexPosition | null,
  actionPaths: Map<string, ActionPath[]>,
): ActionPath[] | null {
  if (!hex || !canIssueOrders()) return null;
  const path = actionPaths.get(ActionPaths.posKey(hex, true));
  return path && ActionPaths.getActionType(path) === ActionType.CreateArmy ? path : null;
}
