import { TroopType } from "@bibliothecadao/types";
import { type NativeRows } from "../../../../contracts/l3/world-native/schema/client.gen";
import { nativeRuleConstants } from "../../../../contracts/l3/world-native/schema/balance.gen";
import { oathExploreStamina } from "./oaths";

export const revealsAtScoutCost = (category: TroopType): boolean => category === TroopType.Paladin;

export function exploreStaminaCost(
  rules: Pick<NativeRows["SliceRules"], "troop_stamina_config">,
  category: TroopType,
  oaths: number,
): number {
  const cost = revealsAtScoutCost(category)
    ? nativeRuleConstants.SCOUT_EXPLORE_STAMINA
    : rules.troop_stamina_config.stamina_explore_stamina_cost;
  return oathExploreStamina(oaths, cost);
}
