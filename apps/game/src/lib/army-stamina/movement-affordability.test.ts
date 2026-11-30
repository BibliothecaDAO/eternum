import { configManager, StaminaManager } from "@bibliothecadao/eternum";
import { TroopTier, TroopType, type Troops } from "@bibliothecadao/types";
import { afterEach, describe, expect, it, vi } from "vitest";

import { resolveMovementStamina } from "./movement-affordability";

const RULES = {
  stamina_gain_per_tick: 1,
  stamina_initial: 0,
  stamina_knight_max: 180,
  stamina_archer_max: 180,
  stamina_paladin_max: 180,
  stamina_travel_stamina_cost: 10,
  stamina_explore_stamina_cost: 20,
  stamina_attack_req: 30,
  stamina_defense_req: 30,
  stamina_travel_wheat_cost: 0,
  stamina_travel_fish_cost: 0,
  stamina_explore_wheat_cost: 0,
  stamina_explore_fish_cost: 0,
  stamina_bonus_value: 0,
  damage_stamina_refund: false,
  capture_stamina_refund: 0,
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("resolveMovementStamina", () => {
  it("reports staminaWait both mid-day and near day end, and omits it once affordable", () => {
    vi.spyOn(configManager, "getTroopStaminaRules").mockReturnValue(RULES);
    vi.spyOn(configManager, "getTick").mockReturnValue(120);

    const now = 10_000;
    const endingSoon: Troops = {
      category: TroopType.Knight,
      tier: TroopTier.T1,
      count: 100n,
      stamina: { amount: 2n, settled_at: now, remainder: 0 },
      staminaMax: 180,
      staminaEffects: { until: now + 360, windows: [] },
      boosts: {
        incr_damage_dealt_percent_num: 0,
        incr_damage_dealt_end_at: 0,
        decr_damage_gotten_percent_num: 0,
        decr_damage_gotten_end_at: 0,
        incr_stamina_regen_percent_num: 0,
        incr_stamina_regen_seconds_left: 0,
        incr_explore_reward_percent_num: 0,
        incr_explore_reward_end_at: 0,
      },
      battle_cooldown_end: 0,
    };

    const blockedNearEnd = resolveMovementStamina({
      actionPath: [{ staminaCost: 20 }],
      timestamp: now,
      liveTroops: endingSoon,
    });
    expect(blockedNearEnd.canAfford).toBe(false);
    expect(blockedNearEnd.currentStamina).toBe(2);
    expect(blockedNearEnd.staminaCost).toBe(20);
    expect(blockedNearEnd.staminaWait).toBe(18 * 120);
    expect(StaminaManager.getStaminaWait(endingSoon, 20, now)).toEqual({
      kind: "day-ends-first",
      waitSeconds: 18 * 120,
    });

    const midDay: Troops = { ...endingSoon, staminaEffects: { until: now + 7_200, windows: [] } };
    const blockedMidDay = resolveMovementStamina({
      actionPath: [{ staminaCost: 20 }],
      timestamp: now,
      liveTroops: midDay,
    });
    expect(blockedMidDay.canAfford).toBe(false);
    expect(blockedMidDay.staminaWait).toBe(18 * 120);

    const covered = resolveMovementStamina({
      actionPath: [{ staminaCost: 2 }],
      timestamp: now,
      liveTroops: endingSoon,
    });
    expect(covered.canAfford).toBe(true);
    expect(covered.staminaWait).toBeUndefined();
  });
});
