import {
  holdsOath,
  oathAttackStamina,
  oathDamageMultiplier,
  oathFuryRefund,
  oathSkillMultiplier,
  oathTwinDamage,
} from "./oaths";
import {
  BiomeType,
  CONTRACT,
  RESOURCE_PRECISION_BIGINT,
  type Troops,
  TroopTier,
  TroopType,
} from "@bibliothecadao/types";
import { type NativeRows } from "../../../../contracts/l3/world-native/schema/client.gen";
import {
  nativeOathConstants as oaths,
  nativeFamilyConstants,
  nativeRuleConstants,
} from "../../../../contracts/l3/world-native/schema/balance.gen";
import type { NativeFactStore } from "../client/native-fact-store";
import { readTroopStaminaRules, staminaAt, type TroopStaminaRules } from "../managers/troop-stamina";
import {
  NO_STANCE,
  sameStance,
  ambushDamage,
  gazeBps,
  reflected,
  riptide,
  venomDamage,
  stanceAfter,
  strengthBps,
  takeHit,
  type Stance,
} from "./boss-powers";
import { landEdge } from "./land-edge";
import {
  add,
  ceil,
  div,
  type Fixed,
  fixed,
  gte,
  lte,
  mul,
  ONE,
  pow,
  round,
  sub,
  toWhole,
  unscaled,
  ZERO,
} from "./cubit-fixed";

export type ExchangeTroops = Troops;
export type TroopDamageConfig = NativeRows["SliceRules"]["troop_damage_config"];

interface FamilyCombat {
  outgoingPercent: Readonly<Record<TroopType, number>>;
  knightOnGuardPercent: number;
  guardingKnightPercent: number;
  tiredDefenderPercent: number;
  dividesBySize: boolean;
}

const FULL_PERCENT = 100;

const FAMILY_COMBAT: Readonly<Record<number, FamilyCombat>> = {
  [nativeFamilyConstants.FRONTIER]: {
    outgoingPercent: {
      [TroopType.Knight]: FULL_PERCENT,
      [TroopType.Archer]: nativeRuleConstants.FRONTIER_ARCHER_DAMAGE_PERCENT,
      [TroopType.Paladin]: nativeRuleConstants.FRONTIER_SCOUT_DAMAGE_PERCENT,
    } satisfies Record<TroopType, number>,
    knightOnGuardPercent: FULL_PERCENT,
    guardingKnightPercent: FULL_PERCENT,
    tiredDefenderPercent: FULL_PERCENT,
    dividesBySize: false,
  },
  [nativeFamilyConstants.BLITZ]: {
    outgoingPercent: {
      [TroopType.Knight]: FULL_PERCENT,
      [TroopType.Archer]: FULL_PERCENT,
      [TroopType.Paladin]: nativeRuleConstants.BLITZ_SCOUT_DAMAGE_PERCENT,
    } satisfies Record<TroopType, number>,
    knightOnGuardPercent: CONTRACT.blitzKnightOnGuardPercent,
    guardingKnightPercent: CONTRACT.blitzGuardingKnightPercent,
    tiredDefenderPercent: CONTRACT.blitzTiredDefenderPercent,
    dividesBySize: true,
  },
};

const familyCombat = (family: number): FamilyCombat => {
  const combat = FAMILY_COMBAT[family];
  if (!combat) throw new Error(`No combat rules for game family ${family}`);
  return combat;
};

export interface CombatRules {
  family: number;
  cooldownSeconds: number;
  tickSeconds: number;
  damage: TroopDamageConfig;
  stamina: TroopStaminaRules;
}

export const readCombatRules = (store: Pick<NativeFactStore, "require" | "get">, gameId: number): CombatRules => {
  const rules = store.require("SliceRules", { game_id: gameId });
  return {
    family: store.require("GameRegistry", { game_id: gameId }).family,
    cooldownSeconds: rules.battle_config.cooldown_seconds,
    tickSeconds: Number(rules.tick_config.armies_tick_in_seconds),
    damage: rules.troop_damage_config,
    stamina: readTroopStaminaRules(store, gameId),
  };
};

export const isCombatGuard = (owner: bigint | null): boolean => {
  if (owner === null) throw new Error("Combat guard owner is missing");
  return owner !== 0n;
};

interface ExchangeContext {
  timestamp: number;
  attackerBiome: BiomeType;
  defenderBiome: BiomeType;
  attackerIsStructureGuard: boolean;
  defenderIsStructureGuard: boolean;
  attackerOaths: number;
  defenderOaths: number;
  attackerTwin: ExchangeTroops | null;
  attackerStance?: Stance;
  defenderStance?: Stance;
  ambush?: boolean;
}

export type ExchangeRefusal = "no-troops" | "cooldown" | "insufficient-stamina";

type FirstStrikeSide = "attacker" | null;

export type CombatMark = "blade" | "bow";

export const troopMark = (category: TroopType): CombatMark => (dealsArcherDamage(category) ? "bow" : "blade");

export const dealsArcherDamage = (category: TroopType): boolean => category === TroopType.Archer;

export const dealsScoutDamage = (category: TroopType): boolean => category === TroopType.Paladin;

export const resolveFirstStrike = (attacker: TroopType, defender: TroopType): FirstStrikeSide => {
  const attackerBow = troopMark(attacker) === "bow";
  const defenderBow = troopMark(defender) === "bow";
  if (attackerBow && !defenderBow) return "attacker";

  return null;
};

type ExchangeResult =
  | { ok: false; refusal: ExchangeRefusal }
  | {
      ok: true;
      firstStrike: FirstStrikeSide;
      attackerLoss: bigint;
      defenderLoss: bigint;
      attacker: ExchangeTroops;
      defender: ExchangeTroops;
      attackerStance: Stance;
      defenderStance: Stance;
    };

const BPS_100 = unscaled(10_000);
const EFFECTIVE_BETA = div(unscaled(CONTRACT.combatBetaTenths), unscaled(10));
const REFUND_FLOOR = fixed(46116860184273879040n);
const REFUND_CEILING = fixed(184467440737095516160n);

const percent = (numerator: number): Fixed => div(fixed(BigInt(numerator)), fixed(BigInt(FULL_PERCENT)));
const bps = (numerator: number): Fixed => div(fixed(BigInt(numerator)), fixed(10_000n));

export const resolveExchange = (
  attacker: ExchangeTroops,
  defender: ExchangeTroops,
  context: ExchangeContext,
  rules: CombatRules,
): ExchangeResult => {
  if (attacker.count === 0n || defender.count === 0n) return { ok: false, refusal: "no-troops" };
  const now = context.timestamp;
  const { attackerStance = NO_STANCE, defenderStance = NO_STANCE } = context;
  if (context.ambush && rules.family === nativeFamilyConstants.FRONTIER) {
    const { lost, shield } = takeHit(defender.count, defenderStance.shield, ambushDamage(attacker.count));
    return {
      ok: true,
      firstStrike: "attacker",
      attackerLoss: 0n,
      defenderLoss: lost,
      attacker,
      defender: { ...defender, count: defender.count - lost },
      attackerStance,
      defenderStance: { ...defenderStance, shield },
    };
  }
  const attackerCooldownEnd = Math.max(attacker.battle_cooldown_end, now);
  const defenderCooldownEnd = Math.max(defender.battle_cooldown_end, now);
  if (attackerCooldownEnd > now) return { ok: false, refusal: "cooldown" };

  const attackerBar = staminaAt(attacker, now, rules.stamina, rules.tickSeconds);
  const attackerStamina = attackerBar.amount;
  const defenderBar = staminaAt(defender, now, rules.stamina, rules.tickSeconds);
  const defenderStamina = defenderBar.amount;
  const attackStamina = context.ambush
    ? 0n
    : BigInt(oathAttackStamina(context.attackerOaths, rules.stamina.stamina_attack_req));
  if (attackerStamina < attackStamina) return { ok: false, refusal: "insufficient-stamina" };

  const defenderStaminaRequired = BigInt(rules.stamina.stamina_defense_req);
  let defenderStaminaLoss = defenderStamina < defenderStaminaRequired ? defenderStamina : defenderStaminaRequired;
  let attackerStaminaLoss = attackStamina;

  const frontier = rules.family === nativeFamilyConstants.FRONTIER;
  const damage = frontier
    ? frontierBattle(attacker, defender, context, rules)
    : blitzExchange(attacker, defender, context, rules, {
        defenderCooldownMultiplier: defenderCooldownEnd > now ? percent(85) : ONE,
        defenderStaminaMultiplier:
          defenderStamina < defenderStaminaRequired ? percent(familyCombat(rules.family).tiredDefenderPercent) : ONE,
      });
  if (!frontier && rules.stamina.damage_stamina_refund) {
    attackerStaminaLoss -= staminaRefund(attackerStaminaLoss, damage.attacker, damage.defender);
    defenderStaminaLoss -= staminaRefund(defenderStaminaLoss, damage.defender, damage.attacker);
  }
  const { attackerHit, defenderHit, attackerDamage, defenderDamage } = damage;
  const attackerLoss = attackerHit.lost;
  const defenderLoss = defenderHit.lost;
  if (defenderLoss === defender.count && attackerLoss < attacker.count) {
    const refund = BigInt(oathFuryRefund(context.attackerOaths, Number(attackStamina)));
    attackerStaminaLoss -= refund < attackerStaminaLoss ? refund : attackerStaminaLoss;
  }
  return {
    ok: true,
    firstStrike: damage.firstStrike,
    attackerLoss,
    defenderLoss,
    attacker: afterExchange(
      attacker,
      attackerLoss,
      attackerStamina - attackerStaminaLoss,
      attackerBar,
      attackerCooldownEnd +
        (frontier ? rules.cooldownSeconds : exchangeCooldown(rules.cooldownSeconds, damage.attacker, damage.defender)),
    ),
    defender: afterExchange(
      defender,
      defenderLoss,
      defenderStamina - defenderStaminaLoss,
      defenderBar,
      defenderCooldownEnd +
        (frontier ? rules.cooldownSeconds : exchangeCooldown(rules.cooldownSeconds, damage.defender, damage.attacker)),
    ),
    attackerStance: stanceAfter(attackerStance, {
      shield: attackerHit.shield,
      hit: attackerDamage > 0n,
      foeLives: defenderLoss < defender.count,
    }),
    defenderStance: stanceAfter(defenderStance, {
      shield: defenderHit.shield,
      hit: defenderDamage > 0n,
      foeLives: attackerLoss < attacker.count,
    }),
  };
};

const afterExchange = (
  troops: ExchangeTroops,
  loss: bigint,
  stamina: bigint,
  bar: ReturnType<typeof staminaAt>,
  cooldownEnd: number,
): ExchangeTroops => ({
  ...troops,
  count: troops.count - loss,
  battle_cooldown_end: cooldownEnd,
  stamina: { amount: stamina, settled_at: bar.settled_at, remainder: bar.remainder },
  boosts: { ...troops.boosts, incr_stamina_regen_seconds_left: bar.boostSecondsLeft },
});

const staminaRefund = (loss: bigint, dealt: Fixed, taken: Fixed): bigint =>
  toWhole(ceil(mul(unscaled(loss), refundMultiplier(dealt, taken))));

const exchangeCooldown = (seconds: number, dealt: Fixed, taken: Fixed): number =>
  Number(toWhole(mul(unscaled(seconds), sub(ONE, refundMultiplier(dealt, taken)))));

/** Both sides' damage in fixed point, before rounding, in the contract's order of operations. */
const blitzExchange = (
  attacker: ExchangeTroops,
  defender: ExchangeTroops,
  context: ExchangeContext,
  rules: CombatRules,
  multipliers: {
    defenderCooldownMultiplier: Fixed;
    defenderStaminaMultiplier: Fixed;
  },
) => {
  const family = familyCombat(rules.family);
  const base = fixed(rules.damage.damage_scaling_factor);
  const attackerTroops = unscaled(attacker.count / RESOURCE_PRECISION_BIGINT);
  const defenderTroops = unscaled(defender.count / RESOURCE_PRECISION_BIGINT);
  const attackerTier = tierBonus(attacker.tier, rules.damage);
  const defenderTier = tierBonus(defender.tier, rules.damage);
  const attackerBiome = biomeBonus(attacker.category, context.attackerBiome, rules);
  const defenderBiome = biomeBonus(defender.category, context.defenderBiome, rules);
  const scale = family.dividesBySize ? pow(add(attackerTroops, defenderTroops), EFFECTIVE_BETA) : ONE;

  let defenderDamage = [
    defenderTroops,
    defenderTier,
    defenderBiome,
    multipliers.defenderStaminaMultiplier,
    multipliers.defenderCooldownMultiplier,
  ].reduce(mul, base);
  defenderDamage = div(div(defenderDamage, attackerTier), scale);
  let attackerDamage = [attackerTroops, attackerTier, attackerBiome].reduce(mul, base);
  attackerDamage = div(div(attackerDamage, defenderTier), scale);

  if (attacker.category === TroopType.Knight && !context.attackerIsStructureGuard && context.defenderIsStructureGuard)
    attackerDamage = mul(attackerDamage, percent(family.knightOnGuardPercent));
  if (defender.category === TroopType.Knight && context.defenderIsStructureGuard)
    attackerDamage = mul(attackerDamage, percent(family.guardingKnightPercent));
  if (attacker.category === TroopType.Knight && context.attackerIsStructureGuard)
    defenderDamage = mul(defenderDamage, percent(family.guardingKnightPercent));
  attackerDamage = mul(attackerDamage, percent(family.outgoingPercent[attacker.category]));
  defenderDamage = mul(defenderDamage, percent(family.outgoingPercent[defender.category]));

  const attackerBoosts = activeBoosts(attacker, context.timestamp);
  const defenderBoosts = activeBoosts(defender, context.timestamp);
  attackerDamage = add(attackerDamage, div(mul(attackerDamage, unscaled(attackerBoosts.dealt)), BPS_100));
  defenderDamage = add(defenderDamage, div(mul(defenderDamage, unscaled(defenderBoosts.dealt)), BPS_100));
  defenderDamage = sub(defenderDamage, div(mul(defenderDamage, unscaled(attackerBoosts.gotten)), BPS_100));
  attackerDamage = sub(attackerDamage, div(mul(attackerDamage, unscaled(defenderBoosts.gotten)), BPS_100));

  const outgoing = wholeDamage(attackerDamage);
  const incoming = wholeDamage(defenderDamage);
  return {
    attacker: attackerDamage,
    defender: defenderDamage,
    firstStrike: null,
    attackerDamage: outgoing,
    defenderDamage: incoming,
    attackerHit: takeHit(attacker.count, 0n, incoming),
    defenderHit: takeHit(defender.count, 0n, outgoing),
  };
};

const wholeDamage = (damage: Fixed) => toWhole(round(damage)) * RESOURCE_PRECISION_BIGINT;

function damageRate(
  troops: Troops,
  target: Troops,
  biome: BiomeType,
  rules: CombatRules,
  timestamp: number,
  held: number,
  enemy: number,
  guarding: boolean,
) {
  let rate = div(
    mul(tierBonus(troops.tier, rules.damage), biomeBonus(troops.category, biome, rules)),
    tierBonus(target.tier, rules.damage),
  );
  rate = add(rate, div(mul(rate, unscaled(activeBoosts(troops, timestamp).dealt)), BPS_100));
  rate = sub(rate, div(mul(rate, unscaled(activeBoosts(target, timestamp).gotten)), BPS_100));
  return [oathDamageMultiplier(held, enemy, guarding), oathSkillMultiplier(held)].reduce(mul, rate);
}

const hit = (count: bigint, rate: Fixed) => wholeDamage(mul(unscaled(count / RESOURCE_PRECISION_BIGINT), rate));

function frontierBattle(attacker: Troops, defender: Troops, context: ExchangeContext, rules: CombatRules) {
  const { attackerStance: a = NO_STANCE, defenderStance: b = NO_STANCE, attackerTwin: twin } = context;
  const attack = damageRate(
    attacker,
    defender,
    context.attackerBiome,
    rules,
    context.timestamp,
    context.attackerOaths,
    context.defenderOaths,
    context.defenderIsStructureGuard,
  );
  const defend = damageRate(
    defender,
    attacker,
    context.defenderBiome,
    rules,
    context.timestamp,
    context.defenderOaths,
    context.attackerOaths,
    context.attackerIsStructureGuard,
  );
  const base = fixed(rules.damage.damage_scaling_factor);
  const melee = (rate: Fixed, category: TroopType) =>
    mul(mul(rate, base), percent(familyCombat(rules.family).outgoingPercent[category]));
  const empowered = (rate: Fixed, stance: Stance, hits: number) => mul(rate, bps(strengthBps(stance, hits)));
  let outgoing = twin?.category === attacker.category ? oathTwinDamage(context.attackerOaths, twin.count) : 0n;
  let incoming = 0n;
  if (attacker.category === TroopType.Archer) {
    const volley = percent(nativeRuleConstants.FRONTIER_VOLLEY_PERCENT);
    outgoing += hit(attacker.count, mul(empowered(attack, a, 0), volley));
    if (defender.category === TroopType.Archer) incoming = hit(defender.count, mul(empowered(defend, b, 0), volley));
  }
  outgoing += riptide(attacker.count, a);
  incoming += riptide(defender.count, b);
  const venomA = venomDamage(attacker.count, a);
  const venomB = venomDamage(defender.count, b);
  const openingA = Number(outgoing > 0n),
    openingB = Number(incoming > 0n);
  let left = attacker.count,
    right = defender.count,
    shieldA = a.shield,
    shieldB = b.shield;
  let attackerDamage = 0n,
    defenderDamage = 0n;
  const execute = holdsOath(context.attackerOaths, oaths.SKILL);
  for (let round = 0; round <= 64; round++) {
    if (round) {
      const meleeA = melee(empowered(attack, a, round - 1 + openingA), attacker.category);
      const meleeB = melee(empowered(defend, b, round - 1 + openingB), defender.category);
      const rateA = round === 1 ? mul(meleeA, bps(10_000 + gazeBps(a))) : meleeA;
      const rateB = round === 1 ? mul(meleeB, bps(10_000 + gazeBps(b))) : meleeB;
      outgoing = (hit(left, rateA) || RESOURCE_PRECISION_BIGINT) + venomA;
      incoming = (hit(right, rateB) || RESOURCE_PRECISION_BIGINT) + venomB;
      if (round === 1) {
        const turnedA = reflected(incoming, a);
        const turnedB = reflected(outgoing, b);
        outgoing += turnedA - turnedB;
        incoming += turnedB - turnedA;
      }
    }
    attackerDamage += outgoing;
    defenderDamage += incoming;
    const lossA = takeHit(left, shieldA, incoming);
    const lossB = takeHit(right, shieldB, outgoing);
    shieldA = lossA.shield;
    shieldB = lossB.shield;
    left -= lossA.lost;
    right -= lossB.lost;
    if (execute && right * 100n < defender.count * BigInt(oaths.SKILL_EXECUTION_PERCENT)) right = 0n;
    if (!left || !right) break;
  }
  return {
    attacker: attack,
    defender: defend,
    firstStrike: resolveFirstStrike(attacker.category, defender.category),
    attackerDamage,
    defenderDamage,
    attackerHit: { lost: attacker.count - left, shield: shieldA },
    defenderHit: { lost: defender.count - right, shield: shieldB },
  };
}

const tierBonus = (tier: TroopTier, damage: TroopDamageConfig): Fixed => {
  const t1 = fixed(damage.t1_damage_value);
  if (tier === TroopTier.T1) return t1;
  return mul(t1, fixed(tier === TroopTier.T2 ? damage.t2_damage_multiplier : damage.t3_damage_multiplier));
};

const biomeBonus = (category: TroopType, biome: BiomeType, rules: CombatRules): Fixed => {
  const edge = landEdge(category, biome, rules.family);
  if (edge === null) return unscaled(1);
  const share = unscaled(rules.damage.damage_biome_bonus_num);
  return div(edge === "strong" ? add(BPS_100, share) : sub(BPS_100, share), BPS_100);
};

const boostEnded = (endAt: number, timestamp: number): boolean => endAt !== 0 && timestamp >= endAt;

const activeBoosts = (troops: ExchangeTroops, timestamp: number) => ({
  dealt: boostEnded(troops.boosts.incr_damage_dealt_end_at, timestamp)
    ? 0
    : troops.boosts.incr_damage_dealt_percent_num,
  gotten: boostEnded(troops.boosts.decr_damage_gotten_end_at, timestamp)
    ? 0
    : troops.boosts.decr_damage_gotten_percent_num,
});

const refundMultiplier = (dealt: Fixed, taken: Fixed): Fixed => {
  if (dealt.mag === 0n) return ZERO;
  if (taken.mag === 0n) return ONE;
  if (gte(dealt, mul(taken, REFUND_CEILING))) return ONE;
  const ratio = div(dealt, taken);
  if (lte(ratio, REFUND_FLOOR)) return ZERO;
  return div(sub(ratio, REFUND_FLOOR), sub(REFUND_CEILING, REFUND_FLOOR));
};

const exchangeChangesNothing = (
  before: Extract<ExchangeResult, { ok: true }>,
  after: Extract<ExchangeResult, { ok: true }>,
): boolean =>
  sameStance(before.attackerStance, after.attackerStance) &&
  sameStance(before.defenderStance, after.defenderStance) &&
  (["attacker", "defender"] as const).every(
    (side) => after[side].count === before[side].count && after[side].stamina.amount === before[side].stamina.amount,
  );

export type FightForecast =
  | { outcome: "refused"; refusal: ExchangeRefusal }
  | {
      outcome: "wins" | "loses" | "stalls";
      exchanges: number;
      stoppedBy?: ExchangeRefusal;
      /** What the first exchange alone costs each side: the one attack a player sends, as its result reads. */
      firstExchange: { attackerLoss: bigint; defenderLoss: bigint };
      /** What the whole fight costs each side, over every exchange. */
      attackerLoss: bigint;
      defenderLoss: bigint;
      staminaSpent: bigint;
      attacker: ExchangeTroops;
      defender: ExchangeTroops;
      attackerStance: Stance;
    };

/**
 * Attack after attack at the same moment until one side has no troops or the attacker lacks the stamina for another
 * exchange: how many exchanges a fight takes and what it costs, as the contract would resolve each one.
 */
export const forecastFight = (
  attacker: ExchangeTroops,
  defender: ExchangeTroops,
  context: ExchangeContext,
  rules: CombatRules,
): FightForecast => {
  const first = resolveExchange(attacker, defender, context, rules);
  if (!first.ok) return { outcome: "refused", refusal: first.refusal };
  const startingStamina = staminaAt(attacker, context.timestamp, rules.stamina, rules.tickSeconds).amount;
  let state = first;
  let exchanges = 1;
  let stoppedBy: ExchangeRefusal | undefined;
  let attackerLoss = first.attackerLoss;
  let defenderLoss = first.defenderLoss;
  while (rules.family === nativeFamilyConstants.BLITZ && state.attacker.count > 0n && state.defender.count > 0n) {
    const { attackerStance, defenderStance } = state;
    const next = resolveExchange(state.attacker, state.defender, { ...context, attackerStance, defenderStance }, rules);
    if (!next.ok) {
      stoppedBy = next.refusal;
      break;
    }
    if (exchangeChangesNothing(state, next)) break;
    state = next;
    exchanges += 1;
    attackerLoss += next.attackerLoss;
    defenderLoss += next.defenderLoss;
  }
  const outcome = state.attacker.count === 0n ? "loses" : state.defender.count === 0n ? "wins" : "stalls";
  return {
    outcome,
    exchanges,
    stoppedBy,
    firstExchange: { attackerLoss: first.attackerLoss, defenderLoss: first.defenderLoss },
    attackerLoss,
    defenderLoss,
    staminaSpent: startingStamina - state.attacker.stamina.amount,
    attacker: state.attacker,
    defender: state.defender,
    attackerStance: state.attackerStance,
  };
};
