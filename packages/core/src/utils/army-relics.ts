import { ARMY_RELIC_KIND_NAMES, ResourcesIds, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { type NativeRows } from "../../../../contracts/l3/world-native/schema/client.gen";
import { nativeRuleConstants } from "../../../../contracts/l3/world-native/schema/balance.gen";
import type { NativeFactStore } from "../client/native-fact-store";
import { oathDeepLossPerTick } from "./oaths";

export function armyRelicsEnabled(store: Pick<NativeFactStore, "get">, gameId: number): boolean | undefined {
  const rules = store.get("SliceRules", { game_id: gameId });
  return rules && rules.day_unit_seconds !== 0;
}

type ArmyKey = Pick<NativeRows["ExplorerTroops"], "game_id" | "explorer_id">;
type RelicKind = NativeRows["ArmyRelicEffect"]["kind"];
type PercentRelicKind = Exclude<RelicKind, "Antidote">;

const RELIC_KIND_NAMES: Record<RelicKind, string> = ARMY_RELIC_KIND_NAMES;

export function armyRelicKindName(kind: string): string | undefined {
  return Object.hasOwn(RELIC_KIND_NAMES, kind) ? RELIC_KIND_NAMES[kind as RelicKind] : undefined;
}

const BONUS_PER_RANK = {
  Blade: nativeRuleConstants.RELIC_BLADE_BPS,
  Ward: nativeRuleConstants.RELIC_WARD_BPS,
  Plunder: nativeRuleConstants.RELIC_PLUNDER_BPS,
  StaminaRegen: nativeRuleConstants.STAMINA_REGEN_RELIC_STEP_PERCENT * 100,
} satisfies Record<PercentRelicKind, number>;

const SLOT_FIELDS = {
  Blade: "blade",
  Ward: "ward",
  Plunder: "plunder",
  StaminaRegen: "stamina_regen",
  Antidote: "antidote",
} as const satisfies Record<RelicKind, keyof Omit<NativeRows["ArmyRelics"], "game_id" | "explorer_id">>;

export type ArmyRelicLoadout = Pick<
  NativeRows["ArmyRelics"],
  "blade" | "ward" | "plunder" | "stamina_regen" | "antidote"
>;

export type RelicCollectOutcome =
  | "Collected"
  | "Replaced"
  | "Merged"
  | "Discarded"
  | "ExtendedActive"
  | "ReplacedActive"
  | "DiscardedActive";

export type ArmyRelicEffect = Pick<NativeRows["ArmyRelicEffect"], "rank" | "expires_at">;

export function armyRelicRank(loadout: ArmyRelicLoadout | null | undefined, kind: RelicKind): number {
  return loadout ? loadout[SLOT_FIELDS[kind]] : 0;
}

export function collectArmyRelic(
  carriedRank: number,
  foundRank: number,
  effect: ArmyRelicEffect | null,
  now: bigint,
  secondsPerRank: number,
): {
  carriedRank: number;
  effect: ArmyRelicEffect | null;
  previousRank: number;
  resultRank: number;
  outcome: RelicCollectOutcome;
} {
  if (effect && now < effect.expires_at) {
    const previousRank = effect.rank;
    if (foundRank === previousRank) {
      return {
        carriedRank,
        effect: { ...effect, expires_at: effect.expires_at + BigInt(secondsPerRank) * BigInt(foundRank) },
        previousRank,
        resultRank: previousRank,
        outcome: "ExtendedActive",
      };
    }
    if (foundRank > previousRank) {
      return { carriedRank: foundRank, effect: null, previousRank, resultRank: foundRank, outcome: "ReplacedActive" };
    }
    return { carriedRank, effect, previousRank, resultRank: previousRank, outcome: "DiscardedActive" };
  }

  const previousRank = carriedRank;
  if (previousRank === 0 || foundRank > previousRank) {
    return {
      carriedRank: foundRank,
      effect,
      previousRank,
      resultRank: foundRank,
      outcome: previousRank === 0 ? "Collected" : "Replaced",
    };
  }
  if (foundRank === previousRank && previousRank < nativeRuleConstants.ATTRIBUTE_CAP) {
    const resultRank = previousRank + 1;
    return { carriedRank: resultRank, effect, previousRank, resultRank, outcome: "Merged" };
  }
  return { carriedRank, effect, previousRank, resultRank: previousRank, outcome: "Discarded" };
}

export function deepLossForArmy(oaths: number, baseLoss: bigint, antidoteRank: number): bigint {
  const afterVitriol = oathDeepLossPerTick(oaths, baseLoss);
  const reduction = BigInt(antidoteTroopsPerTick(antidoteRank)) * RESOURCE_PRECISION_BIGINT;
  return afterVitriol > reduction ? afterVitriol - reduction : 0n;
}

export function troopsAfterDeepTicks(
  troops: bigint,
  oaths: number,
  baseLoss: bigint,
  antidote: ArmyRelicEffect | undefined,
  lastTick: bigint,
  tick: bigint,
  interval: bigint,
): bigint {
  if (tick <= lastTick) return troops;
  const expiryTick = (antidote?.expires_at ?? 0n) / interval;
  const coveredUntil = tick < expiryTick ? tick : expiryTick;
  const covered = coveredUntil > lastTick ? coveredUntil - lastTick : 0n;
  const loss =
    covered * deepLossForArmy(oaths, baseLoss, antidote?.rank ?? 0) +
    (tick - lastTick - covered) * deepLossForArmy(oaths, baseLoss, 0);
  return troops > loss ? troops - loss : 0n;
}

export function antidoteRankAtTick(antidote: ArmyRelicEffect | undefined, tick: bigint, interval: bigint): number {
  return antidote && tick * interval <= antidote.expires_at ? antidote.rank : 0;
}

export function antidoteTroopsPerTick(rank: number): number {
  return rank * nativeRuleConstants.RELIC_ANTIDOTE_TROOPS_PER_RANK;
}

/** A missing effect is zero only once the army's snapshot proves its absence. */
export function armyRelicBonus(
  store: Pick<NativeFactStore, "requireOrAbsent">,
  army: ArmyKey,
  kind: PercentRelicKind,
  timestamp: number,
): number | undefined {
  const result = store.requireOrAbsent("ArmyRelicEffect", {
    game_id: army.game_id,
    explorer_id: army.explorer_id,
    kind,
  });
  if (!result.known) return undefined;
  const effect = result.known;
  if (effect.rank === 0 || effect.expires_at === 0n) return 0;
  return BigInt(Math.floor(timestamp)) < effect.expires_at ? BONUS_PER_RANK[kind] * effect.rank : 0;
}

export function staminaRegenBoost(
  store: Pick<NativeFactStore, "get" | "subscriptionScope" | "requireOrAbsent">,
  army: ArmyKey,
  settledAt: number,
): { incr_stamina_regen_percent_num: number; incr_stamina_regen_seconds_left: number } | undefined {
  const none = { incr_stamina_regen_percent_num: 0, incr_stamina_regen_seconds_left: 0 };
  const enabled = armyRelicsEnabled(store, army.game_id);
  if (enabled === undefined) return undefined;
  if (!enabled) return none;
  const result = store.requireOrAbsent("ArmyRelicEffect", {
    game_id: army.game_id,
    explorer_id: army.explorer_id,
    kind: "StaminaRegen",
  });
  if (!result.known) return undefined;
  const effect = result.known;
  if (effect.rank === 0 || Number(effect.expires_at) <= settledAt) return none;
  return {
    incr_stamina_regen_percent_num: BONUS_PER_RANK.StaminaRegen * effect.rank,
    incr_stamina_regen_seconds_left: Math.min(Number(effect.expires_at) - settledAt, 65535),
  };
}

/** Plunder multiplies only labor and Essence, before the home's capacity clips the payout. */
export function armyRelicReward(
  store: Pick<NativeFactStore, "requireOrAbsent">,
  army: ArmyKey,
  reward: { resourceType: ResourcesIds; amount: bigint },
  timestamp: number,
): typeof reward | undefined {
  if (reward.resourceType !== ResourcesIds.Labor && reward.resourceType !== ResourcesIds.Essence) return reward;
  const bonus = armyRelicBonus(store, army, "Plunder", timestamp);
  return bonus === undefined ? undefined : { ...reward, amount: (reward.amount * BigInt(10_000 + bonus)) / 10_000n };
}
