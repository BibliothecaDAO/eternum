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
  formatFigure,
  formatGain,
  formatPercent,
  formatRate,
  RESOURCE_PRECISION,
  RESOURCE_PRECISION_BIGINT,
} from "@bibliothecadao/types";
import type { IconMeaning } from "../../../design-system/icon-meaning";
import { words } from "../../../design-system/kit/words";

import type { PickEffectBase } from "../pick-effect-format";

type OathHero = string | { from: string; to: string };

interface OathStatBadge {
  hero: OathHero;
  unit: string;
  icon: IconMeaning;
}

const signedPercent = (percent: number) => formatPercent(percent / 100, { signed: true });
const fromTo = (from: string, to: string): OathHero => ({ from, to });

const heroPieces = (hero: OathHero): string[] =>
  typeof hero === "string" ? [hero] : words.figureStepPieces(hero.from, hero.to);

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
  unit: words.pickEffect.revealTileStamina,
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
  unit: words.pickEffect.attackStaminaCost,
  icon: "stamina",
});

const furyBadge = (base: PickEffectBase): OathStatBadge => ({
  hero:
    base.attackStamina === undefined
      ? formatPercent(oaths.FURY_REFUND_PERCENT / 100)
      : formatGain(oathFuryRefund(oathBit(oaths.FURY), base.attackStamina)),
  unit: base.attackStamina === undefined ? words.pickEffect.furyRefundPercent : words.pickEffect.furyRefund,
  icon: "stamina",
});

const titansBadge = (base: PickEffectBase): OathStatBadge => {
  const gain = formatGain(oathStaminaBonus(oathBit(oaths.TITANS)));
  return {
    hero: gain,
    unit:
      base.maxStamina === undefined
        ? words.pickEffect.titansMaxGain
        : words.pickEffect.titansMax(
            formatExact(base.maxStamina),
            formatExact(base.maxStamina + oathStaminaBonus(oathBit(oaths.TITANS))),
          ),
    icon: "stamina",
  };
};

const enlightenmentBadge = (base: PickEffectBase): OathStatBadge => {
  const clockScale = base.clockScale ?? 1;
  const bonusPerSecond = oathRegenBonusPerHour(oathBit(oaths.ENLIGHTENMENT), clockScale) / 3600;
  const ownRegen =
    base.staminaPerSecond && base.staminaPerSecond - oathRegenBonusPerHour(base.oaths ?? 0, clockScale) / 3600;
  return {
    hero: ownRegen ? signedPercent(Math.round((bonusPerSecond / ownRegen) * 100)) : formatRate(bonusPerSecond),
    unit: words.pickEffect.oathStaminaRegen,
    icon: "stamina",
  };
};

const vitriolBadge = (base: PickEffectBase): OathStatBadge => {
  if (base.deepLossPerTick === undefined) {
    return {
      hero: `−${formatExact(oaths.VITRIOL_TROOPS_PER_TICK)}`,
      unit: words.pickEffect.troopsLostPerTick,
      icon: "depth-1",
    };
  }
  const reduced =
    Number(
      oathDeepLossPerTick(oathBit(oaths.VITRIOL), BigInt(Math.round(base.deepLossPerTick)) * RESOURCE_PRECISION_BIGINT),
    ) / RESOURCE_PRECISION;
  return {
    hero: fromTo(formatExact(base.deepLossPerTick), formatExact(reduced)),
    unit: words.pickEffect.deepPoison,
    icon: "depth-1",
  };
};

const OATH_BADGES: Record<number, (base: PickEffectBase) => OathStatBadge> = {
  [oaths.VITRIOL]: vitriolBadge,
  [oaths.POWER]: (base) => ({
    hero: signedPercent(oaths.POWER_DAMAGE_PERCENT),
    unit: words.pickEffect.battleDamageDealt,
    icon: attackIcon(base),
  }),
  [oaths.GIANTS]: () => ({
    hero: signedPercent(-oaths.GIANTS_REDUCTION_PERCENT),
    unit: words.pickEffect.battleDamageTaken,
    icon: "defend",
  }),
  [oaths.PROTECTION]: () => ({
    hero: signedPercent(-oaths.PROTECTION_REDUCTION_PERCENT),
    unit: words.pickEffect.damageTakenGuarding,
    icon: "defend",
  }),
  [oaths.REFLECTION]: () => ({
    hero: fromTo(formatPercent(rules.WELL_REFILL_PERCENT / 100), formatPercent(oaths.REFLECTION_WELL_PERCENT / 100)),
    unit: words.pickEffect.wellRefill,
    icon: "well",
  }),
  [oaths.DETECTION]: () => ({
    hero: words.pickEffect.detectionHero(formatExact(oaths.DETECTION_EMPTY_REVEAL_LIMIT)),
    unit: words.pickEffect.detectionUnit,
    icon: "eye",
  }),
  [oaths.BRILLIANCE]: () => ({
    hero: signedPercent(oaths.BRILLIANCE_PAY_PERCENT - 100),
    unit: words.pickEffect.revealRewards,
    icon: "explore",
  }),
  [oaths.RAGE]: () => ({
    hero: signedPercent(oaths.RAGE_PAY_PERCENT - 100),
    unit: words.pickEffect.siteRewards,
    icon: "reward",
  }),
  [oaths.ANGER]: angerBadge,
  [oaths.TITANS]: titansBadge,
  [oaths.ENLIGHTENMENT]: enlightenmentBadge,
  [oaths.FOX]: foxBadge,
  [oaths.SKILL]: (base) => ({
    hero: signedPercent(oaths.SKILL_DAMAGE_PERCENT),
    unit: words.pickEffect.skillDamage(formatExact(oaths.SKILL_BELOW_STAMINA)),
    icon: attackIcon(base),
  }),
  [oaths.FURY]: furyBadge,
  [oaths.TWINS]: (base) => ({
    hero: signedPercent(oaths.TWINS_DAMAGE_PERCENT),
    unit: words.pickEffect.twinsDamage,
    icon: attackIcon(base),
  }),
  [oaths.PERFECTION]: () => ({
    hero: signedPercent(oaths.PERFECTION_PAY_PERCENT - 100),
    unit: words.pickEffect.siteRewardsUnderLoss(formatPercent(oaths.PERFECTION_LOSS_PERCENT / 100)),
    icon: "crown",
  }),
};

const percentOf = (percent: number) => formatPercent(percent / 100);

const OATH_RULES: Record<number, () => string> = {
  [oaths.GIANTS]: () => words.oathRule.giants(percentOf(oaths.GIANTS_REDUCTION_PERCENT)),
  [oaths.PERFECTION]: () =>
    words.oathRule.perfection(percentOf(oaths.PERFECTION_PAY_PERCENT - 100), percentOf(oaths.PERFECTION_LOSS_PERCENT)),
  [oaths.RAGE]: () => words.oathRule.rage(percentOf(oaths.RAGE_PAY_PERCENT - 100)),
  [oaths.FOX]: () => words.oathRule.fox(percentOf(oaths.FOX_REVEAL_DISCOUNT_PERCENT)),
  [oaths.TWINS]: () => words.oathRule.twins(percentOf(oaths.TWINS_DAMAGE_PERCENT)),
  [oaths.FURY]: () => words.oathRule.fury(percentOf(oaths.FURY_REFUND_PERCENT)),
  [oaths.REFLECTION]: () =>
    words.oathRule.reflection(percentOf(oaths.REFLECTION_WELL_PERCENT), percentOf(rules.WELL_REFILL_PERCENT)),
  [oaths.DETECTION]: () => words.oathRule.detection(formatExact(oaths.DETECTION_EMPTY_REVEAL_LIMIT)),
  [oaths.SKILL]: () =>
    words.oathRule.skill(formatExact(oaths.SKILL_BELOW_STAMINA), percentOf(oaths.SKILL_DAMAGE_PERCENT)),
  [oaths.BRILLIANCE]: () => words.oathRule.brilliance(percentOf(oaths.BRILLIANCE_PAY_PERCENT - 100)),
  [oaths.PROTECTION]: () => words.oathRule.protection(percentOf(oaths.PROTECTION_REDUCTION_PERCENT)),
  [oaths.POWER]: () => words.oathRule.power(percentOf(oaths.POWER_DAMAGE_PERCENT), oathName(oaths.TWINS)),
  [oaths.TITANS]: () => words.oathRule.titans(formatExact(oaths.TITANS_STAMINA)),
  [oaths.VITRIOL]: () => words.oathRule.vitriol(formatExact(oaths.VITRIOL_TROOPS_PER_TICK)),
  [oaths.ANGER]: () => words.oathRule.anger(formatExact(oaths.ANGER_ATTACK_STAMINA)),
  [oaths.ENLIGHTENMENT]: () => words.oathRule.enlightenment(formatFigure(oaths.ENLIGHTENMENT_REGEN_STAMINA / 60)),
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
