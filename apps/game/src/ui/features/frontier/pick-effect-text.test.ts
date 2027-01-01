import { describe, expect, it } from "vitest";
import { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { oathBit } from "@bibliothecadao/eternum";
import { nativeOathConstants as oaths, nativeRuleConstants } from "@bibliothecadao/eternum/game-client";
import { TroopTier, TroopType, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { DEEP_RULES } from "../../../../../../packages/core/src/test-support/deep-rules";
import { gameRegistryRow } from "../../../../../../packages/core/src/test-support/game-registry";
import release from "../../../../../../contracts/l3/world-native/schema/release-definition.json";

import { readPickEffectBase } from "./pick-effect-text";
import { combatMarkOf } from "./sites/combat-mark";

describe("an army's effect figures", () => {
  it("reads live SliceRules and DeepRules without silent defaults when absent", () => {
    const store = new NativeFactStore();
    expect(readPickEffectBase(store, 1)).toEqual({
      combatIcon: combatMarkOf(TroopType.Knight).icon,
      attackStamina: undefined,
      revealStamina: undefined,
      maxStamina: undefined,
      staminaPerSecond: undefined,
      deepLossPerTick: undefined,
      deepBaseLossPerTick: undefined,
      oaths: 0,
    });
    store.applyFacts([
      { model: "GameRegistry", key: "0x3", value: gameRegistryRow() },
      {
        model: "SliceRules",
        key: "0x1",
        value: {
          ...release.definition.rules,
          game_id: 1,
          tick_config: { ...release.definition.rules.tick_config, armies_tick_in_seconds: 60 },
          troop_stamina_config: {
            ...release.definition.rules.troop_stamina_config,
            stamina_attack_req: 40,
            stamina_explore_stamina_cost: 25,
            stamina_knight_max: 200,
            stamina_gain_per_tick: 1,
          },
        },
      },
      {
        model: "DeepRules",
        key: "0x2",
        value: {
          ...DEEP_RULES,
          game_id: 1,
          loss_per_tick: String(350n * RESOURCE_PRECISION_BIGINT),
        },
      },
    ] as never);
    expect(readPickEffectBase(store, 1)).toEqual({
      combatIcon: combatMarkOf(TroopType.Knight).icon,
      attackStamina: 40,
      revealStamina: 25,
      maxStamina: 200,
      staminaPerSecond: 1 / 60,
      clockScale: 1,
      deepLossPerTick: 350,
      deepBaseLossPerTick: 350,
      oaths: 0,
    });
    const scouts = { category: TroopType.Paladin, tier: TroopTier.T1, staminaLevel: 0, oaths: 0 };
    expect(readPickEffectBase(store, 1, scouts).revealStamina).toBe(nativeRuleConstants.SCOUT_EXPLORE_STAMINA);
    const sworn = (oath: number) => readPickEffectBase(store, 1, { ...scouts, oaths: oathBit(oath) });
    expect(sworn(oaths.FOX).revealStamina).toBe(
      Math.floor((nativeRuleConstants.SCOUT_EXPLORE_STAMINA * (100 - oaths.FOX_REVEAL_DISCOUNT_PERCENT)) / 100),
    );
    expect(sworn(oaths.ANGER).attackStamina).toBe(40 - oaths.ANGER_ATTACK_DISCOUNT);
    expect(sworn(oaths.VITRIOL).deepLossPerTick).toBe(Math.max(0, 350 - oaths.VITRIOL_TROOPS_PER_TICK));
    expect(sworn(oaths.ENLIGHTENMENT).staminaPerSecond).toBeCloseTo(1 / 60 + oaths.ENLIGHTENMENT_REGEN_STAMINA / 3600);
    expect(sworn(oaths.TITANS).maxStamina! - readPickEffectBase(store, 1, scouts).maxStamina!).toBe(
      oaths.TITANS_STAMINA,
    );
    expect(readPickEffectBase(store, 1, { ...scouts, staminaLevel: 2 }).maxStamina).toBeGreaterThan(
      readPickEffectBase(store, 1, scouts).maxStamina!,
    );
  });
});
