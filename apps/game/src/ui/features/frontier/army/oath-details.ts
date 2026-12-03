import {
  oathAttackStamina,
  oathBit,
  oathDeepLossPerTick,
  oathExploreStamina,
  oathFuryRefund,
  oathRegenBonusPerHour,
  oathStaminaBonus,
} from "@bibliothecadao/eternum";
import { nativeOathConstants as oaths, nativeRuleConstants as rules } from "@bibliothecadao/eternum/game-client";
import {
  catalogOrder,
  formatExact,
  formatGain,
  formatPercent,
  formatRate,
  RESOURCE_PRECISION,
  RESOURCE_PRECISION_BIGINT,
} from "@bibliothecadao/types";
import type { IconMeaning } from "../../../design-system/icon-meaning";
import {
  figureStepPieces,
  OATH_RULE_WORDS as RULE_WORDS,
  PICK_EFFECT_WORDS as WORDS,
} from "../../../design-system/kit/words";

import type { PickEffectBase } from "../pick-effect-format";

export type OathHero = string | { from: string; to: string };

interface OathStatBadge {
  hero: OathHero;
  unit: string;
  icon: IconMeaning;
}

const signedPercent = (percent: number) => formatPercent(percent / 100, { signed: true });
const fromTo = (from: string, to: string): OathHero => ({ from, to });

export const heroPieces = (hero: OathHero): string[] =>
  typeof hero === "string" ? [hero] : figureStepPieces(hero.from, hero.to);

export const heroText = (hero: OathHero): string => heroPieces(hero).join(" ");

const attackIcon = (base: PickEffectBase): IconMeaning => base.combatIcon ?? "attack";

const foxBadge = (base: PickEffectBase): OathStatBadge => ({
  hero:
    base.revealStamina === undefined
      ? signedPercent(-oaths.FOX_REVEAL_DISCOUNT_PERCENT)
      : fromTo(
          formatExact(base.revealStamina),
          formatExact(oathExploreStamina(oathBit(oaths.FOX), base.revealStamina)),
        ),
  unit: WORDS.revealTileStamina,
  icon: "stamina",
});

const angerBadge = (base: PickEffectBase): OathStatBadge => ({
  hero:
    base.attackStamina === undefined
      ? formatExact(oaths.ANGER_ATTACK_STAMINA)
      : fromTo(
          formatExact(base.attackStamina),
          formatExact(oathAttackStamina(oathBit(oaths.ANGER), base.attackStamina)),
        ),
  unit: WORDS.attackStaminaCost,
  icon: "stamina",
});

const furyBadge = (base: PickEffectBase): OathStatBadge => ({
  hero:
    base.attackStamina === undefined
      ? formatPercent(oaths.FURY_REFUND_PERCENT / 100)
      : formatGain(oathFuryRefund(oathBit(oaths.FURY), base.attackStamina)),
  unit: base.attackStamina === undefined ? WORDS.furyRefundPercent : WORDS.furyRefund,
  icon: "stamina",
});

const titansBadge = (base: PickEffectBase): OathStatBadge => {
  const gain = formatGain(oathStaminaBonus(oathBit(oaths.TITANS)));
  return {
    hero: gain,
    unit:
      base.maxStamina === undefined
        ? WORDS.titansMaxGain
        : WORDS.titansMax(
            formatExact(base.maxStamina),
            formatExact(base.maxStamina + oathStaminaBonus(oathBit(oaths.TITANS))),
          ),
    icon: "stamina",
  };
};

const enlightenmentBadge = (base: PickEffectBase): OathStatBadge => {
  const bonusPerSecond = oathRegenBonusPerHour(oathBit(oaths.ENLIGHTENMENT)) / 3600;
  const ownRegen = base.staminaPerSecond && base.staminaPerSecond - oathRegenBonusPerHour(base.oaths ?? 0) / 3600;
  return {
    hero: ownRegen ? signedPercent(Math.round((bonusPerSecond / ownRegen) * 100)) : formatRate(bonusPerSecond),
    unit: WORDS.oathStaminaRegen,
    icon: "stamina",
  };
};

const vitriolBadge = (base: PickEffectBase): OathStatBadge => {
  if (base.deepLossPerTick === undefined) {
    return {
      hero: `−${formatExact(oaths.VITRIOL_TROOPS_PER_TICK)}`,
      unit: WORDS.troopsLostPerTick,
      icon: "depth-1",
    };
  }
  const reduced =
    Number(
      oathDeepLossPerTick(oathBit(oaths.VITRIOL), BigInt(Math.round(base.deepLossPerTick)) * RESOURCE_PRECISION_BIGINT),
    ) / RESOURCE_PRECISION;
  return {
    hero: fromTo(formatExact(base.deepLossPerTick), formatExact(reduced)),
    unit: WORDS.deepPoison,
    icon: "depth-1",
  };
};

const OATH_BADGES: Record<number, (base: PickEffectBase) => OathStatBadge> = {
  [oaths.VITRIOL]: vitriolBadge,
  [oaths.POWER]: (base) => ({
    hero: signedPercent(oaths.POWER_DAMAGE_PERCENT),
    unit: WORDS.battleDamageDealt,
    icon: attackIcon(base),
  }),
  [oaths.GIANTS]: () => ({
    hero: signedPercent(-oaths.GIANTS_REDUCTION_PERCENT),
    unit: WORDS.battleDamageTaken,
    icon: "defend",
  }),
  [oaths.PROTECTION]: () => ({
    hero: signedPercent(-oaths.PROTECTION_REDUCTION_PERCENT),
    unit: WORDS.damageTakenGuarding,
    icon: "defend",
  }),
  [oaths.REFLECTION]: () => ({
    hero: fromTo(formatPercent(rules.WELL_REFILL_PERCENT / 100), formatPercent(oaths.REFLECTION_WELL_PERCENT / 100)),
    unit: WORDS.wellRefill,
    icon: "well",
  }),
  [oaths.DETECTION]: () => ({
    hero: WORDS.detectionHero(formatExact(oaths.DETECTION_EMPTY_REVEAL_LIMIT)),
    unit: WORDS.detectionUnit,
    icon: "eye",
  }),
  [oaths.BRILLIANCE]: () => ({
    hero: signedPercent(oaths.BRILLIANCE_PAY_PERCENT - 100),
    unit: WORDS.revealRewards,
    icon: "explore",
  }),
  [oaths.RAGE]: () => ({
    hero: signedPercent(oaths.RAGE_PAY_PERCENT - 100),
    unit: WORDS.siteRewards,
    icon: "reward",
  }),
  [oaths.ANGER]: angerBadge,
  [oaths.TITANS]: titansBadge,
  [oaths.ENLIGHTENMENT]: enlightenmentBadge,
  [oaths.FOX]: foxBadge,
  [oaths.SKILL]: (base) => ({
    hero: signedPercent(oaths.SKILL_DAMAGE_PERCENT),
    unit: WORDS.skillDamage(formatExact(oaths.SKILL_BELOW_STAMINA)),
    icon: attackIcon(base),
  }),
  [oaths.FURY]: furyBadge,
  [oaths.TWINS]: (base) => ({
    hero: signedPercent(oaths.TWINS_DAMAGE_PERCENT),
    unit: WORDS.twinsDamage,
    icon: attackIcon(base),
  }),
  [oaths.PERFECTION]: () => ({
    hero: signedPercent(oaths.PERFECTION_PAY_PERCENT - 100),
    unit: WORDS.siteRewardsUnderLoss(formatPercent(oaths.PERFECTION_LOSS_PERCENT / 100)),
    icon: "crown",
  }),
};

const percentOf = (percent: number) => formatPercent(percent / 100);

const OATH_RULES: Record<number, () => string> = {
  [oaths.GIANTS]: () => RULE_WORDS.giants(percentOf(oaths.GIANTS_REDUCTION_PERCENT)),
  [oaths.PERFECTION]: () =>
    RULE_WORDS.perfection(percentOf(oaths.PERFECTION_PAY_PERCENT - 100), percentOf(oaths.PERFECTION_LOSS_PERCENT)),
  [oaths.RAGE]: () => RULE_WORDS.rage(percentOf(oaths.RAGE_PAY_PERCENT - 100)),
  [oaths.FOX]: () => RULE_WORDS.fox(percentOf(oaths.FOX_REVEAL_DISCOUNT_PERCENT)),
  [oaths.TWINS]: () => RULE_WORDS.twins(percentOf(oaths.TWINS_DAMAGE_PERCENT)),
  [oaths.FURY]: () => RULE_WORDS.fury(percentOf(oaths.FURY_REFUND_PERCENT)),
  [oaths.REFLECTION]: () =>
    RULE_WORDS.reflection(percentOf(oaths.REFLECTION_WELL_PERCENT), percentOf(rules.WELL_REFILL_PERCENT)),
  [oaths.DETECTION]: () => RULE_WORDS.detection(formatExact(oaths.DETECTION_EMPTY_REVEAL_LIMIT)),
  [oaths.SKILL]: () => RULE_WORDS.skill(formatExact(oaths.SKILL_BELOW_STAMINA), percentOf(oaths.SKILL_DAMAGE_PERCENT)),
  [oaths.BRILLIANCE]: () => RULE_WORDS.brilliance(percentOf(oaths.BRILLIANCE_PAY_PERCENT - 100)),
  [oaths.PROTECTION]: () => RULE_WORDS.protection(percentOf(oaths.PROTECTION_REDUCTION_PERCENT)),
  [oaths.POWER]: () => RULE_WORDS.power(percentOf(oaths.POWER_DAMAGE_PERCENT), oathName(oaths.TWINS)),
  [oaths.TITANS]: () => RULE_WORDS.titans(formatExact(oaths.TITANS_STAMINA)),
  [oaths.VITRIOL]: () => RULE_WORDS.vitriol(formatExact(oaths.VITRIOL_TROOPS_PER_TICK)),
  [oaths.ANGER]: () => RULE_WORDS.anger(formatExact(oaths.ANGER_ATTACK_STAMINA)),
  [oaths.ENLIGHTENMENT]: () => RULE_WORDS.enlightenment(formatExact(oaths.ENLIGHTENMENT_REGEN_STAMINA)),
};

export function oathRule(id: number): string {
  const rule = OATH_RULES[id];
  if (!rule) throw new Error(`Unknown Oath ${id}`);
  return rule();
}

export function oathName(id: number): string {
  if (id === 0) throw new Error(`Unknown Oath ${id}`);
  return catalogOrder(id).orderName;
}

export function oathStatBadge(id: number, base: PickEffectBase): OathStatBadge {
  const badge = OATH_BADGES[id];
  if (!badge) throw new Error(`Unknown Oath ${id}`);
  return badge(base);
}

export function oathEffectDescription(id: number, base: PickEffectBase): string {
  const { hero, unit } = oathStatBadge(id, base);
  return `${heroText(hero)} ${unit}`;
}
