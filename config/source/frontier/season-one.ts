import { orders, ResourcesIds } from "../../../packages/types/src/constants";
import { nativeResearchConstants as research } from "../../../contracts/l3/world-native/schema/balance.gen";
import type { NativePreset } from "../common/native-preset";
import { FRONTIER_S1_PRESET_ID } from "../common/native-preset-modes";
import { frontierPreset } from "./native";
import { seasonOneDesign } from "./season-one-design";

const layerRuinOdds = [
  { common: 6000, uncommon: 3000, rare: 1000, epic: 0, legendary: 0 },
  { common: 0, uncommon: 6000, rare: 3000, epic: 1000, legendary: 0 },
  { common: 0, uncommon: 0, rare: 6000, epic: 3000, legendary: 1000 },
];

const orderAspects: NativePreset["orderAspects"] = orders
  .filter(({ aspect }) => aspect !== null)
  .map(({ aspect }) => aspect!);

export const frontierSeasonOnePreset = {
  ...frontierPreset,
  id: FRONTIER_S1_PRESET_ID,
  balance: {
    troop: {
      stamina: {
        damageStaminaRefund: false,
        captureStaminaRefund: 0,
        staminaGainPerTick: 1,
        staminaInitial: 240,
        staminaBonusValue: 0,
        staminaKnightMax: 240,
        staminaPaladinMax: 240,
        staminaArcherMax: 240,
        staminaT2MaxBonus: 0,
        staminaT3MaxBonus: 0,
        staminaAttackReq: 30,
        staminaDefenseReq: 0,
        staminaExploreWheatCost: 0.02,
        staminaExploreFishCost: 0,
        staminaExploreStaminaCost: 20,
        staminaTravelWheatCost: 0.02,
        staminaTravelFishCost: 0,
        staminaTravelStaminaCost: 10,
      },
    },
    resources: {
      productionBySimpleRecipe: { [ResourcesIds.Paladin]: [{ resource: ResourcesIds.Wheat, amount: 2 }] },
      productionBySimpleRecipeOutputs: { [ResourcesIds.Paladin]: 1 },
      productionByComplexRecipeOutputs: {
        [ResourcesIds.Paladin]: 120 / 3600,
        [ResourcesIds.Knight]: 120 / 3600,
        [ResourcesIds.Labor]: 120 / 3600,
        [ResourcesIds.Wheat]: 240 / 3600,
      },
    },
    buildings: {
      simpleBuildingCost: {
        [research.FARM]: [{ resource: ResourcesIds.Labor, amount: 500 }],
        [research.BARRACKS]: [{ resource: ResourcesIds.Labor, amount: 1000 }],
        [research.SCOUTS_LODGE]: [{ resource: ResourcesIds.Labor, amount: 1000 }],
        [research.WORKSHOP]: [{ resource: ResourcesIds.Labor, amount: 1000 }],
        [research.STOREROOM]: [{ resource: ResourcesIds.Labor, amount: 10000 }],
        [research.CONSCRIPTION_CAMP]: [
          { resource: ResourcesIds.Essence, amount: 2500 },
          { resource: ResourcesIds.Labor, amount: 500 },
        ],
        [research.RATIONS_DEPOT]: [
          { resource: ResourcesIds.Essence, amount: 5000 },
          { resource: ResourcesIds.Labor, amount: 1000 },
        ],
        [research.SUPPLY_YARD]: [
          { resource: ResourcesIds.Essence, amount: 5000 },
          { resource: ResourcesIds.Labor, amount: 1000 },
        ],
      },
    },
    startingResources: [
      { resource: ResourcesIds.Knight, amount: 2000 },
      { resource: ResourcesIds.Wheat, amount: 5000 },
      { resource: ResourcesIds.Labor, amount: 3000 },
    ],
    realmUpgradeCosts: {
      1: [{ resource: ResourcesIds.Labor, amount: 4000 }],
      2: [{ resource: ResourcesIds.Labor, amount: 12000 }],
      3: [{ resource: ResourcesIds.Labor, amount: 40000 }],
    },
  },
  orderAspects,
  depths: frontierPreset.depths.slice(0, layerRuinOdds.length).map((depth, index) => ({
    ...depth,
    campLaborBps: seasonOneDesign.exploration.campLaborPercentByLayer[index]! * 100,
    siteGuardLower: 1170 * 2 ** index,
    siteGuardUpper: 1430 * 2 ** index,
    riftGuardLower: 1350 * 2 ** index,
    riftGuardUpper: 1650 * 2 ** index,
    guardStep: 10,
    beastWeakLower: 315 * 2 ** index,
    beastWeakUpper: 385 * 2 ** index,
    beastStrongLower: 405 * 2 ** index,
    beastStrongUpper: 495 * 2 ** index,
    chest: layerRuinOdds[index]!,
  })),
  board: {
    ...frontierPreset.board!,
    workshopRate: 120 / 3600,
    outputStepBps: 5000,
    storageStepBps: 10000,
    laborStoreCaps: [5000, 15000, 50000, 100000],
  },
  labor: null,
  dailyQuest: { baseCounts: [1, 1, 1, 1, 1, 2, 15], labor: 1000, essence: 1000, bonusPercent: 150 },
  banes: {
    quietDays: 3,
    chanceStep: 10,
    quorumPercent: 25,
    beastPercent: 150,
    staminaPercent: 50,
    productionPercent: 50,
    questCounts: [3, 6, 9, 12, 20, 40, 60, 80, 2500, 6000, 10000, 15000],
  },
  deep: {
    ringSpacing: 6,
    growth: [100, 200],
    edgeRings: 1,
    beasts: {
      foundation: { count: 15000, bow: false },
      core: { count: 12000, bow: true },
      mine: { count: 10000, bow: false },
      altar: { count: 15000, bow: true },
    },
    lossPerTick: 200,
    corePerTick: 400,
    minePerTick: 400,
    buildingPay: { center: 2, ring: 1 },
    altarThreshold: 1000,
  },
  pointsToWin: null,
  race: {
    seasonDays: 50,
    stageHeight: 2000,
    clearMistPercent: 200,
    secondWindPercent: 200,
    paleMoonPercent: 50,
    spoilsPercent: 200,
  },
  glory: {
    dailyLine: 1000,
    ruinsADay: 10,
    siteTake: 100,
    siteHeldSeconds: 3600,
    altarFire: 300,
    stage: 1000,
    veilBand: 20,
    hollowBand: 30,
    bandsADay: 5,
    baneDay: 20,
  },
  chests: null,
} satisfies NativePreset;
