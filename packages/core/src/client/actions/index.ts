import type { ActionPaths } from "../../utils/action-paths";
import type { GameClient } from "../game-client";
import {
  addTroopsToExplorer,
  type AddTroopsToExplorerInput,
  addTroopsToGuard,
  type AddTroopsToGuardInput,
  type ArmyPathsInput,
  createExplorerArmy,
  type CreateExplorerArmyInput,
  type CreateExplorerArmyResult,
  deleteExplorerArmy,
  type DeleteExplorerArmyInput,
  findArmyPaths,
  findStructurePaths,
  moveArmy,
  type MoveArmyInput,
  type MoveArmyResult,
  type StructurePathsInput,
} from "./armies";
import {
  type BuildingSlotInput,
  destroyBuilding,
  placeBuildings,
  raiseBuilding,
  type PlaceBuildingsInput,
  type PlaceBuildingResult,
} from "./buildings";
import { countPoints, settleCamp, type SettleCampInput } from "./camps";
import { orderTroops, type OrderTroopsInput, type OrderTroopsResult } from "./production";

export * from "./armies";
export * from "./buildings";
export * from "./camps";
export * from "./production";

/**
 * The orchestration the scenes and panels used to write inline: bind the manager, plan, submit. Each action returns
 * what its manager returns, so a caller awaits the same thing it did before; the UI half (selection, FX, toasts,
 * pending indicators) stays with the caller.
 */
export interface GameActions {
  /** Every move, explore, attack, help, chest, and spire option open to an explorer from its native store position. */
  armyPaths(input: ArmyPathsInput): ActionPaths;
  /** The support and attack options a structure's guards have over the armies around it. */
  structurePaths(input: StructurePathsInput): ActionPaths;
  moveArmy(input: MoveArmyInput): Promise<MoveArmyResult>;
  createExplorerArmy(input: CreateExplorerArmyInput): Promise<CreateExplorerArmyResult>;
  addTroopsToExplorer(input: AddTroopsToExplorerInput): Promise<void>;
  addTroopsToGuard(input: AddTroopsToGuardInput): Promise<void>;
  deleteExplorerArmy(input: DeleteExplorerArmyInput): Promise<void>;
  placeBuildings(input: PlaceBuildingsInput): Promise<PlaceBuildingResult>;
  raiseBuilding(input: BuildingSlotInput): Promise<PlaceBuildingResult>;
  orderTroops(input: OrderTroopsInput): Promise<OrderTroopsResult>;
  destroyBuilding(input: BuildingSlotInput): Promise<void>;
  settleCamp(input: SettleCampInput): ReturnType<typeof settleCamp>;
  countPoints(): ReturnType<typeof countPoints>;
}

export const createGameActions = (client: GameClient): GameActions => {
  return {
    armyPaths: (input) => findArmyPaths(client, input),
    structurePaths: (input) => findStructurePaths(client, input),
    moveArmy: (input) => moveArmy(client, input),
    createExplorerArmy: (input) => createExplorerArmy(client, input),
    addTroopsToExplorer: (input) => addTroopsToExplorer(client, input),
    addTroopsToGuard: (input) => addTroopsToGuard(client, input),
    deleteExplorerArmy: (input) => deleteExplorerArmy(client, input),
    placeBuildings: (input) => placeBuildings(client, input),
    raiseBuilding: (input) => raiseBuilding(client, input),
    orderTroops: (input) => orderTroops(client, input),
    destroyBuilding: (input) => destroyBuilding(client, input),
    settleCamp: (input) => settleCamp(client, input),
    countPoints: () => countPoints(client),
  };
};
