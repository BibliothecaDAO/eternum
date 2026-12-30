import { message, ResourcesIds, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import type { NativeFactStore } from "../client/native-fact-store";
import { ResourceManager } from "../managers/resource-manager";
import { researchLevel } from "./realm-research";
import { nativeResearchConstants as research } from "../../../../contracts/l3/world-native/schema/balance.gen";

/** The contract's refusal when a structure cannot pay what deploying troops costs it. */
export const troopRaiseShortReason = () => message("notice.raiseShort");

export interface TroopRaiseCost {
  resource: ResourcesIds;
  /** What deploying the troops takes, in resource precision. */
  amount: bigint;
  /** What the structure holds of it now, production settled, in resource precision. */
  held: bigint;
}

export const readTroopRaiseCost = (
  store: NativeFactStore,
  gameId: number,
  structureId: number,
  troopResource: ResourcesIds,
  troops: number,
  tick: number,
): TroopRaiseCost[] | undefined => {
  const rations = rationsDiscount(store, gameId, structureId);
  if (rations === undefined) return undefined;
  const recipe = store.require("ProductionRecipe", { game_id: gameId, resource_type: troopResource });
  if (recipe.simple_inputs.length > 0 && recipe.simple_output === 0n)
    throw new Error(`Troop ${troopResource} has no recipe to deploy from`);
  const deployed = BigInt(troops) * RESOURCE_PRECISION_BIGINT;
  const denominator = recipe.simple_output * RESOURCE_PRECISION_BIGINT;
  const manager = new ResourceManager(store, structureId, gameId);
  const costs: TroopRaiseCost[] = [];
  for (const input of recipe.simple_inputs) {
    const held = manager.balanceWithProduction(tick, input.resource_type)?.balance;
    if (held === undefined) return undefined;
    const discount = input.resource_type === ResourcesIds.Wheat ? rations * recipe.simple_output : 0n;
    const base = input.amount * RESOURCE_PRECISION_BIGINT;
    const amount = base > discount ? base - discount : 0n;
    costs.push({
      resource: input.resource_type,
      amount: (amount * deployed + denominator - 1n) / denominator,
      held: BigInt(held),
    });
  }
  return costs;
};

const rationsDiscount = (store: NativeFactStore, gameId: number, structureId: number): bigint | undefined => {
  const board = store.get("BoardRules", { game_id: gameId });
  if (!board) return 0n;
  const level = researchLevel(store, gameId, structureId, research.RATIONS_RESEARCH);
  return level === undefined ? undefined : board.ration_step * BigInt(level);
};

/** Whether the structure holds every cost; unknown costs cannot be paid yet. */
export const canPayTroopRaise = (costs: TroopRaiseCost[] | undefined): boolean =>
  costs !== undefined && costs.every(({ amount, held }) => held >= amount);
