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
  return {
    ...(kind ? { power: { kind, points } } : {}),
    charm: Number(next()),
    shield: next(),
    hitsInARow: Number(next()),
    army: next() === 1n,
  };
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
    attackerCharm: Number(next()),
    defenderCharm: Number(next()),
    attackerHits: Number(next()),
    defenderHits: Number(next()),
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
        attackerCharm: result.attackerStance.charm,
        defenderCharm: result.defenderStance.charm,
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

  it("forecasts a fight as successive exchanges while both sides stand and stamina lasts", () => {
    const recorded = cases.find((candidate) => candidate.expected.defenderLoss < candidate.defender.count)!;
    const forecast = forecastFight(recorded.attacker, recorded.defender, recorded.context, rules);
    if (forecast.outcome === "refused") throw new Error("The first exchange was refused");
    expect(forecast.exchanges).toBeGreaterThan(1);
    // The first exchange is the one attack a player sends: its toll is the recorded exchange's, not the fight's.
    expect(forecast.firstExchange).toEqual({
      attackerLoss: recorded.expected.attackerLoss,
      defenderLoss: recorded.expected.defenderLoss,
    });
    expect(forecast.defenderLoss).toBeGreaterThan(recorded.expected.defenderLoss);
    expect(forecast.staminaSpent).toBe(BigInt(forecast.exchanges * rules.stamina.stamina_attack_req));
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

it("costs each of two equal armies a third, a Knight on guard as much as one in the field", () => {
  const { rules, cases } = readFixture();
  const recorded = cases[0]!;
  const army = frontierArmy(recorded.attacker, recorded.context.timestamp, "Knight", 25_000n);
  const context = { ...recorded.context, attackerIsStructureGuard: false, defenderIsStructureGuard: false };
  for (const attackerIsStructureGuard of [false, true]) {
    for (const defenderIsStructureGuard of [false, true]) {
      expect(
        losses(resolveExchange(army, army, { ...context, attackerIsStructureGuard, defenderIsStructureGuard }, rules)),
      ).toEqual([8_333, 8_333]);
    }
  }
  const exhausted = { ...army, stamina: { ...army.stamina, amount: 0n } };
  expect(losses(resolveExchange(army, exhausted, context, rules))).toEqual([8_333, 8_333]);
});

it("forecasts Knights with Giants beating Archers who strike first in three attacks", () => {
  const { rules, cases } = readFixture();
  const recorded = cases[0]!;
  const at = recorded.context.timestamp;
  const context = {
    ...recorded.context,
    attackerIsStructureGuard: false,
    defenderIsStructureGuard: false,
    attackerOaths: 1 << (oathConstants.GIANTS - 1),
  };
  const knights = frontierArmy(recorded.attacker, at, "Knight", 30_000n);
  const archers = frontierArmy(recorded.attacker, at, "Archer", 20_000n);
  expect(losses(resolveExchange(knights, archers, context, rules))).toEqual([4_800, 8_400]);
  expect(forecastFight(knights, archers, context, rules)).toMatchObject({
    outcome: "wins",
    exchanges: 3,
    attacker: { count: 21_425n * RESOURCE_PRECISION_BIGINT },
  });
});

it("ends a forecast as a stall once two last troops, whose bars never run down, can no longer hurt each other", () => {
  const { rules, cases } = readFixture();
  const recorded = cases[0]!;
  const context = {
    ...recorded.context,
    timestamp: 0,
    attackerIsStructureGuard: false,
    defenderIsStructureGuard: false,
  };
  const army = frontierArmy(recorded.attacker, 0, "Knight", 10_000n);
  expect(forecastFight(army, army, context, rules)).toMatchObject({
    outcome: "stalls",
    exchanges: 22,
    attackerLoss: 9_999n * RESOURCE_PRECISION_BIGINT,
    defenderLoss: 9_999n * RESOURCE_PRECISION_BIGINT,
  });
});

it("costs Knights a third of a guard they kill in one attack, and Archers nothing", () => {
  const { rules, cases } = readFixture();
  const recorded = cases[0]!;
  const at = recorded.context.timestamp;
  const context = { ...recorded.context, attackerIsStructureGuard: false, defenderIsStructureGuard: true };
  const guard = frontierArmy(recorded.attacker, at, "Knight", 4_000n);
  const ranged = frontierArmy(recorded.attacker, at, "Archer", 4_000n);
  expect(losses(resolveExchange(frontierArmy(guard, at, "Knight", 25_000n), guard, context, rules))).toEqual([
    1_333, 4_000,
  ]);
  expect(losses(resolveExchange(frontierArmy(guard, at, "Archer", 25_000n), guard, context, rules))).toEqual([
    0, 4_000,
  ]);
  expect(losses(resolveExchange(frontierArmy(guard, at, "Knight", 25_000n), ranged, context, rules))).toEqual([
    1_067, 4_000,
  ]);
});

it.each([
  ["Archer", 4_000n, "Knight", 4_000, 1_067],
  ["Knight", 8_000n, "Knight", 7_444, 2_667],
  ["Knight", 8_000n, "Archer", 5_956, 2_667],
] as const)("lets an uncovered %s foe of %s strike %s first with an empty bar", (foe, count, army, killed, lost) => {
  const { rules, cases } = readFixture();
  const recorded = cases[0]!;
  const at = recorded.context.timestamp;
  const context = {
    ...recorded.context,
    attackerIsStructureGuard: false,
    defenderIsStructureGuard: false,
    ambush: true,
  };
  const full = frontierArmy(recorded.attacker, at, foe, count);
  const ambusher = { ...full, stamina: { ...full.stamina, amount: 0n } };
  const rested = frontierArmy(recorded.attacker, at, army, 25_000n);
  const defender = { ...rested, stamina: { ...rested.stamina, amount: 100n } };
  const freeDefence = { ...rules, stamina: { ...rules.stamina, stamina_defense_req: 0 } };
  const result = resolveExchange(ambusher, defender, context, freeDefence);
  expect(losses(result)).toEqual([killed, lost]);
  if (!result.ok) throw new Error(result.refusal);
  expect(result.firstStrike).toBe("attacker");
  expect(result.defender.stamina.amount).toBe(100n);
});

it("stops a forecast at the cooldown after this attack", () => {
  const { rules, cases } = readFixture();
  const recorded = cases.find(
    (c) => c.expected.defenderLoss < c.defender.count && c.expected.attackerLoss < c.attacker.count,
  )!;
  const cooled = { ...rules, cooldownSeconds: 60 };
  const result = resolveExchange(recorded.attacker, recorded.defender, recorded.context, cooled);
  expect(result.ok).toBe(true);
  if (!result.ok) return;
  expect(result.attacker.battle_cooldown_end).toBeGreaterThan(recorded.context.timestamp);
  expect(result.defender.battle_cooldown_end).toBeGreaterThan(recorded.context.timestamp);
  expect(forecastFight(recorded.attacker, recorded.defender, recorded.context, cooled)).toMatchObject({
    outcome: "stalls",
    exchanges: 1,
    stoppedBy: "cooldown",
    attackerLoss: result.attackerLoss,
    defenderLoss: result.defenderLoss,
  });
});

it("lets an army without a cooldown strike again in the second its last attack ran, and only a lagging clock refuses", () => {
  const { rules, cases } = readFixture();
  const recorded = cases.find(
    (c) => c.expected.defenderLoss < c.defender.count && c.expected.attackerLoss < c.attacker.count,
  )!;
  const instant = { ...rules, cooldownSeconds: 0 };
  const first = resolveExchange(recorded.attacker, recorded.defender, recorded.context, instant);
  if (!first.ok) throw new Error(first.refusal);
  const rested = { ...first.attacker, stamina: recorded.attacker.stamina };
  const lagging = { ...recorded.context, timestamp: recorded.context.timestamp - 2 };

  expect(first.attacker.battle_cooldown_end).toBe(recorded.context.timestamp);
  expect(resolveExchange(rested, first.defender, recorded.context, instant).ok).toBe(true);
  expect(resolveExchange(rested, first.defender, lagging, instant)).toEqual({ ok: false, refusal: "cooldown" });
});

it("applies the 80% Archer and Scout damage while Knights deal full damage", () => {
  const { rules, cases } = readFixture();
  const base = cases[0]!;
  const troops = (category: ExchangeTroops["category"]) =>
    frontierArmy(base.attacker, base.context.timestamp, category, 1_000n);
  const context = { ...base.context, attackerIsStructureGuard: false, defenderIsStructureGuard: false };
  for (const [attacker, outgoing] of [
    ["Knight", 333],
    ["Paladin", 267],
  ] as const) {
    for (const [defender, incoming] of [
      ["Knight", 333],
      ["Paladin", 267],
    ] as const) {
      expect(losses(resolveExchange(troops(attacker), troops(defender), context, rules))).toEqual([incoming, outgoing]);
    }
  }
  expect(losses(resolveExchange(troops("Archer"), troops("Archer"), context, rules))).toEqual([267, 267]);
});

it("matches native refunds and cooldowns when an attack wipes the defender or neither side deals damage", () => {
  const fixture = readFixture();
  const base = fixture.cases[0]!;
  const rules: CombatRules = {
    ...fixture.rules,
    cooldownSeconds: 100,
    stamina: {
      ...fixture.rules.stamina,
      stamina_gain_per_tick: 0,
      stamina_attack_req: 10,
      stamina_defense_req: 20,
      damage_stamina_refund: true,
    },
  };
  const context = {
    ...base.context,
    attackerBiome: BiomeType.Grassland,
    defenderBiome: BiomeType.Grassland,
    attackerIsStructureGuard: false,
    defenderIsStructureGuard: true,
  };
  for (const shielded of [false, true]) {
    const attacker: ExchangeTroops = {
      ...base.attacker,
      category: "Knight",
      tier: "T1",
      count: 1000_000_000_000n,
      battle_cooldown_end: 0,
      stamina: { amount: 100n, settled_at: context.timestamp, remainder: 0 },
      boosts: {
        ...base.attacker.boosts,
        incr_damage_dealt_percent_num: 0,
        decr_damage_gotten_percent_num: shielded ? 10000 : 0,
        decr_damage_gotten_end_at: 0,
      },
    };
    const defender = { ...attacker, count: 3n * RESOURCE_PRECISION_BIGINT };
    expect(resolveExchange(attacker, defender, context, rules)).toMatchObject({
      ok: true,
      attackerLoss: shielded ? 0n : RESOURCE_PRECISION_BIGINT,
      defenderLoss: shielded ? 0n : 3n * RESOURCE_PRECISION_BIGINT,
      attacker: {
        count: (shielded ? 1000n : 999n) * RESOURCE_PRECISION_BIGINT,
        stamina: { amount: shielded ? 90n : 100n },
        battle_cooldown_end: context.timestamp + (shielded ? 100 : 0),
      },
      defender: {
        count: shielded ? 3n * RESOURCE_PRECISION_BIGINT : 0n,
        stamina: { amount: 80n },
        battle_cooldown_end: context.timestamp + 100,
      },
    });
  }
});

it("resolves bow-first exchanges in both directions, including annihilation and repeated shots", () => {
  const fixture = readFixture();
  const base = fixture.cases[0]!;
  const rules: CombatRules = {
    ...fixture.rules,
    cooldownSeconds: 0,
    stamina: { ...fixture.rules.stamina, stamina_attack_req: 30, damage_stamina_refund: false },
  };
  const army = (category: ExchangeTroops["category"], count = 1000n): ExchangeTroops => ({
    ...base.attacker,
    category,
    tier: "T1",
    count: count * RESOURCE_PRECISION_BIGINT,
    stamina: { amount: 100n, settled_at: base.context.timestamp, remainder: 0 },
    boosts: { ...base.attacker.boosts, incr_damage_dealt_percent_num: 0 },
  });
  const context = { ...base.context, attackerIsStructureGuard: false, defenderIsStructureGuard: false };
  const cases: [ExchangeTroops["category"], ExchangeTroops["category"], bigint, bigint][] = [
    ["Archer", "Knight", 267n, 244n],
    ["Knight", "Archer", 244n, 267n],
    ["Archer", "Paladin", 267n, 196n],
    ["Paladin", "Archer", 196n, 267n],
    ["Archer", "Archer", 267n, 267n],
  ];
  for (const [a, b, dealt, taken] of cases) {
    const result = resolveExchange(army(a), army(b), context, rules);
    expect(result).toMatchObject({
      ok: true,
      attackerLoss: taken * RESOURCE_PRECISION_BIGINT,
      defenderLoss: dealt * RESOURCE_PRECISION_BIGINT,
    });
    if (!result.ok) throw new Error(result.refusal);
    expect(result.attacker.stamina.amount).toBe(70n);
    const next = resolveExchange(result.attacker, result.defender, context, rules);
    expect(next.ok && next.attacker.stamina.amount).toBe(40n);
    expect(next.ok && next.attackerLoss).not.toBe(0n);
    expect(next.ok && next.defenderLoss).not.toBe(0n);
  }
  for (const bowAttacks of [false, true]) {
    const bow = army("Archer");
    const blade = army("Knight", 1n);
    const result = resolveExchange(bowAttacks ? bow : blade, bowAttacks ? blade : bow, context, rules);
    expect(result).toMatchObject({
      ok: true,
      attackerLoss: bowAttacks ? 0n : RESOURCE_PRECISION_BIGINT,
      defenderLoss: bowAttacks ? RESOURCE_PRECISION_BIGINT : 0n,
    });
  }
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

  it("deals Skill's extra damage only on the attack that leaves the bar under its line", () => {
    const skill = bit(oathConstants.SKILL);
    const plain = attack(0, 19n, 1_000n).defenderLoss;
    expect(attack(skill, 20n, 1_000n).defenderLoss).toBe(plain);
    expect(attack(skill, 19n, 1_000n).defenderLoss).toBeGreaterThan(plain);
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
