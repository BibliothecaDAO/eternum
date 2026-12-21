import {
  BiomeType,
  BLITZ_BUILDING_TYPES,
  BLITZ_MINE_TROOPS,
  type BlitzBuilding,
  BuildingType,
  getBuildingFromResource,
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
const MINE_OUTPUT = 2;

const perSecond = (frontierHourly: number) => frontierHourly / FRONTIER_HOUR_IN_BLITZ_SECONDS;
const labor = (amount: number): ResourceCost[] => [{ resource: ResourcesIds.Labor, amount }];

type BuildingPrice = { wheat: number; wood: number; labor: number };

const price = (wheat: number, wood: number, labor: number): BuildingPrice => ({ wheat, wood, labor });

const MATERIAL_MINE_PRICE = price(150, 100, 150);

const blitzBuildings: Record<BlitzBuilding, { price: BuildingPrice; output: number }> = {
  [BuildingType.ResourceWheat]: {
    price: price(0, 0, FRONTIER_PRICES.farm.labor),
    output: perSecond(FRONTIER_HOURLY.farmWheat),
  },
  [BuildingType.ResourceFish]: {
    price: price(250, 100, FRONTIER_PRICES.farm.labor),
    output: perSecond(FRONTIER_HOURLY.farmWheat),
  },
  [BuildingType.ResourceLabor]: {
    price: price(250, 100, FRONTIER_PRICES.workshop.labor),
    output: perSecond(FRONTIER_HOURLY.workshopLabor),
  },
  [BuildingType.ResourceWood]: { price: price(0, 0, 150), output: MINE_OUTPUT },
  [BuildingType.ResourceColdIron]: { price: MATERIAL_MINE_PRICE, output: MINE_OUTPUT },
  [BuildingType.ResourceIronwood]: { price: MATERIAL_MINE_PRICE, output: MINE_OUTPUT },
  [BuildingType.ResourceGold]: { price: MATERIAL_MINE_PRICE, output: MINE_OUTPUT },
  [BuildingType.ResourceKnightT1]: {
    price: price(500, 200, FRONTIER_PRICES.barracks.labor),
    output: perSecond(FRONTIER_HOURLY.barracksKnights),
  },
  [BuildingType.ResourceArcherT1]: {
    price: price(500, 200, FRONTIER_PRICES.range.labor),
    output: perSecond(FRONTIER_HOURLY.rangeArchers),
  },
  [BuildingType.ResourcePaladinT1]: {
    price: price(500, 200, FRONTIER_PRICES.scoutsLodge.labor),
    output: perSecond(FRONTIER_HOURLY.lodgeScouts),
  },
};

const buildingCost = ({ wheat, wood, labor }: BuildingPrice): ResourceCost[] =>
  [
    { resource: ResourcesIds.Wheat, amount: wheat },
    { resource: ResourcesIds.Wood, amount: wood },
    { resource: ResourcesIds.Labor, amount: labor },
  ].filter(({ amount }) => amount > 0);

type Raise = { from: BuildingType; to: BuildingType; castle: RealmLevels; essence: number };

const SECOND_LEVEL_ESSENCE = 300;
const THIRD_LEVEL_ESSENCE = 600;

const BLITZ_CASTLE_LEVELS = [RealmLevels.Settlement, RealmLevels.City, RealmLevels.Kingdom] as const;
const [, SECOND_LEVEL_CASTLE, THIRD_LEVEL_CASTLE] = BLITZ_CASTLE_LEVELS;

const MATERIAL_MINES = [
  [BuildingType.ResourceColdIron, BuildingType.ResourceAdamantine],
  [BuildingType.ResourceIronwood, BuildingType.ResourceHartwood],
  [BuildingType.ResourceGold, BuildingType.ResourceDragonhide],
] as const;

const ARMY_LINES = [
  [BuildingType.ResourceKnightT1, BuildingType.ResourceKnightT2, BuildingType.ResourceKnightT3],
  [BuildingType.ResourceArcherT1, BuildingType.ResourceArcherT2, BuildingType.ResourceArcherT3],
  [BuildingType.ResourcePaladinT1, BuildingType.ResourcePaladinT2, BuildingType.ResourcePaladinT3],
] as const;

export const blitzRaises: Raise[] = [
  ...MATERIAL_MINES.map(([from, to]) => ({ from, to, castle: THIRD_LEVEL_CASTLE, essence: THIRD_LEVEL_ESSENCE })),
  ...ARMY_LINES.flatMap(([from, middle, last]) => [
    { from, to: middle, castle: SECOND_LEVEL_CASTLE, essence: SECOND_LEVEL_ESSENCE },
    { from: middle, to: last, castle: THIRD_LEVEL_CASTLE, essence: THIRD_LEVEL_ESSENCE },
  ]),
];

export const blitzCastleFor: ReadonlyMap<BuildingType, RealmLevels> = new Map<BuildingType, RealmLevels>([
  ...MATERIAL_MINES.map(([first]) => [first, SECOND_LEVEL_CASTLE] as const),
  ...blitzRaises.map(({ to, castle }) => [to, castle] as const),
]);

const resourceIds = Array.from({ length: 58 }, (_, index) => index + 1);
const nothingPerResource = Object.fromEntries(resourceIds.map((id) => [id, []]));
const nothingPerBuilding = Object.fromEntries(buildingIds.map((id) => [id, []]));
const zeroPerBuilding = Object.fromEntries(buildingIds.map((id) => [id, 0]));

const FISH_PER_TROOP = 0.2;

const blitzTroopRecipes: Record<number, ResourceCost[]> = Object.fromEntries(
  Object.values(BLITZ_MINE_TROOPS).map((troop) => [troop, [{ resource: ResourcesIds.Fish, amount: FISH_PER_TROOP }]]),
);

const ORDERED_TROOPS = 10;

const secondLevelTroops = (under: ResourcesIds, material: ResourcesIds): ResourceCost[] => [
  { resource: under, amount: 20 },
  { resource: material, amount: 1.2 },
];

const thirdLevelTroops = (under: ResourcesIds, material: ResourcesIds): ResourceCost[] => [
  { resource: under, amount: 20 },
  { resource: material, amount: 1.6 },
];

const raisedFrom = (building: BuildingType): BuildingType | undefined =>
  blitzRaises.find(({ from }) => from === building)?.to;

export const blitzLineOf = (first: BuildingType): BuildingType[] => {
  const next = raisedFrom(first);
  return next === undefined ? [first] : [first, ...blitzLineOf(next)];
};

const made = (building: BuildingType): ResourcesIds => getProducedResource(building)!;

const blitzTroopOrders: Record<number, ResourceCost[]> = Object.fromEntries(
  Object.entries(BLITZ_MINE_TROOPS).flatMap(([mine, troop]) => {
    const [secondMine, thirdMine] = blitzLineOf(Number(mine));
    const [first, second, third] = blitzLineOf(getBuildingFromResource(troop));
    return [
      [made(second), secondLevelTroops(made(first), made(secondMine))],
      [made(third), thirdLevelTroops(made(second), made(thirdMine))],
    ];
  }),
);

const raisedOutput = (building: BuildingType): number =>
  getProducedResource(building)! in blitzTroopOrders ? ORDERED_TROOPS : MINE_OUTPUT;

const blitzRealmUpgradeCosts = Object.fromEntries(
  BLITZ_CASTLE_LEVELS.map((level) => [
    level,
    level === RealmLevels.Settlement ? [] : labor(seasonOneDesign.realm.upgradeLabor[level - 1]),
  ]),
);

const blitzStartingResources: ResourceCost[] = [
  { resource: ResourcesIds.Wheat, amount: 1_000 },
  { resource: ResourcesIds.Fish, amount: 1_000 },
  { resource: ResourcesIds.Labor, amount: 1_500 },
  { resource: ResourcesIds.Wood, amount: 360 },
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

export const blitzRating = {
  start: 1_000,
  floor: 100,
  mean: 1_500,
  spread: 450,
  maxChange: 45,
  k: 50,
  regressionBps: 150,
  resetPercent: 50,
} as const;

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
  pointsForNonHyperstructureClaimAgainstBandits: 100n * BigInt(VICTORY_POINTS_MULTIPLIER),
  pointsForHyperstructureClaimAgainstBandits: 300n * BigInt(VICTORY_POINTS_MULTIPLIER),
  pointsForExploredTile: BigInt(VICTORY_POINTS_MULTIPLIER),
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
    productionByComplexRecipe: { ...nothingPerResource, ...blitzTroopOrders },
    productionByComplexRecipeOutputs: {
      ...Object.fromEntries(resourceIds.map((id) => [id, 0])),
      ...Object.fromEntries(
        BLITZ_BUILDING_TYPES.map((building) => [getProducedResource(building), blitzBuildings[building].output]),
      ),
      ...Object.fromEntries(blitzRaises.map(({ to }) => [getProducedResource(to), raisedOutput(to)])),
    },
  },
  troop: {
    stamina: {
      staminaInitial: 30,
      staminaBonusValue: 5,
      staminaTravelStaminaCost: 15,
      staminaKnightMax: 120,
      staminaPaladinMax: 120,
      staminaArcherMax: 120,
      staminaT2MaxBonus: 40,
      staminaT3MaxBonus: 100,
      staminaExploreWheatCost: 0,
      staminaExploreFishCost: arenaStamina.staminaExploreWheatCost,
      staminaTravelWheatCost: 0,
      staminaTravelFishCost: arenaStamina.staminaTravelWheatCost,
    },
    limit: {
      armySlots: { first: 1, most: 5 },
      lightGuardLowerBound: 999,
      lightGuardUpperBound: 1_499,
      heavyGuardLowerBound: 1_499,
      heavyGuardUpperBound: 1_999,
      settlementDeploymentCap: 1_500,
      cityDeploymentCap: 7_500,
      kingdomDeploymentCap: 22_500,
      empireDeploymentCap: 45_000,
      t1TierStrength: 1,
      t2TierStrength: 1,
      t3TierStrength: 1,
      t1TierModifier: 100,
      t2TierModifier: 100,
      t3TierModifier: 100,
    },
  },
  victoryPoints: blitzVictoryPointConfig,
  buildings: {
    buildingFixedCostScalePercent: 1_000,
    buildingPopulation: zeroPerBuilding,
    buildingCapacity: zeroPerBuilding,
    complexBuildingCosts: {
      ...nothingPerBuilding,
      ...Object.fromEntries(
        blitzRaises.map(({ to, essence }) => [to, [{ resource: ResourcesIds.Essence, amount: essence }]]),
      ),
    },
    simpleBuildingCost: {
      ...nothingPerBuilding,
      ...Object.fromEntries(
        BLITZ_BUILDING_TYPES.map((building) => [building, buildingCost(blitzBuildings[building].price)]),
      ),
    },
  },
  populationCapacity: { basePopulation: 0 },
  realmUpgradeCosts: blitzRealmUpgradeCosts,
  realmMaxLevel: BLITZ_CASTLE_LEVELS.length,
  startingResources: blitzStartingResources,
  // Half of Blitz's labor rate, the rate its camps produced at under the village rule.
  campLaborPerSecond: 1,
};
