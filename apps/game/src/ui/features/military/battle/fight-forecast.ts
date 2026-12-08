import type { FightForecast } from "@bibliothecadao/eternum";
import { RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { FIGHT_WORDS } from "@/ui/design-system/kit/words";

/** Whole troops from a scaled count, as the contract counts them. */
export const wholeTroops = (scaled: bigint): number => Number(scaled / RESOURCE_PRECISION_BIGINT);

/**
 * What the whole fight takes, the one part of it the casualty lines do not show: "2 exchanges · 60 stamina", "Out of
 * stamina after 5 exchanges", or "One attack, then cooldown · 30 stamina". Null when the first attack cannot be made.
 */
export const describeFightCost = (forecast: FightForecast): string | null => {
  if (forecast.outcome === "refused") return null;
  const cost = FIGHT_WORDS.staminaCost(forecast.staminaSpent);
  if (forecast.outcome === "stalls" && forecast.stoppedBy === "cooldown")
    return FIGHT_WORDS.oneAttackThenCooldown(cost);
  if (forecast.outcome === "stalls") return FIGHT_WORDS.outOfStaminaAfter(forecast.exchanges);
  return FIGHT_WORDS.exchangesFor(forecast.exchanges, cost);
};

/**
 * A combat panel's title: the two sides, as the battle lab and raid results name them, the target by its owner's
 * display name (the Vanguard when no player holds it); before the target is known, the attacker alone.
 */
export const combatTitle = (attacker: string | null, targetOwner: string | null): string => {
  const you = attacker || FIGHT_WORDS.yourArmy;
  return targetOwner === null ? you : FIGHT_WORDS.versus(you, targetOwner);
};
