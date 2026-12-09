import { NativeTroopType, type NativeRows } from "../../../../contracts/l3/world-native/schema/client.gen";
import { Account, AccountInterface } from "starknet";
import { BuildingType, CapacityConfig, RealmLevels, ResourcesIds, StructureType } from "../constants";

export enum ActorType {
  Explorer = "explorer",
  Structure = "structure",
}

/** Tile occupiers as the contract names them; generated from contracts/l3/world-native/src/taxonomy.cairo. */
export { NativeTileOccupier as TileOccupier } from "../../../../contracts/l3/world-native/schema/client.gen";

/**
 * Interface representing season contract addresses and resources
 * @interface SeasonAddresses
 */
export interface SeasonAddresses {
  /** Address of the season pass contract */
  seasonPass: string;
  /** Address of the realms contract */
  realms: string;
  /** Address of the LORDS token contract */
  lords: string;
  /** Each resource's id and token contract, by the resource's name. */
  resources: Record<string, [resourceId: number, address: string]>;
}

export type ResourceArrivalInfo = {
  structureEntityId: ID;
  resources: Resource[];
  arrivesAt: bigint;
  day: bigint;
  slot: bigint;
};

export type GameplayAccount = Account | AccountInterface;

export type ArmyInfo = {
  entityId: ID;
  troops: Troops;
  stamina: bigint;
  name: string;
  ownerName: string;
  isMine: boolean;
  isMercenary: boolean;
  isHome: boolean;
  position: Position;
  owner: ContractAddress;
  entity_owner_id: ID;
  // without precision and in kg
  totalCapacity: number;
  // without precision and in kg
  weight: number;
  explorer: NativeRows["ExplorerTroops"];
  structure: NativeRows["Structure"] | undefined;
  hasAdjacentStructure: boolean;
};

export type Structure = {
  entityId: ID;
  structure: NativeRows["Structure"];
  isMine: boolean;
  isMercenary: boolean;
  category: StructureType;
  ownerName?: string;
  owner: ContractAddress;
  position: Position;
};

export type Tile = {
  alt: boolean;
  col: number;
  row: number;
  biome: number;
  occupier_id: ID;
  occupier_type: number;
  occupier_is_structure: boolean;
  reward_extracted: boolean;
};

export interface Building {
  name: string;
  category: BuildingType;
  paused: boolean;
  /** The resource the building produces. */
  produced: { resource: ResourcesIds };
  innerCol: number;
  innerRow: number;
}

export type HexPosition = { col: number; row: number };

export type HexEntityInfo = {
  id: ID;
  owner: ContractAddress;
};

export enum TickIds {
  Default,
  Armies,
  Delivery,
}

export enum EntityType {
  DONKEY,
}

/** Derived regeneration intervals and the last boundary this army can live through. */
export type StaminaEffects = {
  readonly until: number;
  readonly windows: readonly { start: number; end: number; rateBps: number }[];
  readonly bonusPerHour?: number;
};

export type Troops = Omit<NativeRows["ExplorerTroops"]["troops"], "stamina"> & {
  readonly stamina: NativeRows["ArmySlot"]["stamina"];
  /** Derived from the slot army's current attributes; never a stored fact. */
  readonly staminaMax?: number;
  readonly staminaEffects?: StaminaEffects;
};
export type TroopTier = Troops["tier"];
/** Every troop tier the game's schema allows: a tier the schema adds fails to compile until it is named here. */
export const TroopTier = { T1: "T1", T2: "T2", T3: "T3" } as const satisfies { [Tier in Troops["tier"]]: Tier };
export type TroopType = Troops["category"];
/** Troop names in the contract's wire order. */
export const TroopType = NativeTroopType;
/** The troop catalog: every type and every tier, read from the two above. A list of troops is built from these. */
export const TROOP_TYPES: readonly TroopType[] = Object.values(TroopType);
export const TROOP_TIERS: readonly TroopTier[] = Object.values(TroopTier);
export type TroopResource =
  | ResourcesIds.Knight
  | ResourcesIds.KnightT2
  | ResourcesIds.KnightT3
  | ResourcesIds.Archer
  | ResourcesIds.ArcherT2
  | ResourcesIds.ArcherT3
  | ResourcesIds.Paladin
  | ResourcesIds.PaladinT2
  | ResourcesIds.PaladinT3;
type TroopKind = { readonly troopType: TroopType; readonly troopTier: TroopTier };
const TROOP_RESOURCES: Readonly<Record<TroopResource, TroopKind>> = {
  [ResourcesIds.Knight]: { troopType: TroopType.Knight, troopTier: TroopTier.T1 },
  [ResourcesIds.KnightT2]: { troopType: TroopType.Knight, troopTier: TroopTier.T2 },
  [ResourcesIds.KnightT3]: { troopType: TroopType.Knight, troopTier: TroopTier.T3 },
  [ResourcesIds.Archer]: { troopType: TroopType.Archer, troopTier: TroopTier.T1 },
  [ResourcesIds.ArcherT2]: { troopType: TroopType.Archer, troopTier: TroopTier.T2 },
  [ResourcesIds.ArcherT3]: { troopType: TroopType.Archer, troopTier: TroopTier.T3 },
  [ResourcesIds.Paladin]: { troopType: TroopType.Paladin, troopTier: TroopTier.T1 },
  [ResourcesIds.PaladinT2]: { troopType: TroopType.Paladin, troopTier: TroopTier.T2 },
  [ResourcesIds.PaladinT3]: { troopType: TroopType.Paladin, troopTier: TroopTier.T3 },
};
export const troopOfResource = (resourceId: number): TroopKind | null =>
  (TROOP_RESOURCES as Partial<Record<number, TroopKind>>)[resourceId] ?? null;
export const getTroopResourceId = (troopType: TroopType, troopTier: TroopTier): ResourcesIds => {
  const found = Object.entries(TROOP_RESOURCES).find(
    ([, troop]) => troop.troopType === troopType && troop.troopTier === troopTier,
  );
  if (!found) throw new Error(`No resource holds ${troopType} ${troopTier}`);
  return Number(found[0]) as ResourcesIds;
};
/** A troop category's wire index, as generated from the native ABI. */
export const troopTypeIndex = (category: TroopType): number => {
  const index = TROOP_TYPES.indexOf(category);
  if (index < 0) throw new Error(`Unknown troop category ${category}`);
  return index;
};

/** A tier's place in the catalog, 0 for T1: the one way to turn a tier into a number. An unknown tier is loud. */
export const troopTierIndex = (tier: TroopTier): number => {
  const index = TROOP_TIERS.indexOf(tier);
  if (index < 0) throw new Error(`Unknown troop tier ${tier}`);
  return index;
};

/// RESOURCES
export interface Resources {
  value: number;
  colour: string;
  id: number;
  description: string;
  ticker: string;
  rarity?: string;
}

export interface Resource {
  resourceId: ResourcesIds;
  amount: number;
}

/// TRAVEL

/// REALMS

export interface Position {
  alt: boolean;
  x: number;
  y: number;
}

export type AspectId = 1 | 2 | 3 | 4;

export interface IOrder {
  aspect: AspectId | null;
  orderId: number;
  orderName: string;
  fullOrderName: string;
  color: string;
}

export type ID = number;
export type ContractAddress = bigint;

export function ID(id: number | string): ID {
  return Number(id);
}

/**
 * An entity id as one 32-bit word to hash: its home namespace (the high half) mixed into its serial (the low half).
 * Bitwise operators and Math.imul keep only a number's low 32 bits, so an id hashed directly loses its home, and every
 * home's Nth army hashes alike. `seed` gives each use its own word for one id.
 */
export function foldEntityId(entityId: ID, seed = 0): number {
  return ((entityId % 2 ** 32) ^ seed ^ Math.imul(Math.floor(entityId / 2 ** 32), 0x9e3779b1)) >>> 0;
}

export function ContractAddress(address: string | bigint): ContractAddress {
  return BigInt(address);
}

export interface ResourceCost {
  resource: ResourcesIds;
  amount: number;
}

export interface ResourceMinMax {
  resource: ResourcesIds;
  min_amount: number;
  max_amount: number;
}
export interface HyperstructureResourceCostMinMax {
  resource_type: ResourcesIds;
  resource_completion_points: number;
  min_amount: number;
  max_amount: number;
}

export interface ResourceInputs {
  [key: number]: ResourceCost[];
}

export interface ResourceOutputs {
  [key: number]: number;
}

export interface Config {
  presetId: number;
  spireTravelEssenceCost: number;
  village: {
    village_pass_nft_address: string;
    village_mint_initial_recipient: string;
  };
  resources: {
    resourcePrecision: number;
    productionByComplexRecipe: ResourceInputs;
    productionByComplexRecipeOutputs: ResourceOutputs;
    productionBySimpleRecipe: ResourceInputs;
    productionBySimpleRecipeOutputs: ResourceOutputs;

    resourceWeightsGrams: { [key in ResourcesIds]: number };
    resourceRarity: { [key in ResourcesIds]?: number };
  };
  trade: {
    maxCount: number;
  };
  banks: {
    name: string;
    lordsCost: number;
    lpFeesNumerator: number;
    lpFeesDenominator: number; // %
    ownerFeesNumerator: number;
    ownerFeesDenominator: number; // %
    maxNumBanks: number;
    ammStartingLiquidity: { [key in ResourcesIds]?: number };
    lordsLiquidityPerResource: number;
  };
  populationCapacity: {
    basePopulation: number;
  };
  exploration: {
    shardsMinesFailProbability: number;
    shardsMinesWinProbability: number;
    campFindProbability: number;
    campFindFailProbability: number;
    hyperstructureWinProbAtCenter: number;
    hyperstructureFailProbAtCenter: number;
    hyperstructureFailProbIncreasePerHexDistance: number;
    hyperstructureFailProbIncreasePerHyperstructureFound: number;
    shardsMineInitialWheatBalance: number;
    shardsMineInitialFishBalance: number;
    relicDiscoveryIntervalSeconds: number;
    relicHexDistanceFromCenter: number;
  };
  tick: {
    defaultTickIntervalInSeconds: number;
    armiesTickIntervalInSeconds: number; // 1 hour
    deliveryTickIntervalInSeconds: number;
  };
  carryCapacityGram: Record<CapacityConfig, bigint | number | string>;
  speed: {
    donkey_for_resources: number;
    donkey_for_troops: number;
  };
  battle: {
    regularImmunityTicks: number;
    villageImmunityTicks: number;
    delaySeconds: number;
    villageRaidImmunityTicks: number;
    cooldownSeconds: number;
  };
  troop: {
    damage: {
      t1DamageValue: bigint;
      t2DamageMultiplier: bigint;
      t3DamageMultiplier: bigint;
      damageRaidPercentNum: number;
      damageBiomeBonusNum: number;
      damageScalingFactor: bigint;
    };
    stamina: {
      staminaGainPerTick: number;
      staminaInitial: number;
      staminaBonusValue: number;
      staminaKnightMax: number;
      staminaPaladinMax: number;
      staminaArcherMax: number;
      staminaAttackReq: number;
      staminaDefenseReq: number;
      staminaExploreWheatCost: number;
      staminaExploreFishCost: number;
      staminaExploreStaminaCost: number;
      staminaTravelWheatCost: number;
      staminaTravelFishCost: number;
      staminaTravelStaminaCost: number;
      damageStaminaRefund: boolean;
      captureStaminaRefund: number;
    };
    limit: {
      guardResurrectionDelay: number;
      settlementArmies: number;
      cityArmies: number;
      kingdomArmies: number;
      empireArmies: number;
      settlementGuardSlots: number;
      cityGuardSlots: number;
      kingdomGuardSlots: number;
      empireGuardSlots: number;
      startingGuard: number;
      campArmies: number;

      /** Inclusive discovery guard bounds, in whole troops. */
      lightGuardLowerBound: number;
      lightGuardUpperBound: number;
      heavyGuardLowerBound: number;
      heavyGuardUpperBound: number;
      settlementDeploymentCap: number;
      cityDeploymentCap: number;
      kingdomDeploymentCap: number;
      empireDeploymentCap: number;
      t1TierStrength: number;
      t2TierStrength: number;
      t3TierStrength: number;
      t1TierModifier: number;
      t2TierModifier: number;
      t3TierModifier: number;
    };
  };
  settlement: {
    center: number;
    base_distance: number;
    layers_skipped: number;
    layer_max: number;
    layer_capacity_increment: number;
    layer_capacity_bps: number;
    spires_layer_distance: number;
    spires_max_count: number;
    spires_settled_count: number;
    single_realm_mode: boolean;
  };
  biomeClimate: {
    elevationScaleBps: number;
    moistureScaleBps: number;
    elevationBiasBps: number;
    moistureBiasBps: number;
    elevationSeed: number;
    moistureSeed: number;
  };
  season: {
    // we expect one or the other. The
    // startSettlingAt takes precedence
    startSettlingAfterSeconds: number;
    startSettlingAt: number;
    durationSeconds: number;

    // we expect one or the other. The
    // startMainAt takes precedence
    startMainAfterSeconds: number;
    startMainAt: number;
  };
  bridge: {
    velords_fee_on_dpt_percent: number;
    velords_fee_on_wtdr_percent: number;
    season_pool_fee_on_dpt_percent: number;
    season_pool_fee_on_wtdr_percent: number;
    client_fee_on_dpt_percent: number;
    client_fee_on_wtdr_percent: number;
    velords_fee_recipient: string;
    season_pool_fee_recipient: string;
    realm_fee_dpt_percent: number;
    realm_fee_wtdr_percent: number;
  };
  buildings: {
    buildingCapacity: Partial<{ [key in BuildingType]: number }>;
    buildingPopulation: Partial<{ [key in BuildingType]: number }>;
    buildingResourceProduced: Partial<{ [key in BuildingType]: number }>;
    complexBuildingCosts: ResourceInputs;
    simpleBuildingCost: ResourceInputs;
    buildingFixedCostScalePercent: number;
  };

  hyperstructures: {
    hyperstructureInitializationShardsCost: ResourceCost;
    hyperstructureConstructionCost: HyperstructureResourceCostMinMax[];
  };
  victoryPoints: {
    pointsForWin: bigint;
    hyperstructurePointsPerCycle: bigint;
    pointsForHyperstructureClaimAgainstBandits: bigint;
    pointsForNonHyperstructureClaimAgainstBandits: bigint;
    pointsForTileExploration: bigint;
    pointsForRelicDiscovery: bigint;
  };
  wonderProductionBonus: {
    within_tile_distance: number;
    bonus_percent_num: number;
  };
  startingResources: ResourceCost[];
  villageStartingResources: ResourceCost[];
  campStartingResources: ResourceMinMax[];
  campLaborPerSecond: number;
  realmUpgradeCosts: { [key in RealmLevels]: ResourceCost[] };
  realmMaxLevel: number;
  villageMaxLevel: number;

  dev: {
    mode: {
      on: boolean;
    };
  };
  blitz: {
    registration: {
      registration_count_max: number;
      registration_delay_seconds: number;
      collectible_timelock_address: string;
      collectibles_lootchest_address: string;
      collectibles_elitenft_address: string;
    };
  };
  factory: {
    address: string;
  };
  mines?: {
    kinds: Record<
      number,
      {
        resourceType: number;
        buildingCategory: number;
        productionRate: number;
        capMinimum: number;
        capSteps: number;
      }
    >;
    surfacePool: Array<{ kind: number; weight: number }>;
  };
  faith?: {
    enabled: boolean;
    wonder_base_fp_per_sec: number;
    realm_fp_per_sec: number;
    village_fp_per_sec: number;
    owner_share_percent: number;
  };
  artificer?: {
    research_cost_for_relic: number;
  };

  // Config for calling the setup function
  setup?: {
    addresses: SeasonAddresses;
  };
}

export type FactoryMapConfigOverrides = Partial<
  Pick<
    Config["exploration"],
    | "shardsMinesWinProbability"
    | "shardsMinesFailProbability"
    | "campFindProbability"
    | "campFindFailProbability"
    | "hyperstructureWinProbAtCenter"
    | "hyperstructureFailProbAtCenter"
    | "hyperstructureFailProbIncreasePerHexDistance"
    | "hyperstructureFailProbIncreasePerHyperstructureFound"
    | "relicDiscoveryIntervalSeconds"
    | "relicHexDistanceFromCenter"
  >
>;

export type FactoryBiomeClimateOverrides = Partial<Config["biomeClimate"]>;

export interface FactoryBlitzRegistrationOverrides {
  registration_count_max?: number;
}

export interface RealmInfo {
  realmId: ID;
  entityId: ID;
  category: StructureType;
  resources: ResourcesIds[];
  order: number;
  position: Position;
  /** Undefined when this client holds no resource owner for the structure: unknown, never zero. */
  storehouses:
    | {
        capacityKg: number;
        capacityUsedKg: number;
        quantity: number;
      }
    | undefined;
  population?: number | undefined;
  capacity?: number;
  hasCapacity: boolean;
  owner: ContractAddress;
  ownerName: string;
  hasWonder: boolean;
  level: number;
  structure: NativeRows["Structure"];
}

export interface PlayerInfo {
  entity: string;
  address: bigint;
  name: string;
  realms: number;
  mines: number;
  hyperstructures: number;
  villages: number;
  banks: number;
  isAlive: boolean;
  guildName: string;
}

/** A registered player: the identity username (else the chosen chain name), or null when neither was chosen. */
export interface Player {
  entity: string;
  address: ContractAddress;
  name: string | null;
  /** The identity portrait id ("01".."12") when the player picked one. */
  portrait: string | null;
}

export type GuildInfo = {
  entityId: ContractAddress;
  name: string;
  isOwner: boolean;
  memberCount: number;
  isPublic?: boolean;
  isMember?: boolean;
};

export enum ResourceMiningTypes {
  Forge = "forge",
  Mine = "mine",
  LumberMill = "lumber_mill",
  Dragonhide = "dragonhide",
}
