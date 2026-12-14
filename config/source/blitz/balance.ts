import {
  BiomeType,
  BuildingType,
  RealmLevels,
  ResourcesIds,
  VICTORY_POINTS_MULTIPLIER,
} from "../../../packages/types/src/constants";
import { TroopType } from "../../../packages/types/src/types/common";
import { COMPLEX_BUILDING_COSTS, SIMPLE_BUILDING_COSTS } from "../common/arena/building";
import type { ConfigPatch } from "../common/merge-config";
import {
  buildArenaStartingResources,
  buildComplexBuildingCost,
  buildEliteBuildingCost,
  buildOfficialArenaComplexRecipes,
  buildOfficialArenaResourceOutputs,
} from "../common/arena/shared";

const BLITZ_DURATION_MINUTES = 60;
const BLITZ_DURATION_SECONDS = BLITZ_DURATION_MINUTES * 60;
const BLITZ_ARMIES_TICK_SECONDS = 1;

const blitzComplexBuildingCosts = {
  ...COMPLEX_BUILDING_COSTS,
  [BuildingType.ResourceAdamantine]: [
    { resource: ResourcesIds.Labor, amount: 240 },
    { resource: ResourcesIds.Wood, amount: 180 },
    { resource: ResourcesIds.Copper, amount: 120 },
    { resource: ResourcesIds.Ironwood, amount: 60 },
    { resource: ResourcesIds.Essence, amount: 300 },
  ],
  [BuildingType.ResourceMithral]: [
    { resource: ResourcesIds.Labor, amount: 240 },
    { resource: ResourcesIds.Wood, amount: 180 },
    { resource: ResourcesIds.Copper, amount: 120 },
    { resource: ResourcesIds.ColdIron, amount: 60 },
    { resource: ResourcesIds.Essence, amount: 300 },
  ],
  [BuildingType.ResourceDragonhide]: [
    { resource: ResourcesIds.Labor, amount: 240 },
    { resource: ResourcesIds.Wood, amount: 180 },
    { resource: ResourcesIds.Copper, amount: 120 },
    { resource: ResourcesIds.Gold, amount: 60 },
    { resource: ResourcesIds.Essence, amount: 300 },
  ],
  [BuildingType.ResourceKnightT2]: buildComplexBuildingCost(ResourcesIds.ColdIron, 300),
  [BuildingType.ResourceArcherT2]: buildComplexBuildingCost(ResourcesIds.Ironwood, 300),
  [BuildingType.ResourcePaladinT2]: buildComplexBuildingCost(ResourcesIds.Gold, 300),
  [BuildingType.ResourceKnightT3]: buildEliteBuildingCost(ResourcesIds.ColdIron, ResourcesIds.Mithral, 600),
  [BuildingType.ResourceArcherT3]: buildEliteBuildingCost(ResourcesIds.Ironwood, ResourcesIds.Adamantine, 600),
  [BuildingType.ResourcePaladinT3]: buildEliteBuildingCost(ResourcesIds.Gold, ResourcesIds.Dragonhide, 600),
};

const blitzSimpleBuildingCosts = {
  ...SIMPLE_BUILDING_COSTS,
  [BuildingType.ResourceCoal]: [{ resource: ResourcesIds.Labor, amount: 150 }],
  [BuildingType.ResourceCopper]: [{ resource: ResourcesIds.Labor, amount: 540 }],
  [BuildingType.ResourceIronwood]: [{ resource: ResourcesIds.Labor, amount: 1320 }],
  [BuildingType.ResourceColdIron]: [{ resource: ResourcesIds.Labor, amount: 1320 }],
  [BuildingType.ResourceGold]: [{ resource: ResourcesIds.Labor, amount: 1320 }],
  [BuildingType.ResourceDonkey]: [{ resource: ResourcesIds.Labor, amount: 300 }],
  [BuildingType.WorkersHut]: [{ resource: ResourcesIds.Labor, amount: 100 }],
};

const blitzRealmUpgradeCosts = {
  [RealmLevels.Settlement]: [],
  [RealmLevels.City]: [],
  [RealmLevels.Kingdom]: [
    { resource: ResourcesIds.Labor, amount: 720 },
    { resource: ResourcesIds.Wheat, amount: 2_400 },
    { resource: ResourcesIds.Essence, amount: 600 },
    { resource: ResourcesIds.Wood, amount: 360 },
  ],
  [RealmLevels.Empire]: [
    { resource: ResourcesIds.Labor, amount: 1_440 },
    { resource: ResourcesIds.Wheat, amount: 4_800 },
    { resource: ResourcesIds.Essence, amount: 1_200 },
    { resource: ResourcesIds.Wood, amount: 720 },
    { resource: ResourcesIds.Coal, amount: 360 },
    { resource: ResourcesIds.Copper, amount: 360 },
  ],
};

const blitzStartingResources = buildArenaStartingResources({
  [ResourcesIds.Wheat]: 1_000,
  [ResourcesIds.Labor]: 1_500,
  [ResourcesIds.Wood]: 360,
  [ResourcesIds.Coal]: 240,
  [ResourcesIds.Copper]: 120,
  [ResourcesIds.Donkey]: 500,
});

export const blitzExplorationRewards: { resource_type: number; percent: number; weight: number }[] = [
  { resource_type: ResourcesIds.Essence, percent: 5, weight: 3_500 },
  { resource_type: ResourcesIds.Essence, percent: 10, weight: 2_500 },
  { resource_type: ResourcesIds.Essence, percent: 20, weight: 1_500 },
  { resource_type: ResourcesIds.Labor, percent: 10, weight: 1_500 },
  { resource_type: ResourcesIds.Labor, percent: 20, weight: 500 },
  { resource_type: ResourcesIds.Donkey, percent: 10, weight: 500 },
];

export const blitzLands = {
  forest: { strong: TroopType.Knight, weak: TroopType.Paladin },
  open: { strong: TroopType.Paladin, weak: TroopType.Archer },
  snowAndShore: { strong: TroopType.Archer, weak: TroopType.Knight },
} as const satisfies Record<string, { strong: TroopType; weak: TroopType }>;

export const blitzLandOfBiome: Record<
  Exclude<BiomeType, BiomeType.None | BiomeType.Underground>,
  keyof typeof blitzLands
> = {
  [BiomeType.Taiga]: "forest",
  [BiomeType.TemperateDeciduousForest]: "forest",
  [BiomeType.TemperateRainForest]: "forest",
  [BiomeType.TropicalSeasonalForest]: "forest",
  [BiomeType.TropicalRainForest]: "forest",
  [BiomeType.Grassland]: "open",
  [BiomeType.Shrubland]: "open",
  [BiomeType.Bare]: "open",
  [BiomeType.TemperateDesert]: "open",
  [BiomeType.SubtropicalDesert]: "open",
  [BiomeType.Snow]: "snowAndShore",
  [BiomeType.Tundra]: "snowAndShore",
  [BiomeType.Beach]: "snowAndShore",
  [BiomeType.Ocean]: "snowAndShore",
  [BiomeType.DeepOcean]: "snowAndShore",
  [BiomeType.Scorched]: "snowAndShore",
};

function buildBlitzResourceOutputs() {
  return {
    ...buildOfficialArenaResourceOutputs(2),
    [ResourcesIds.Donkey]: 3,
    [ResourcesIds.Essence]: 20,
  };
}

const blitzVictoryPointConfig = {
  pointsForTileExploration: 5n * BigInt(VICTORY_POINTS_MULTIPLIER),
  pointsForNonHyperstructureClaimAgainstBandits: 250n * BigInt(VICTORY_POINTS_MULTIPLIER),
  pointsForRelicDiscovery: 250n * BigInt(VICTORY_POINTS_MULTIPLIER),
  pointsForHyperstructureClaimAgainstBandits: 1_000n * BigInt(VICTORY_POINTS_MULTIPLIER),
};

export const BLITZ_EXPLORATION_STRENGTH_CAP = 3_000;

export const blitzBalance: ConfigPatch = {
  mines: {
    kinds: { 1: { productionRate: 10 } },
  },
  season: {
    durationSeconds: BLITZ_DURATION_SECONDS,
  },
  tick: { armiesTickIntervalInSeconds: BLITZ_ARMIES_TICK_SECONDS },
  resources: {
    productionByComplexRecipe: buildOfficialArenaComplexRecipes(2),
    productionByComplexRecipeOutputs: buildBlitzResourceOutputs(),
  },
  troop: {
    stamina: { staminaInitial: 30 },
    limit: {
      lightGuardLowerBound: 999,
      lightGuardUpperBound: 1_499,
      heavyGuardLowerBound: 1_499,
      heavyGuardUpperBound: 1_999,
    },
  },
  victoryPoints: blitzVictoryPointConfig,
  buildings: {
    complexBuildingCosts: blitzComplexBuildingCosts,
    simpleBuildingCost: blitzSimpleBuildingCosts,
  },
  realmUpgradeCosts: blitzRealmUpgradeCosts,
  startingResources: blitzStartingResources,
  campStartingResources: [
    { resource: ResourcesIds.Wheat, min_amount: 500, max_amount: 500 },
    { resource: ResourcesIds.Labor, min_amount: 5_000, max_amount: 5_000 },
    { resource: ResourcesIds.Donkey, min_amount: 1_000, max_amount: 1_000 },
  ],
  // Half of Blitz's labor rate, the rate its camps produced at under the village rule.
  campLaborPerSecond: 1,
};
