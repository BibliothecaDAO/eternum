import { formatPercent, formatRate } from "@bibliothecadao/types";
import type { IconMeaning } from "../../design-system/icon-meaning";
import { words } from "../../design-system/kit/words";

export interface PickEffectBase {
  combatIcon?: IconMeaning;
  attackStamina?: number;
  revealStamina?: number;
  maxStamina?: number;
  staminaPerSecond?: number;
  clockScale?: number;
  deepLossPerTick?: number;
  deepBaseLossPerTick?: number;
  oaths?: number;
}

const fromToEffect = (label: string, from: string, to: string, note?: string): string =>
  note ? `${label}: ${from} → ${to} (${note})` : `${label}: ${from} → ${to}`;

export const percentFromTo = (label: string, fromPercent: number, toPercent: number, note?: string): string =>
  fromToEffect(label, formatPercent(fromPercent / 100), formatPercent(toPercent / 100), note);

export const damageDealtEffect = (deltaPercent: number): string =>
  percentFromTo(words.pickEffect.damageDealt, 100, 100 + deltaPercent);

export const damageTakenEffect = (reductionPercent: number, scope?: string): string =>
  percentFromTo(
    scope ? words.pickEffect.damageTakenScope(scope) : words.pickEffect.damageTaken,
    100,
    100 - reductionPercent,
    words.pickEffect.less,
  );

export const staminaRegenEffect = (basePerSecond: number | undefined, factorBps: number): string => {
  if (basePerSecond === undefined)
    return percentFromTo(words.pickEffect.staminaRegen, 100, Math.round(factorBps / 100));
  return fromToEffect(
    words.pickEffect.staminaRegen,
    formatRate(basePerSecond),
    formatRate((basePerSecond * factorBps) / 10_000),
  );
};
