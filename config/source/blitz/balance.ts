import {
  BiomeType,
  BLITZ_BUILDING_TYPES,
  type BlitzBuilding,
  BuildingType,
  getProducedResource,
  RealmLevels,
  ResourcesIds,
  VICTORY_POINTS_MULTIPLIER,
} from "../../../packages/types/src/constants";
import { type ResourceCost, TroopType } from "../../../packages/types/src/types/common";
import { arenaStamina } from "../common/arena/troop";
import type { ConfigPatch } from "../common/merge-config";
import { buildingIds } from "../frontier/native";
import { seasonOneDesign } from "../frontier/season-one-design";

const BLITZ_DURATION_MINUTES = 60;
const BLITZ_DURATION_SECONDS = BLITZ_DURATION_MINUTES * 60;
const BLITZ_ARMIES_TICK_SECONDS = 1;

const FRONTIER_HOUR_IN_BLITZ_SECONDS = 30;
const FRONTIER_HOURLY = seasonOneDesign.ratesPerHour;
const FRONTIER_PRICES = seasonOneDesign.buildings;
const MINE_LABOR = 150;
const MINE_OUTPUT = 2;

const perSecond = (frontierHourly: number) => frontierHourly / FRONTIER_HOUR_IN_BLITZ_SECONDS;
const labor = (amount: number): ResourceCost[] => [{ resource: ResourcesIds.Labor, amount }];

const blitzBuildings: Record<BlitzBuilding, { labor: number; output: number }> = {
  [BuildingType.ResourceWheat]: {
    labor: FRONTIER_PRICES.farm.labor,
    output: perSecond(FRONTIER_HOURLY.farmWheat),
  },
  [BuildingType.ResourceFish]: {
    labor: FRONTIER_PRICES.farm.labor,
    output: perSecond(FRONTIER_HOURLY.farmWheat),
  },
  [BuildingType.ResourceLabor]: {
    labor: FRONTIER_PRICES.workshop.labor,
    output: perSecond(FRONTIER_HOURLY.workshopLabor),
  },
  [BuildingType.ResourceCopper]: { labor: MINE_LABOR, output: MINE_OUTPUT },
  [BuildingType.ResourceWood]: { labor: MINE_LABOR, output: MINE_OUTPUT },
  [BuildingType.ResourceCoal]: { labor: MINE_LABOR, output: MINE_OUTPUT },
  [BuildingType.ResourceKnightT1]: {
    labor: FRONTIER_PRICES.barracks.labor,
    output: perSecond(FRONTIER_HOURLY.barracksKnights),
  },
  [BuildingType.ResourceArcherT1]: {
    labor: FRONTIER_PRICES.range.labor,
    output: perSecond(FRONTIER_HOURLY.rangeArchers),
  },
  [BuildingType.ResourcePaladinT1]: {
    labor: FRONTIER_PRICES.scoutsLodge.labor,
    output: perSecond(FRONTIER_HOURLY.lodgeScouts),
  },
};

const resourceIds = Array.from({ length: 58 }, (_, index) => index + 1);
const nothingPerResource = Object.fromEntries(resourceIds.map((id) => [id, []]));
const nothingPerBuilding = Object.fromEntries(buildingIds.map((id) => [id, []]));
const zeroPerBuilding = Object.fromEntries(buildingIds.map((id) => [id, 0]));

const troopRecipe = (material: ResourcesIds): ResourceCost[] => [
  { resource: ResourcesIds.Wheat, amount: 0.2 },
  { resource: material, amount: 0.08 },
];

const blitzTroopRecipes: Record<number, ResourceCost[]> = {
  [ResourcesIds.Knight]: troopRecipe(ResourcesIds.Copper),
  [ResourcesIds.Archer]: troopRecipe(ResourcesIds.Wood),
  [ResourcesIds.Paladin]: troopRecipe(ResourcesIds.Coal),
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

const blitzStartingResources: ResourceCost[] = [
  { resource: ResourcesIds.Wheat, amount: 1_000 },
  { resource: ResourcesIds.Fish, amount: 1_000 },
  { resource: ResourcesIds.Labor, amount: 1_500 },
  { resource: ResourcesIds.Wood, amount: 360 },
  { resource: ResourcesIds.Coal, amount: 240 },
  { resource: ResourcesIds.Copper, amount: 120 },
  { resource: ResourcesIds.Paladin, amount: 100 },
];

export const blitzExplorationRewards: { resource_type: number; amount: number; weight: number }[] = [
  { resource_type: ResourcesIds.Essence, amount: 50, weight: 3_500 },
  { resource_type: ResourcesIds.Essence, amount: 100, weight: 2_500 },
  { resource_type: ResourcesIds.Essence, amount: 200, weight: 1_500 },
  { resource_type: ResourcesIds.Labor, amount: 100, weight: 1_500 },
  { resource_type: ResourcesIds.Labor, amount: 200, weight: 500 },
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

const blitzVictoryPointConfig = {
  pointsForNonHyperstructureClaimAgainstBandits: 250n * BigInt(VICTORY_POINTS_MULTIPLIER),
  pointsForHyperstructureClaimAgainstBandits: 1_000n * BigInt(VICTORY_POINTS_MULTIPLIER),
};

export const blitzBalance: ConfigPatch = {
  mines: {
    kinds: { 1: { productionRate: 10 } },
  },
  season: {
    durationSeconds: BLITZ_DURATION_SECONDS,
  },
  tick: { armiesTickIntervalInSeconds: BLITZ_ARMIES_TICK_SECONDS },
  resources: {
    productionBySimpleRecipe: blitzTroopRecipes,
    productionBySimpleRecipeOutputs: Object.fromEntries(Object.keys(blitzTroopRecipes).map((troop) => [troop, 1])),
    productionByComplexRecipe: nothingPerResource,
    productionByComplexRecipeOutputs: {
      ...Object.fromEntries(resourceIds.map((id) => [id, 0])),
      ...Object.fromEntries(
        BLITZ_BUILDING_TYPES.map((building) => [getProducedResource(building), blitzBuildings[building].output]),
      ),
    },
  },
  troop: {
    stamina: {
      staminaInitial: 30,
      staminaExploreWheatCost: 0,
      staminaExploreFishCost: arenaStamina.staminaExploreWheatCost,
      staminaTravelWheatCost: 0,
      staminaTravelFishCost: arenaStamina.staminaTravelWheatCost,
    },
    limit: {
      lightGuardLowerBound: 999,
      lightGuardUpperBound: 1_499,
      heavyGuardLowerBound: 1_499,
      heavyGuardUpperBound: 1_999,
    },
  },
  victoryPoints: blitzVictoryPointConfig,
  buildings: {
    buildingFixedCostScalePercent: 1_000,
    buildingPopulation: zeroPerBuilding,
    buildingCapacity: zeroPerBuilding,
    complexBuildingCosts: nothingPerBuilding,
    simpleBuildingCost: {
      ...nothingPerBuilding,
      ...Object.fromEntries(BLITZ_BUILDING_TYPES.map((building) => [building, labor(blitzBuildings[building].labor)])),
    },
  },
  populationCapacity: { basePopulation: 0 },
  realmUpgradeCosts: blitzRealmUpgradeCosts,
  startingResources: blitzStartingResources,
  campStartingResources: [
    { resource: ResourcesIds.Wheat, min_amount: 500, max_amount: 500 },
    { resource: ResourcesIds.Labor, min_amount: 5_000, max_amount: 5_000 },
  ],
  // Half of Blitz's labor rate, the rate its camps produced at under the village rule.
  campLaborPerSecond: 1,
};
