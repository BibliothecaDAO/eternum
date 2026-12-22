import { describe, expect, it } from "vitest";
import { TROOP_TIERS, TroopTier, TroopType, type Troops } from "@bibliothecadao/types";
import {
  affordableAt,
  musterStamina,
  nextStaminaRefill,
  projectedFullAt,
  staminaAt,
  staminaWaitStatus,
  troopStaminaLimits,
  type TroopStaminaRules,
} from "./troop-stamina";

/** One game's rules, as its SliceRules carries them: knights hold 120 at T1 and regain 20 a tick. */
const rules = {
  stamina_initial: 35,
  stamina_knight_max: 120,
  stamina_paladin_max: 140,
  stamina_archer_max: 100,
  t2_max_bonus: 20,
  t3_max_bonus: 40,
  stamina_gain_per_tick: 20,
} as unknown as TroopStaminaRules;

const knight = (amount: number, settledAt: number, boost = { percent: 0, seconds: 0 }): Troops => ({
  category: TroopType.Knight,
  tier: TroopTier.T1,
  count: 10n,
  stamina: { amount: BigInt(amount), settled_at: settledAt, remainder: 0 },
  boosts: {
    incr_damage_dealt_percent_num: 0,
    incr_damage_dealt_end_at: 0,
    decr_damage_gotten_percent_num: 0,
    decr_damage_gotten_end_at: 0,
    incr_stamina_regen_percent_num: boost.percent,
    incr_stamina_regen_seconds_left: boost.seconds,
    incr_explore_reward_percent_num: 0,
    incr_explore_reward_end_at: 0,
  },
  battle_cooldown_end: 0,
});

describe("stamina under one game's rules", () => {
  it.each([
    [30, 60, 2, 0, 1n],
    [20, 60, 3, 0, 1n],
    [1, 120, 120, 0, 1n],
    [30, 60, 4, 5_000, 3n],
  ])(
    "regains %i per %i seconds: after %i seconds with %i boost bps it pays %s",
    (gain, period, elapsed, percent, expected) => {
      const troops = knight(0, 101, { percent, seconds: 180 });
      expect(staminaAt(troops, 101 + elapsed, { ...rules, stamina_gain_per_tick: gain }, period).amount).toBe(expected);
      expect(staminaAt(troops, 102, { ...rules, stamina_gain_per_tick: gain }, period).amount).toBe(0n);
    },
  );

  const settle = (troops: Troops, now: number, gain = 7) => {
    const bar = staminaAt(troops, now, { ...rules, stamina_gain_per_tick: gain }, 60);
    return {
      ...troops,
      stamina: { amount: bar.amount, settled_at: bar.settled_at, remainder: bar.remainder },
      boosts: { ...troops.boosts, incr_stamina_regen_seconds_left: bar.boostSecondsLeft },
    };
  };

  it.each([0, 3_333, 5_000, 10_000])(
    "pays the same stamina with %i bps regeneration settled once, every second, or irregularly",
    (percent) => {
      for (let seconds = 1; seconds <= 137; seconds++) {
        const initial = knight(0, 101, { percent, seconds: 17 });
        let repeated = initial;
        let irregular = initial;
        for (let now = 102; now <= 101 + seconds; now++) {
          repeated = settle(repeated, now);
          if (now % 7 === 0) irregular = settle(irregular, now);
        }
        const once = settle(initial, 101 + seconds);
        expect(repeated.stamina.amount).toBe(once.stamina.amount);
        expect(settle(irregular, 101 + seconds).stamina.amount).toBe(once.stamina.amount);
      }
    },
  );

  it("pays the same stamina across a boost starting and ending inside the span", () => {
    const initial = knight(0, 101);
    const apply = (troops: Troops) => ({
      ...troops,
      boosts: { ...troops.boosts, incr_stamina_regen_percent_num: 3_333, incr_stamina_regen_seconds_left: 9 },
    });
    const once = settle(apply(settle(initial, 106)), 130);
    let repeated = initial;
    for (let now = 102; now <= 130; now++) {
      repeated = settle(repeated, now);
      if (now === 106) repeated = apply(repeated);
    }
    expect(repeated.stamina.amount).toBe(once.stamina.amount);
    expect(once.stamina.amount).toBe(3n);
    expect(settle(once, 190).stamina.amount).toBe(10n);
    for (let now = 131; now <= 190; now++) {
      expect(settle(repeated, now).stamina.amount).toBe(settle(once, now).stamina.amount);
    }
  });

  it("never banks regeneration or an unused boost while the bar is full", () => {
    const full = settle(knight(120, 101, { percent: 5_000, seconds: 3 }), 110);
    expect(full.stamina.amount).toBe(120n);
    const spent = { ...full, stamina: { ...full.stamina, amount: 0n } };
    expect(settle(spent, 111).stamina.amount).toBe(0n);
    expect(settle(spent, 117).stamina.amount).toBe(0n);
    expect(settle(spent, 118).stamina.amount).toBe(0n);
    expect(settle(spent, 119).stamina.amount).toBe(1n);
  });

  it("raises a tier's maximum by the game's T2 and T3 bonus", () => {
    const blitz = { ...rules, stamina_knight_max: 120, t2_max_bonus: 40, t3_max_bonus: 100 };
    expect(TROOP_TIERS.map((tier) => troopStaminaLimits(blitz, TroopType.Knight, tier).staminaMax)).toEqual([
      120, 160, 220,
    ]);
  });

  it("initializes an untouched bar and respects the resolved maximum", () => {
    expect(staminaAt(knight(0, 0), 104, rules, 60).amount).toBe(35n);
    const troops = { ...knight(150, 101), tier: TroopTier.T3, staminaMax: 180 };
    expect(staminaAt(troops, 161, rules, 60).amount).toBe(170n);
    expect(staminaAt(troops, 191, rules, 60).amount).toBe(180n);
  });

  it("musters into a never-used slot at the game's initial stamina, under its tier's maximum and Stamina research", () => {
    const fresh = { slot: 0, explorerId: 0n, bar: null };
    expect(musterStamina(fresh, { category: TroopType.Knight, tier: TroopTier.T1 }, 101, rules, 0, 60)).toEqual({
      amount: 35,
      max: 120,
    });
    expect(musterStamina(fresh, { category: TroopType.Paladin, tier: TroopTier.T3 }, 101, rules, 6, 60)).toEqual({
      amount: 35,
      max: 240,
    });
    expect(
      musterStamina(
        fresh,
        { category: TroopType.Archer, tier: TroopTier.T1 },
        101,
        { ...rules, stamina_initial: 150 },
        0,
        60,
      ),
    ).toEqual({ amount: 100, max: 100 });
  });

  it("takes over the bar its slot holds, regenerating and capped at the new army's tier maximum", () => {
    TROOP_TIERS.forEach((tier, level) => {
      const troop = { category: TroopType.Knight, tier };
      const max = 120 + 20 * level;
      const left = (amount: number) => ({ slot: 0, explorerId: 0n, bar: knight(amount, 101).stamina });
      expect(musterStamina(left(180), troop, 102, rules, 0, 60)).toEqual({ amount: max, max });
      expect(musterStamina(left(7), troop, 104, rules, 0, 60)).toEqual({ amount: 8, max });
    });
  });

  it("finds the exact second a cost is affordable across boost expiry, and refuses unreachable costs", () => {
    const troops = knight(10, 101, { percent: 5_000, seconds: 3 });
    expect(affordableAt(troops, 101, rules, 60, 12)).toBe(106);
    expect(affordableAt(troops, 101, rules, 60, 121)).toBeNull();
    expect(affordableAt(troops, 101, { ...rules, stamina_gain_per_tick: 0 }, 60, 11)).toBeNull();
  });

  it("settles Mist Tide, its exact quorum end and Second Wind without replaying today's rate over history", () => {
    const troops: Troops = {
      ...knight(0, 101),
      staminaEffects: {
        until: 300,
        windows: [
          { start: 101, end: 131, rateBps: 5_000 },
          { start: 161, end: 191, rateBps: 20_000 },
        ],
      },
    };
    expect(staminaAt(troops, 191, rules, 60)).toEqual({
      amount: 35n,
      settled_at: 191,
      remainder: 0,
      boostSecondsLeft: 0,
    });
    expect(affordableAt(troops, 101, rules, 60, 5)).toBe(131);
    expect(affordableAt(troops, 101, rules, 60, 15)).toBe(161);
    expect(affordableAt(troops, 101, rules, 60, 35)).toBe(191);
    expect(affordableAt(troops, 101, rules, 60, 120)).toBeNull();
    expect(affordableAt(troops, 300, rules, 60, 0)).toBeNull();
    expect(staminaAt(troops, 301, rules, 60)).toEqual(staminaAt(troops, 300, rules, 60));
  });

  it("carries the same fraction across effect boundaries, arbitrary reads and boost expiry", () => {
    const initial: Troops = {
      ...knight(0, 101, { percent: 3_333, seconds: 17 }),
      staminaEffects: {
        until: 300,
        windows: [
          { start: 101, end: 111, rateBps: 5_000 },
          { start: 121, end: 131, rateBps: 20_000 },
        ],
      },
    };
    const once = settle(initial, 150);
    let repeated = initial;
    for (let now = 102; now <= 150; now++) repeated = settle(repeated, now);
    expect(repeated.stamina).toEqual(once.stamina);
    expect(repeated.boosts).toEqual(once.boosts);
    expect(once.stamina).toEqual({ amount: 6n, settled_at: 150, remainder: 27_596_220 });
  });

  it("multiplies Enlightenment flat hourly bonus with Stamina Regen relic boosts", () => {
    const seasonRules = { ...rules, stamina_gain_per_tick: 1, stamina_knight_max: 180 };
    const boosted: Troops = {
      ...knight(0, 1_000, { percent: 2_000, seconds: 3_600 }),
      staminaMax: 180,
      staminaEffects: { until: Infinity, windows: [], bonusPerHour: 10 },
    };
    expect(staminaAt(boosted, 4_600, seasonRules, 120).amount).toBe(48n);
  });

  it("inherits a vacated slot's effect-adjusted bar without minting stamina", () => {
    const slot = {
      slot: 0,
      explorerId: 0n,
      bar: knight(0, 101).stamina,
      effects: { until: 300, windows: [{ start: 101, end: 161, rateBps: 5_000 }] },
    };
    expect(musterStamina(slot, { category: TroopType.Knight, tier: TroopTier.T1 }, 161, rules, 0, 60)).toEqual({
      amount: 10,
      max: 120,
    });
  });

  it("projects time to full stamina across day.end with Titans, Enlightenment, and Mist Tide while keeping affordableAt bounded", () => {
    const seasonRules = { ...rules, stamina_gain_per_tick: 1, stamina_knight_max: 150 };
    const now = 10_000;
    const dayEnd = now + 3_600;
    const troops: Troops = {
      ...knight(169, now),
      staminaMax: 348,
      staminaEffects: { until: dayEnd, windows: [], bonusPerHour: 10 },
    };
    expect(affordableAt(troops, now, seasonRules, 120, 348)).toBeNull();
    const expectedSeconds = Math.ceil((179 * 3_600) / 40);
    expect(projectedFullAt(troops, now, seasonRules, 120)).toBe(now + expectedSeconds);

    const mistTroops: Troops = {
      ...troops,
      staminaEffects: {
        until: dayEnd,
        windows: [{ start: now, end: dayEnd, rateBps: 5_000 }],
        bonusPerHour: 10,
      },
    };
    expect(affordableAt(mistTroops, now, seasonRules, 120, 348)).toBeNull();
    expect(projectedFullAt(mistTroops, now, seasonRules, 120)).toBe(dayEnd + Math.ceil(((179 - 20) * 3_600) / 40));

    const alreadyFull: Troops = { ...troops, stamina: { amount: 348n, settled_at: now, remainder: 0 } };
    expect(projectedFullAt(alreadyFull, now, seasonRules, 120)).toBe(now);

    const afterDayEnd = dayEnd + 500;
    expect(affordableAt(troops, afterDayEnd, seasonRules, 120, 348)).toBeNull();
    expect(projectedFullAt(troops, afterDayEnd, seasonRules, 120)).toBe(
      afterDayEnd + Math.ceil(((348 - 209) * 3_600) / 40),
    );
  });

  it("classifies stamina readiness as ready before day.end, day-ends-first when day.end arrives earlier, or unreachable", () => {
    const seasonRules = { ...rules, stamina_gain_per_tick: 1, stamina_knight_max: 180 };
    const now = 10_000;
    const shortDayEnd = now + 360;
    const longDayEnd = now + 7_200;
    const endingSoon: Troops = {
      ...knight(2, now),
      staminaMax: 180,
      staminaEffects: { until: shortDayEnd, windows: [] },
    };
    expect(affordableAt(endingSoon, now, seasonRules, 120, 30)).toBeNull();
    expect(staminaWaitStatus(endingSoon, now, seasonRules, 120, 30)).toEqual({
      kind: "day-ends-first",
      waitSeconds: 28 * 120,
    });

    const midDay: Troops = {
      ...endingSoon,
      staminaEffects: { until: longDayEnd, windows: [] },
    };
    expect(staminaWaitStatus(midDay, now, seasonRules, 120, 30)).toEqual({
      kind: "ready",
      readyAt: now + 28 * 120,
      waitSeconds: 28 * 120,
    });

    expect(staminaWaitStatus(endingSoon, now, seasonRules, 120, 181)).toEqual({ kind: "unreachable" });
    expect(staminaWaitStatus(endingSoon, now, { ...seasonRules, stamina_gain_per_tick: 0 }, 120, 30)).toEqual({
      kind: "unreachable",
    });
    expect(staminaWaitStatus(endingSoon, shortDayEnd, seasonRules, 120, 30)).toEqual({ kind: "unreachable" });
  });
});

describe("Stamina Refill", () => {
  it("gives a fifth less at each repeat of the day, rounded down, on two bars", () => {
    const gains = (max: number) => [0, 1, 2, 3, 4].map((used) => nextStaminaRefill({ current: 0, max }, used));
    expect(gains(240)).toEqual([240, 192, 153, 122, 98]);
    expect(gains(450)).toEqual([450, 360, 288, 230, 184]);
  });

  it("gives nothing once a repeat rounds down to zero, and stays exact far past it", () => {
    expect(nextStaminaRefill({ current: 0, max: 240 }, 24)).toBe(1);
    expect(nextStaminaRefill({ current: 0, max: 240 }, 25)).toBe(0);
    expect(nextStaminaRefill({ current: 0, max: 240 }, 255)).toBe(0);
  });

  it("adds only the room the bar has left", () => {
    expect(nextStaminaRefill({ current: 20, max: 240 }, 1)).toBe(192);
    expect(nextStaminaRefill({ current: 100, max: 240 }, 1)).toBe(140);
    expect(nextStaminaRefill({ current: 240, max: 240 }, 0)).toBe(0);
  });
});
