import { nativeFragmentConstants } from "@bibliothecadao/eternum/game-client";
import { ResourcesIds } from "@bibliothecadao/types";
import type { OpeningRules } from "@/ui/design-system/kit/words";

export const OPENING_RULES: OpeningRules = {
  ownAspect: 1,
  knightsPerSecond: 100 / 3_600,
  troopsAtHome: 2_000,
  spireDepthFactor: 2,
  questRenownPercent: 1,
  staminaPerSecond: 1 / 60,
  staminaRefillFragments: nativeFragmentConstants.ITEM_PRICE_STAMINA_REFILL,
  relicMinutesPerTier: 30,
  scoutExploreStamina: 10,
  exploreStamina: 20,
  dayLeftSeconds: 1_800,
  firstFight: { tile: { col: 12, row: 14 }, army: 21, attacks: 2 },
  wheat: { level: "out", farm: { kind: "payable" } },
  firstWin: { resource: ResourcesIds.Labor, amount: 1_500 },
};
