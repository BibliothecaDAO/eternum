import { antidoteTroopsPerTick, deepLossForArmy } from "@bibliothecadao/eternum";
import { nativeRuleConstants as rule, type NativeRows } from "@bibliothecadao/eternum/game-client";
import {
  sharedWords,
  formatDuration,
  formatExact,
  formatPercent,
  RESOURCE_PRECISION,
  type RankedWords,
  RESOURCE_PRECISION_BIGINT,
} from "@bibliothecadao/types";

import { type RelicKind } from "../../../design-system/domain-icon-meaning";
import { words } from "../../../design-system/kit/words";

import {
  damageDealtEffect,
  damageTakenEffect,
  percentFromTo,
  staminaRegenEffect,
  type PickEffectBase,
} from "../pick-effect-format";

export type ArmyRelic = { kind: RelicKind; rank: number };

const percentStep = (bps: number, rank: number) => (bps * rank) / 100;

const RELICS = {
  Blade: (rank) => damageDealtEffect(percentStep(rule.RELIC_BLADE_BPS, rank)),
  Ward: (rank) => damageTakenEffect(percentStep(rule.RELIC_WARD_BPS, rank)),
  Plunder: (rank) =>
    percentFromTo(words.pickEffect.clearedSiteRewards, 100, 100 + percentStep(rule.RELIC_PLUNDER_BPS, rank)),
  StaminaRegen: (rank, base) =>
    staminaRegenEffect(base.staminaPerSecond, 10_000 + rule.STAMINA_REGEN_RELIC_STEP_PERCENT * rank * 100),
  Antidote: (rank, base) => {
    if (base.deepLossPerTick === undefined) {
      return words.pickEffect.deepPoisonTroops(antidoteTroopsPerTick(rank));
    }
    const rawBase = base.deepBaseLossPerTick ?? base.deepLossPerTick;
    const next =
      Number(deepLossForArmy(base.oaths ?? 0, BigInt(Math.round(rawBase)) * RESOURCE_PRECISION_BIGINT, rank)) /
      RESOURCE_PRECISION;
    return `${words.pickEffect.deepPoisonTitle}: ${formatExact(base.deepLossPerTick)} → ${formatExact(next)} (${words.pickEffect.less})`;
  },
} satisfies Record<RelicKind, (rank: number, base: PickEffectBase) => string>;

export type GuardRelicKind = Extract<RelicKind, "Blade" | "Ward">;

const compactBlade = (bps: number) =>
  `${formatPercent(bps / 10_000, { signed: true })} ${words.pickEffect.battleDamageDealt}`;
const compactWard = (bps: number) =>
  `${formatPercent(-bps / 10_000, { signed: true })} ${words.pickEffect.battleDamageTaken}`;

const COMPACT_STATS = {
  Blade: (rank) => compactBlade(rule.RELIC_BLADE_BPS * rank),
  Ward: (rank) => compactWard(rule.RELIC_WARD_BPS * rank),
  Plunder: (rank) =>
    `${formatPercent(percentStep(rule.RELIC_PLUNDER_BPS, rank) / 100, { signed: true })} ${words.pickEffect.siteRewards}`,
  StaminaRegen: (rank) =>
    `${formatPercent((rule.STAMINA_REGEN_RELIC_STEP_PERCENT * rank) / 100, { signed: true })} ${words.pickEffect.oathStaminaRegen}`,
  Antidote: (rank) => words.pickEffect.deepPoisonTroops(antidoteTroopsPerTick(rank)),
} satisfies Record<RelicKind, (rank: number) => string>;

const COMPACT_GUARD_BOOSTS = {
  Blade: compactBlade,
  Ward: compactWard,
} satisfies Record<GuardRelicKind, (bps: number) => string>;

export const relicBoostCompactStat = (kind: GuardRelicKind, percentBps: number): string =>
  COMPACT_GUARD_BOOSTS[kind](percentBps);

const KIND_WORDS: Record<RelicKind, string> = words.relic.kinds;

export const relicName = ({ kind, rank }: ArmyRelic): string => `${tierWord(rank)} ${KIND_WORDS[kind]}`;

export const relicRankedName = (relic: ArmyRelic): RankedWords => [`${relicName(relic)} `, { rank: relic.rank }];

export const relicEffect = ({ kind, rank }: ArmyRelic, base: PickEffectBase): string => RELICS[kind](rank, base);

export const relicCompactStat = ({ kind, rank }: ArmyRelic): string => COMPACT_STATS[kind](rank);

export const relicSeconds = (
  { rank }: ArmyRelic,
  rules: Pick<NativeRows["SliceRules"], "relic_seconds_per_rank">,
): number => rules.relic_seconds_per_rank * rank;

export const relicDuration = (
  relic: ArmyRelic,
  rules: Pick<NativeRows["SliceRules"], "relic_seconds_per_rank">,
): string => formatDuration(relicSeconds(relic, rules), { days: false });

const tierWord = (rank: number): string => {
  const word = sharedWords.tier[rank - 1];
  if (!word) throw new Error(`A relic's tier is 1 to 5, not ${rank}`);
  return word;
};
