import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { useCallback } from "react";
import {
  configManager,
  oathAttackStamina,
  oathBit,
  oathDeepLossPerTick,
  oathRegenBonusPerHour,
} from "@bibliothecadao/eternum";
import {
  deepArmyPoison,
  deepOuterPoison,
  type NativeFactStore,
  type NativeRows,
} from "@bibliothecadao/eternum/game-client";
import { armyStaminaLevel, armyStaminaMax, exploreStaminaCost } from "@bibliothecadao/eternum/troop-stamina";
import { RESOURCE_PRECISION, TroopTier, TroopType } from "@bibliothecadao/types";

import type { PickEffectBase } from "./pick-effect-format";
import { combatMarkOf } from "./sites/combat-mark";

const PICK_EFFECT_MODELS = [
  "GameRegistry",
  "SliceRules",
  "SettlementRules",
  "DeepRules",
  "DeepRing",
  "DeepDay",
  "DeepArmy",
  "ArmyDay",
  "ExplorerTroops",
  "TileOccupancy",
  "ArmyProgress",
  "ArmyStamina",
] as const;

type ArmyBasis = { category: TroopType; tier: TroopTier; staminaLevel: number; oaths: number };

const RULES_ARMY: ArmyBasis = { category: TroopType.Knight, tier: TroopTier.T1, staminaLevel: 0, oaths: 0 };

type PickRules = {
  clockScale: number | undefined;
  slice: NativeRows["SliceRules"] | undefined;
  poison: bigint | undefined;
};

const readPickRules = (
  store: Pick<NativeFactStore, "get" | "entityOccupancy">,
  gameId: number,
  explorerId: number | null,
): PickRules => ({
  clockScale: store.get("GameRegistry", { game_id: gameId })?.clock_scale,
  slice: store.get("SliceRules", { game_id: gameId }),
  poison: readPoison(store, gameId, explorerId),
});

function readPoison(
  store: Pick<NativeFactStore, "get" | "entityOccupancy">,
  game_id: number,
  explorer_id: number | null,
): bigint | undefined {
  if (!store.get("DeepRules", { game_id })) return undefined;
  if (explorer_id !== null && store.get("DeepArmy", { game_id, explorer_id }))
    return deepArmyPoison(store, { game_id, explorer_id });
  return deepOuterPoison(store, game_id);
}

export function readPickEffectBase(
  store: Pick<NativeFactStore, "get" | "entityOccupancy">,
  gameId: number,
  army: ArmyBasis = RULES_ARMY,
): PickEffectBase {
  return pickEffectBaseOf(readPickRules(store, gameId, null), army);
}

function pickEffectBaseOf({ clockScale, slice, poison }: PickRules, army: ArmyBasis = RULES_ARMY): PickEffectBase {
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
    deepLossPerTick:
      poison === undefined ? undefined : Number(oathDeepLossPerTick(army.oaths, poison)) / RESOURCE_PRECISION,
    deepBaseLossPerTick: poison === undefined ? undefined : Number(poison) / RESOURCE_PRECISION,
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
      rules: readPickRules(store, gameId, explorerId),
    }),
    [explorerId, gameId],
  );
  const { army, rules } = useNativeSelection(PICK_EFFECT_MODELS, select);
  return (without) =>
    pickEffectBaseOf(rules, army && without !== undefined ? { ...army, oaths: army.oaths & ~oathBit(without) } : army);
}
