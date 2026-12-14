import type { ConfigPatch } from "../merge-config";
import { ARENA_STARTING_TROOPS } from "./shared";

const TROOP_DAMAGE_RAID_PERCENT_NUM = 1_000; //10%

const TROOP_BASE_DAMAGE = 1844674407370955161600n; // 100
const TROOP_T2_DAMAGE_MULTIPLIER = 55340232221128654848n; // 3
const TROOP_T3_DAMAGE_MULTIPLIER = 166020696663385964544n; // 9
const TROOP_DAMAGE_BIOME_BONUS_NUM = 3_000; // 3_000/10_000 = 30%
const TROOP_DAMAGE_SCALING_FACTOR = 36893488147419103232n; // 2

// Troop limit config
const TROOP_GUARD_RESURRECTION_DELAY = 60 * 10; // 10 minutes
const TROOP_GUARD_LOWER_BOUND = 800;
const TROOP_GUARD_UPPER_BOUND = 1_599;

// Army Strength: Army_Strength = Troop_Amount * Tier_Strength
// Max_Army_Size = (Deployment_Cap / Tier_Strength) * Tier_Modifier
const TROOP_TIER_STRENGTH = { T1: 1, T2: 3, T3: 9 };
const TROOP_TIER_MODIFIER = { T1: 50, T2: 100, T3: 150 }; // /100 (50 = 0.5, 100 = 1.0, 150 = 1.5)

// Deployment caps per structure level (without precision)
const TROOP_SETTLEMENT_DEPLOYMENT_CAP = 3_000;
const TROOP_CITY_DEPLOYMENT_CAP = 15_000;
const TROOP_KINGDOM_DEPLOYMENT_CAP = 45_000;
const TROOP_EMPIRE_DEPLOYMENT_CAP = 90_000;

export const arenaStamina = {
  damageStaminaRefund: false,
  captureStaminaRefund: 0,
  staminaGainPerTick: 1,
  staminaInitial: 180,
  staminaBonusValue: 0,
  staminaKnightMax: 180,
  staminaPaladinMax: 180,
  staminaArcherMax: 180,
  staminaAttackReq: 30,
  staminaDefenseReq: 0,
  staminaExploreWheatCost: 0.02,
  staminaExploreFishCost: 0,
  staminaExploreStaminaCost: 20,
  staminaTravelWheatCost: 0.02,
  staminaTravelFishCost: 0,
  staminaTravelStaminaCost: 10,
};

export const arenaTroopConfig: ConfigPatch = {
  troop: {
    damage: {
      t1DamageValue: TROOP_BASE_DAMAGE,
      t2DamageMultiplier: TROOP_T2_DAMAGE_MULTIPLIER,
      t3DamageMultiplier: TROOP_T3_DAMAGE_MULTIPLIER,
      damageRaidPercentNum: TROOP_DAMAGE_RAID_PERCENT_NUM,
      damageBiomeBonusNum: TROOP_DAMAGE_BIOME_BONUS_NUM,
      damageScalingFactor: TROOP_DAMAGE_SCALING_FACTOR,
    },
    stamina: arenaStamina,
    limit: {
      guardResurrectionDelay: TROOP_GUARD_RESURRECTION_DELAY,
      settlementArmies: 1,
      cityArmies: 3,
      kingdomArmies: 5,
      empireArmies: 8,
      settlementGuardSlots: 1,
      cityGuardSlots: 2,
      kingdomGuardSlots: 3,
      empireGuardSlots: 4,
      startingGuard: ARENA_STARTING_TROOPS,
      campArmies: 1,

      lightGuardLowerBound: TROOP_GUARD_LOWER_BOUND,
      lightGuardUpperBound: TROOP_GUARD_UPPER_BOUND,
      heavyGuardLowerBound: TROOP_GUARD_LOWER_BOUND,
      heavyGuardUpperBound: TROOP_GUARD_UPPER_BOUND,
      settlementDeploymentCap: TROOP_SETTLEMENT_DEPLOYMENT_CAP,
      cityDeploymentCap: TROOP_CITY_DEPLOYMENT_CAP,
      kingdomDeploymentCap: TROOP_KINGDOM_DEPLOYMENT_CAP,
      empireDeploymentCap: TROOP_EMPIRE_DEPLOYMENT_CAP,
      t1TierStrength: TROOP_TIER_STRENGTH.T1,
      t2TierStrength: TROOP_TIER_STRENGTH.T2,
      t3TierStrength: TROOP_TIER_STRENGTH.T3,
      t1TierModifier: TROOP_TIER_MODIFIER.T1,
      t2TierModifier: TROOP_TIER_MODIFIER.T2,
      t3TierModifier: TROOP_TIER_MODIFIER.T3,
    },
  },
};
