import { readFileSync } from "node:fs";
import { BiomeType, BiomeTypeToId, TroopTier, TroopType, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { nativeFamilyConstants } from "../../../../contracts/l3/world-native/schema/balance.gen";
import release from "../../../../contracts/l3/world-native/schema/release-definition.json";
import { describe, expect, it } from "vitest";
import { CombatSimulator } from "./combat-simulator";
import { nativeOathConstants as oathConstants } from "../../../../contracts/l3/world-native/schema/balance.gen";
import {
  type CombatRules,
  type ExchangeTroops,
  forecastFight,
  resolveExchange,
  isCombatGuard,
} from "./combat-exchange";
import type { Stance } from "./boss-powers";
import { VEIL_BOSS_KINDS } from "./veil-boss";

const FIXTURE = new URL("../../../../contracts/l3/world-native/tests/fixtures/frontier-combat-v4.txt", import.meta.url);
const HEADER_FELTS = 24;
const RECORD_FELTS = 42;
const CATEGORIES = ["Knight", "Paladin", "Archer"] as const;
const TIERS = ["T1", "T2", "T3"] as const;
const BIOMES = new Map(Object.entries(BiomeTypeToId).map(([biome, id]) => [id, biome as BiomeType]));

const readFixture = () => {
  const felts = readFileSync(FIXTURE, "utf8").trim().split(/\s+/).map(BigInt);
  let index = 0;
  const next = () => {
    const felt = felts[index++];
    if (felt === undefined) throw new Error("Truncated combat fixture");
    return felt;
  };
  const header = Array.from({ length: HEADER_FELTS }, next);
  const [version, caseCount] = header;
  if (version !== 4n) throw new Error(`Combat fixture version ${version}`);
  if (felts.length !== HEADER_FELTS + Number(caseCount) * RECORD_FELTS) throw new Error("Combat fixture length");
  const rules = readRules(header.slice(2));
  const cases = Array.from({ length: Number(caseCount) }, () => readCase(next, rules.tickSeconds));
  return { rules, cases };
};

const readRules = (felts: bigint[]): CombatRules => {
  const [biomeBonus, scaling, t1, t2, t3, ...stamina] = felts;
  const flags = stamina.map(Number);
  return {
    family: nativeFamilyConstants.FRONTIER,
    cooldownSeconds: 0,
    tickSeconds: flags[16]!,
    damage: {
      damage_biome_bonus_num: Number(biomeBonus),
      damage_scaling_factor: scaling!,
      t1_damage_value: t1!,
      t2_damage_multiplier: t2!,
      t3_damage_multiplier: t3!,
    },
    stamina: {
      stamina_gain_per_tick: flags[0]!,
      stamina_initial: flags[1]!,
      stamina_bonus_value: flags[2]!,
      stamina_knight_max: flags[3]!,
      stamina_paladin_max: flags[4]!,
      stamina_archer_max: flags[5]!,
      stamina_attack_req: flags[6]!,
      stamina_defense_req: flags[7]!,
      stamina_explore_stamina_cost: flags[8]!,
      stamina_travel_stamina_cost: flags[9]!,
      stamina_explore_wheat_cost: flags[10]!,
      stamina_explore_fish_cost: flags[11]!,
      stamina_travel_wheat_cost: flags[12]!,
      stamina_travel_fish_cost: flags[13]!,
      damage_stamina_refund: flags[14] === 1,
      capture_stamina_refund: flags[15]!,
      ...release.definition.troops.stamina_tiers,
    },
  };
};

const readSide = (next: () => bigint, currentTick: bigint, tickSeconds: number): ExchangeTroops => {
  const category = CATEGORIES[Number(next())]!;
  const tier = TIERS[Number(next())]!;
  const count = next();
  // The archived vector stores a tick index; convert its input to seconds.
  const stamina = { amount: next(), settled_at: Number(next()) * tickSeconds, remainder: 0 };
  const damageBonusPercent = Number(next());
  return {
    category,
    tier,
    count,
    stamina,
    boosts: {
      incr_damage_dealt_percent_num: damageBonusPercent * 100,
      incr_damage_dealt_end_at: (Number(currentTick) + 1) * tickSeconds,
      decr_damage_gotten_percent_num: 0,
      decr_damage_gotten_end_at: 0,
      incr_stamina_regen_percent_num: 0,
      incr_stamina_regen_seconds_left: 0,
      incr_explore_reward_percent_num: 0,
      incr_explore_reward_end_at: 0,
    },
    battle_cooldown_end: 0,
  };
};

const readStance = (next: () => bigint): Stance => {
  const kind = VEIL_BOSS_KINDS[Number(next()) - 1];
  const points = Number(next());
  const [, shield, hits] = [next(), next(), next(), next()] as const;
  return {
    ...(kind ? { power: { kind, points } } : {}),
    shield,
    hitsInARow: Number(hits),
  };
};

const readHitCounts = (next: () => bigint) => {
  const [, , attacker, defender] = [next(), next(), next(), next()] as const;
  return { attackerHits: Number(attacker), defenderHits: Number(defender) };
};

const readCase = (next: () => bigint, tickSeconds: number) => {
  const id = Number(next());
  const alt = next() === 1n;
  const biome = BIOMES.get(Number(next()));
  if (!biome) throw new Error("Unknown biome in the combat fixture");
  const timestamp = Number(next());
  const currentTick = next();
  const attackerIsStructureGuard = next() === 1n;
  const defenderIsStructureGuard = next() === 1n;
  const ambush = next() === 1n;
  const attacker = readSide(next, currentTick, tickSeconds);
  const attackerStance = readStance(next);
  const defender = readSide(next, currentTick, tickSeconds);
  const defenderStance = readStance(next);
  const expected = {
    attackerLoss: next(),
    defenderLoss: next(),
    attackerStamina: next(),
    defenderStamina: next(),
    attackerShield: next(),
    defenderShield: next(),
    ...readHitCounts(next),
  };
  const context = {
    timestamp,
    attackerBiome: biome,
    defenderBiome: biome,
    attackerIsStructureGuard,
    defenderIsStructureGuard,
    attackerOaths: 0,
    defenderOaths: 0,
    attackerTwin: null,
    attackerStance,
    defenderStance,
    ambush,
  };
  return { id, alt, attacker, defender, context, expected };
};

describe("an exchange resolves as the contract resolves it", () => {
  const { rules, cases } = readFixture();

  it("reproduces all 334 recorded exchanges to the troop and the stamina point", () => {
    expect(cases).toHaveLength(334);
    for (const recorded of cases) {
      const result = resolveExchange(recorded.attacker, recorded.defender, recorded.context, rules);
      if (!result.ok) throw new Error(`Case ${recorded.id} refused: ${result.refusal}`);
      expect({
        id: recorded.id,
        attackerLoss: result.attackerLoss,
        defenderLoss: result.defenderLoss,
        attackerStamina: result.attacker.stamina.amount,
        defenderStamina: result.defender.stamina.amount,
        attackerShield: result.attackerStance.shield,
        defenderShield: result.defenderStance.shield,
        attackerHits: result.attackerStance.hitsInARow,
        defenderHits: result.defenderStance.hitsInARow,
      }).toEqual({ id: recorded.id, ...recorded.expected });
    }
  });

  it("drops damage and defence relics exactly at their end second", () => {
    const recorded = cases.find((candidate) => candidate.expected.defenderLoss < candidate.defender.count)!;
    const { timestamp } = recorded.context;
    const army = (endAt: number, percent: number): ExchangeTroops => ({
      ...recorded.attacker,
      boosts: {
        ...recorded.attacker.boosts,
        incr_damage_dealt_percent_num: percent,
        incr_damage_dealt_end_at: endAt,
      },
    });
    const guard = (endAt: number, percent: number): ExchangeTroops => ({
      ...recorded.defender,
      boosts: {
        ...recorded.defender.boosts,
        decr_damage_gotten_percent_num: percent,
        decr_damage_gotten_end_at: endAt,
      },
    });
    const resolve = (endAt: number, damage: number, defence: number) => {
      const result = resolveExchange(army(endAt, damage), guard(endAt, defence), recorded.context, rules);
      if (!result.ok) throw new Error(result.refusal);
      return result.defenderLoss;
    };
    const plain = resolve(timestamp, 0, 0);
    expect(resolve(timestamp, 5000, 0)).toBe(plain);
    expect(resolve(timestamp, 0, 5000)).toBe(plain);
    expect(resolve(timestamp + 1, 5000, 0)).toBeGreaterThan(plain);
    expect(resolve(timestamp + 1, 0, 5000)).toBeLessThan(plain);
  });

  it("gives the surface and Ethereal twin of each exchange the same result", () => {
    const byInputs = new Map<string, bigint[]>();
    for (const recorded of cases) {
      const key = JSON.stringify([recorded.attacker, recorded.defender, recorded.context], (_k, v) =>
        typeof v === "bigint" ? v.toString() : v,
      );
      byInputs.set(key, [...(byInputs.get(key) ?? []), recorded.expected.defenderLoss]);
    }
    for (const losses of byInputs.values()) expect(new Set(losses).size).toBe(1);
  });

  it("resolves every recorded Frontier fight in one action", () => {
    for (const { attacker, defender, context, expected } of cases) {
      const { attackerLoss, defenderLoss } = expected;
      if (context.ambush) {
        expect(forecastFight(attacker, defender, context, rules)).toMatchObject({
          exchanges: 1,
          attackerLoss: 0n,
          defenderLoss,
          firstExchange: { attackerLoss: 0n, defenderLoss },
          staminaSpent: 0n,
          outcome: defenderLoss === defender.count ? "wins" : "stalls",
        });
        continue;
      }
      expect(forecastFight(attacker, defender, context, rules)).toMatchObject({
        exchanges: 1,
        attackerLoss,
        defenderLoss,
        firstExchange: { attackerLoss, defenderLoss },
        outcome: attackerLoss === attacker.count ? "loses" : "wins",
      });
      expect(attackerLoss === attacker.count || defenderLoss === defender.count).toBe(true);
    }
  });
});

const frontierArmy = (
  base: ExchangeTroops,
  timestamp: number,
  category: ExchangeTroops["category"],
  count: bigint,
): ExchangeTroops => ({
  ...base,
  category,
  tier: "T1",
  count: count * RESOURCE_PRECISION_BIGINT,
  battle_cooldown_end: 0,
  stamina: { amount: 180n, settled_at: timestamp, remainder: 0 },
  boosts: { ...base.boosts, incr_damage_dealt_percent_num: 0, decr_damage_gotten_percent_num: 0 },
});

const losses = (result: ReturnType<typeof resolveExchange>) => {
  if (!result.ok) throw new Error(result.refusal);
  return [result.attackerLoss, result.defenderLoss].map((loss) => Number(loss / RESOURCE_PRECISION_BIGINT));
};

it("forecasts a win without a loss where a first strike under the Oath of Power kills exactly every defender", () => {
  const { rules, cases } = readFixture();
  const recorded = cases[0]!;
  const at = recorded.context.timestamp;
  const context = {
    ...recorded.context,
    attackerIsStructureGuard: false,
    defenderIsStructureGuard: false,
    attackerOaths: 1 << (oathConstants.POWER - 1),
  };
  const knights = frontierArmy(recorded.attacker, at, "Knight", 904n);
  for (const archers of [2_825n, 2_826n]) {
    const army = frontierArmy(recorded.attacker, at, "Archer", archers);
    expect(forecastFight(army, knights, context, rules)).toMatchObject({
      outcome: "wins",
      exchanges: 1,
      attackerLoss: 0n,
      defenderLoss: 904n * RESOURCE_PRECISION_BIGINT,
    });
  }
});

it.each([
  ["Knight", 10000n, "Knight", 10000n, 10000, 10000],
  ["Knight", 25000n, "Knight", 4000n, 2000, 4000],
  ["Knight", 25000n, "Archer", 4000n, 1500, 4000],
  ["Knight", 25000n, "Paladin", 4000n, 1600, 4000],
  ["Archer", 1000n, "Knight", 300n, 0, 300],
  ["Archer", 1000n, "Archer", 300n, 90, 300],
  ["Archer", 1000n, "Knight", 1000n, 554, 1000],
  ["Paladin", 1n, "Paladin", 1n, 1, 1],
] as const)("resolves %s × %s against %s × %s in one attack", (a, x, b, y, taken, dealt) => {
  const { rules, cases } = readFixture();
  const { attacker, context } = cases[0]!;
  const army = (category: ExchangeTroops["category"], count: bigint) =>
    frontierArmy(attacker, context.timestamp, category, count);
  const result = resolveExchange(army(a, x), army(b, y), context, rules);
  expect(losses(result)).toEqual([taken, dealt]);
  expect(result).toMatchObject({ attacker: { stamina: { amount: 130n } } });
});

it("checks cooldown once and charges the discounted cost before Fury", () => {
  const { rules, cases } = readFixture();
  const { attacker, context } = cases[0]!;
  const army = frontierArmy(attacker, context.timestamp, "Knight", 1000n);
  const foe = { ...army, count: RESOURCE_PRECISION_BIGINT };
  const held = (1 << (oathConstants.ANGER - 1)) | (1 << (oathConstants.FURY - 1));
  const fight = { ...context, attackerOaths: held };
  const result = resolveExchange(army, foe, fight, rules);
  expect(result).toMatchObject({ ok: true, attacker: { stamina: { amount: 165n } } });
  expect(resolveExchange({ ...army, battle_cooldown_end: context.timestamp + 1 }, foe, fight, rules)).toEqual({
    ok: false,
    refusal: "cooldown",
  });
});

it("separates a beast from a player guard", () => {
  expect(isCombatGuard(0n)).toBe(false);
  expect(isCombatGuard(1n)).toBe(true);
  expect(() => isCombatGuard(null)).toThrow("Combat guard owner is missing");
});

it("matches all Oath damage vectors on both sides, including bows and stacked slot protection", () => {
  const { rules, cases } = readFixture();
  const base = cases[0]!;
  const fields = readFileSync(
    new URL("../../../../contracts/l3/world-native/tests/fixtures/oath-damage.txt", import.meta.url),
    "utf8",
  )
    .trim()
    .split(/\s+/)
    .map(BigInt);
  expect(fields).toHaveLength(280);
  const oathRules: CombatRules = {
    ...rules,
    stamina: {
      ...rules.stamina,
      damage_stamina_refund: false,
      stamina_attack_req: 10,
      stamina_defense_req: 0,
      stamina_gain_per_tick: 0,
    },
  };
  const simulator = new CombatSimulator(
    {
      ...oathRules.damage,
      tick_interval_seconds: oathRules.tickSeconds,
      stamina_attack_req: oathRules.stamina.stamina_attack_req,
      stamina_defense_req: oathRules.stamina.stamina_defense_req,
    },
    oathRules,
  );
  while (fields.length) {
    const [a, b, ao, bo, ag, bg, beforeA, beforeB, afterA, afterB] = fields.splice(0, 10) as bigint[];
    const army = (category: bigint, count: bigint): ExchangeTroops => ({
      ...base.attacker,
      category: CATEGORIES[Number(category)]!,
      tier: "T1",
      count: count * RESOURCE_PRECISION_BIGINT,
      stamina: { amount: 100n, settled_at: 1, remainder: 0 },
      boosts: { ...base.attacker.boosts, incr_damage_dealt_percent_num: 0, decr_damage_gotten_percent_num: 0 },
    });
    const result = resolveExchange(
      army(a!, beforeA!),
      army(b!, beforeB!),
      {
        timestamp: 1,
        attackerBiome: BiomeType.Underground,
        defenderBiome: BiomeType.Underground,
        attackerIsStructureGuard: ag === 1n,
        defenderIsStructureGuard: bg === 1n,
        attackerOaths: Number(ao),
        defenderOaths: Number(bo),
        attackerTwin: null,
      },
      oathRules,
    );
    expect(result).toMatchObject({
      ok: true,
      attacker: { count: afterA! * RESOURCE_PRECISION_BIGINT, stamina: { amount: 90n } },
      defender: { count: afterB! * RESOURCE_PRECISION_BIGINT, stamina: { amount: 100n } },
    });
    const simulatedArmy = (category: bigint, count: bigint, oaths: bigint) => ({
      troopType: CATEGORIES[Number(category)]! as TroopType,
      tier: TroopTier.T1,
      troopCount: Number(count),
      stamina: 100,
      battle_cooldown_end: 0,
      oaths: Number(oaths),
    });
    expect(
      simulator.simulateBattle(
        1,
        simulatedArmy(a!, beforeA!, ao!),
        simulatedArmy(b!, beforeB!, bo!),
        BiomeType.Underground,
        { attackerIsStructureGuard: ag === 1n, defenderIsStructureGuard: bg === 1n },
      ),
    ).toMatchObject({
      ok: true,
      attackerDamage: Number(beforeB! - afterB!),
      defenderDamage: Number(beforeA! - afterA!),
      attackerStamina: 90,
      defenderStamina: 100,
    });
  }
});

describe("the fight Oaths", () => {
  const { rules, cases } = readFixture();
  const base = cases[0]!;
  const oathRules: CombatRules = {
    ...rules,
    stamina: {
      ...rules.stamina,
      damage_stamina_refund: false,
      stamina_attack_req: 10,
      stamina_defense_req: 0,
      stamina_gain_per_tick: 0,
    },
  };
  const bit = (oath: number) => 1 << (oath - 1);
  const army = (count: bigint, stamina: bigint): ExchangeTroops => ({
    ...base.attacker,
    category: "Knight",
    tier: "T1",
    count: count * RESOURCE_PRECISION_BIGINT,
    stamina: { amount: stamina, settled_at: 1, remainder: 0 },
    boosts: { ...base.attacker.boosts, incr_damage_dealt_percent_num: 0, decr_damage_gotten_percent_num: 0 },
  });
  const context = {
    timestamp: 1,
    attackerBiome: BiomeType.Underground,
    defenderBiome: BiomeType.Underground,
    attackerIsStructureGuard: false,
    defenderIsStructureGuard: false,
    attackerOaths: 0,
    defenderOaths: 0,
    attackerTwin: null,
  };
  const attack = (attackerOaths: number, bar: bigint, defenders: bigint) => {
    const result = resolveExchange(army(1_000n, bar), army(defenders, 100n), { ...context, attackerOaths }, oathRules);
    if (!result.ok) throw new Error(result.refusal);
    return result;
  };

  it("executes only below ten percent, regardless of remaining stamina", () => {
    const attackerOaths = bit(oathConstants.SKILL);
    for (const bar of [10n, 100n]) {
      expect(attack(attackerOaths, bar, 1000n).attacker.count).toBe(187n * RESOURCE_PRECISION_BIGINT);
      for (const [count, lost] of [
        [2727n, 50],
        [2730n, 0],
      ] as const) {
        const archer = { ...army(count, bar), category: "Archer" as const };
        expect(losses(resolveExchange(archer, army(1000n, 100n), { ...context, attackerOaths }, oathRules))).toEqual([
          lost,
          1000,
        ]);
      }
    }
  });

  it("gives back half of an attack's cost with Fury only when the attack beats its target", () => {
    const fury = bit(oathConstants.FURY);
    expect(attack(fury, 100n, 1n).attacker.stamina.amount).toBe(95n);
    expect(attack(0, 100n, 1n).attacker.stamina.amount).toBe(90n);
    expect(attack(fury, 100n, 1_000n).attacker.stamina.amount).toBe(90n);
  });

  it("adds the Twins' share of the companion's own damage as the contract's shared vectors do", () => {
    const fields = readFileSync(
      new URL("../../../../contracts/l3/world-native/tests/fixtures/oath-twins.txt", import.meta.url),
      "utf8",
    )
      .trim()
      .split(/\s+/)
      .map(BigInt);
    expect(fields).toHaveLength(72);
    const side = (category: bigint, count: bigint) => ({
      ...army(count, 100n),
      category: CATEGORIES[Number(category)]!,
    });
    while (fields.length) {
      const [held, a, b, c, beforeA, beforeB, companion, afterA, afterB] = fields.splice(0, 9) as bigint[];
      const result = resolveExchange(
        side(a!, beforeA!),
        side(b!, beforeB!),
        { ...context, attackerOaths: Number(held), attackerTwin: side(c!, companion!) },
        oathRules,
      );
      expect(result).toMatchObject({
        ok: true,
        attacker: { count: afterA! * RESOURCE_PRECISION_BIGINT },
        defender: { count: afterB! * RESOURCE_PRECISION_BIGINT },
      });
    }
  });
});

it("resolves a Blitz exchange by Blitz's own cuts: no bow first, Scouts at 70%, walls stormed by Knights, a tired defender weaker", () => {
  const { rules: frontier, cases } = readFixture();
  const base = cases[0]!;
  const rules: CombatRules = {
    ...frontier,
    family: nativeFamilyConstants.BLITZ,
    damage: { ...frontier.damage, damage_scaling_factor: 36893488147419103232n, damage_biome_bonus_num: 0 },
    stamina: { ...frontier.stamina, stamina_attack_req: 50, stamina_defense_req: 40 },
  };
  const army = (category: ExchangeTroops["category"], stamina = 100n): ExchangeTroops => ({
    ...base.attacker,
    category,
    tier: "T1",
    count: 1000n * RESOURCE_PRECISION_BIGINT,
    stamina: { amount: stamina, settled_at: base.context.timestamp, remainder: 0 },
    boosts: { ...base.attacker.boosts, incr_damage_dealt_percent_num: 0 },
  });
  const losses = (
    attacker: ExchangeTroops,
    defender: ExchangeTroops,
    guards: "attacker" | "defender" | null = null,
  ) => {
    const result = resolveExchange(
      attacker,
      defender,
      {
        ...base.context,
        attackerIsStructureGuard: guards === "attacker",
        defenderIsStructureGuard: guards === "defender",
      },
      rules,
    );
    if (!result.ok) throw new Error(result.refusal);
    expect(result.firstStrike).toBeNull();
    return [result.defenderLoss, result.attackerLoss].map((loss) => Number(loss / RESOURCE_PRECISION_BIGINT));
  };

  for (const category of ["Knight", "Archer"] as const)
    expect(losses(army(category), army("Paladin"))).toEqual([437, 306]);
  expect(losses(army("Paladin"), army("Knight"))).toEqual([306, 437]);
  expect(losses(army("Paladin"), army("Paladin"))).toEqual([306, 306]);
  expect(losses(army("Knight"), army("Paladin"), "defender")).toEqual([503, 306]);
  expect(losses(army("Archer"), army("Knight"), "defender")).toEqual([372, 437]);
  expect(losses(army("Knight"), army("Knight"), "defender")).toEqual([428, 437]);
  expect(losses(army("Knight"), army("Archer"), "attacker")).toEqual([437, 372]);
  expect(losses(army("Knight"), army("Knight", 10n))).toEqual([437, 306]);
});
