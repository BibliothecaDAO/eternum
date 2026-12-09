import { projectedFightOf, type AttackForecast, type FightForecast } from "@bibliothecadao/eternum";
import { RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { words } from "@/ui/design-system/kit/words";

/** Whole troops from a scaled count, as the contract counts them. */
export const wholeTroops = (scaled: bigint): number => Number(scaled / RESOURCE_PRECISION_BIGINT);

const GUARDED_SHARE_OF_SURVIVORS = 0.99;

export const survivorsToGuard = (forecast: AttackForecast | undefined, slotCap: number): number => {
  const survivors = survivorsOfCapture(forecast);
  return Math.max(0, Math.min(Math.floor(survivors * GUARDED_SHARE_OF_SURVIVORS), slotCap));
};

export const survivorsOfCapture = (forecast: AttackForecast | undefined): number => {
  if (forecast?.outcome === "claims") return wholeTroops(forecast.sides.attacker.troops.count);
  const projected = projectedFightOf(forecast);
  if (!projected || forecast?.outcome !== "fights") return 0;
  const lastGuardFalls = projected.exchange.defender.count === 0n && forecast.sides.queued.length === 0;
  return lastGuardFalls ? wholeTroops(projected.exchange.attacker.count) : 0;
};

/**
 * What the whole fight takes, the one part of it the casualty lines do not show: "2 exchanges · 60 stamina", "Out of
 * stamina after 5 exchanges", or "One attack, then cooldown · 30 stamina". Null when the first attack cannot be made.
 */
export const describeFightCost = (forecast: FightForecast): string | null => {
  if (forecast.outcome === "refused") return null;
  const cost = words.fight.staminaCost(forecast.staminaSpent);
  if (forecast.outcome === "stalls" && forecast.stoppedBy === "cooldown")
    return words.fight.oneAttackThenCooldown(cost);
  if (forecast.outcome === "stalls") return words.fight.outOfStaminaAfter(forecast.exchanges);
  return words.fight.exchangesFor(forecast.exchanges, cost);
};

/**
 * A combat panel's title: the two sides, as the battle lab and raid results name them, the target by its owner's
 * display name (the Vanguard when no player holds it); before the target is known, the attacker alone.
 */
export const combatTitle = (attacker: string | null, targetOwner: string | null): string => {
  const you = attacker || words.fight.yourArmy;
  return targetOwner === null ? you : words.fight.versus(you, targetOwner);
};
