import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { useCallback } from "react";
import {
  configManager,
  oathAttackStamina,
  oathBit,
  oathDeepLossPerTick,
  oathRegenBonusPerHour,
} from "@bibliothecadao/eternum";
import type { NativeFactStore, NativeRows } from "@bibliothecadao/eternum/game-client";
import { armyStaminaLevel, armyStaminaMax, exploreStaminaCost } from "@bibliothecadao/eternum/troop-stamina";
import { RESOURCE_PRECISION, TroopTier, TroopType } from "@bibliothecadao/types";

import type { PickEffectBase } from "./pick-effect-format";
import { combatMarkOf } from "./sites/combat-mark";

const PICK_EFFECT_MODELS = [
  "GameRegistry",
  "SliceRules",
  "DeepRules",
  "ExplorerTroops",
  "ArmyProgress",
  "ArmyStamina",
] as const;

type ArmyBasis = { category: TroopType; tier: TroopTier; staminaLevel: number; oaths: number };

const RULES_ARMY: ArmyBasis = { category: TroopType.Knight, tier: TroopTier.T1, staminaLevel: 0, oaths: 0 };

type PickRules = {
  clockScale: number | undefined;
  slice: NativeRows["SliceRules"] | undefined;
  deep: NativeRows["DeepRules"] | undefined;
};

const readPickRules = (store: Pick<NativeFactStore, "get">, gameId: number): PickRules => ({
  clockScale: store.get("GameRegistry", { game_id: gameId })?.clock_scale,
  slice: store.get("SliceRules", { game_id: gameId }),
  deep: store.get("DeepRules", { game_id: gameId }),
});

export function readPickEffectBase(
  store: Pick<NativeFactStore, "get">,
  gameId: number,
  army: ArmyBasis = RULES_ARMY,
): PickEffectBase {
  return pickEffectBaseOf(readPickRules(store, gameId), army);
}

function pickEffectBaseOf({ clockScale, slice, deep }: PickRules, army: ArmyBasis = RULES_ARMY): PickEffectBase {
  const tickSeconds = slice ? Math.max(1, Number(slice.tick_config.armies_tick_in_seconds)) : undefined;
  return {
    combatIcon: combatMarkOf(army.category).icon,
    attackStamina: slice && oathAttackStamina(army.oaths, slice.troop_stamina_config.stamina_attack_req),
    revealStamina: slice && exploreStaminaCost(slice, army.category, army.oaths),
    maxStamina: slice && armyStaminaMax(slice.troop_stamina_config, army, army),
    staminaPerSecond:
      slice && tickSeconds !== undefined && clockScale !== undefined
        ? slice.troop_stamina_config.stamina_gain_per_tick / tickSeconds +
          oathRegenBonusPerHour(army.oaths, clockScale) / 3600
        : undefined,
    clockScale,
    deepLossPerTick: deep
      ? Number(oathDeepLossPerTick(army.oaths, BigInt(deep.loss_per_tick))) / RESOURCE_PRECISION
      : undefined,
    deepBaseLossPerTick: deep ? Number(deep.loss_per_tick) / RESOURCE_PRECISION : undefined,
    oaths: army.oaths,
  };
}

function readArmyBasis(store: NativeFactStore, gameId: number, explorerId: number): ArmyBasis | undefined {
  const army = store.get("ExplorerTroops", { game_id: gameId, explorer_id: explorerId });
  const staminaLevel = armyStaminaLevel(store, gameId, explorerId);
  if (!army || staminaLevel === undefined) return undefined;
  const progress = store.get("ArmyProgress", { game_id: gameId, explorer_id: explorerId });
  return { category: army.troops.category, tier: army.troops.tier, staminaLevel, oaths: progress?.oaths ?? 0 };
}

export function usePickEffectBase(explorerId: number | null): (without?: number) => PickEffectBase {
  const gameId = configManager.getActiveGameId();
  const select = useCallback(
    (store: NativeFactStore) => ({
      army: explorerId === null ? undefined : readArmyBasis(store, gameId, explorerId),
      rules: readPickRules(store, gameId),
    }),
    [explorerId, gameId],
  );
  const { army, rules } = useNativeSelection(PICK_EFFECT_MODELS, select);
  return (without) =>
    pickEffectBaseOf(rules, army && without !== undefined ? { ...army, oaths: army.oaths & ~oathBit(without) } : army);
}
