import { orders, ResourcesIds } from "../../../packages/types/src/constants";
import type { NativePreset } from "../common/native-preset";
import { FRONTIER_S1_PRESET_ID } from "../common/native-preset-modes";
import { frontierPreset } from "./native";
import { seasonOneDesign } from "./season-one-design";

const layerRuinOdds = [
  { common: 6000, uncommon: 3000, rare: 1000, epic: 0, legendary: 0 },
  { common: 0, uncommon: 6000, rare: 3000, epic: 1000, legendary: 0 },
  { common: 0, uncommon: 0, rare: 6000, epic: 3000, legendary: 1000 },
];

function firstCopyCosts() {
  const { opensAt, firstLaborByCastle } = seasonOneDesign.buildings;
  return Object.fromEntries(
    Object.entries(opensAt).map(([category, castle]) => [
      category,
      castle === null ? [] : [{ resource: ResourcesIds.Labor, amount: firstLaborByCastle[castle]! }],
    ]),
  );
}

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
    buildings: { simpleBuildingCost: firstCopyCosts() },
    startingResources: [
      { resource: ResourcesIds.Knight, amount: 2000 },
      { resource: ResourcesIds.Wheat, amount: 5000 },
      { resource: ResourcesIds.Labor, amount: 3000 },
    ],
    realmUpgradeCosts: Object.fromEntries(
      seasonOneDesign.realm.upgradeLabor.map((amount, index) => [
        index + 1,
        [{ resource: ResourcesIds.Labor, amount }],
      ]),
    ),
  },
  orderAspects,
  depths: frontierPreset.depths.slice(0, layerRuinOdds.length).map((depth, index) => ({
    ...depth,
    campLaborBps: seasonOneDesign.exploration.campLaborPercentByLayer[index]! * 100,
    chest: layerRuinOdds[index]!,
  })),
  board: {
    ...frontierPreset.board!,
    workshopRate: 120 / 3600,
    outputStepBps: seasonOneDesign.ratesPerHour.researchStepPercent * 100,
    rationStep: seasonOneDesign.ratesPerHour.rationStepWheat,
    storageStepBps: seasonOneDesign.realm.storeBuildingPercent * 100,
    resourceStoreCaps: seasonOneDesign.realm.baseStore,
    opensAt: seasonOneDesign.buildings.opensAt,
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
    ringSpacing: 5,
    growth: [150],
    drawnDarkRings: 7,
    bows: { foundation: false, core: true, mine: false, altar: true },
    sizes: [
      [
        { guard: 20000, poison: 400, pay: 0, sites: { foundation: 1 } },
        { guard: 15000, poison: 300, pay: 0, sites: { travellerAltar: 2, hunterAltar: 2, workerAltar: 2 } },
        { guard: 10000, poison: 200, pay: 400, sites: { core: 3, mine: 3 } },
      ],
      [
        { guard: 25000, poison: 500, pay: 0, sites: { foundation: 1 } },
        { guard: 20000, poison: 400, pay: 0, sites: { foundation: 4, warriorAltar: 2 } },
        {
          guard: 15000,
          poison: 300,
          pay: 800,
          sites: { travellerAltar: 2, hunterAltar: 2, workerAltar: 2, richCore: 3, richMine: 3 },
        },
        { guard: 10000, poison: 200, pay: 400, sites: { core: 3, mine: 3 } },
      ],
    ],
    gatePoison: 100,
    darkPoison: 2000,
    buildingPay: { center: 3, ring: 1 },
    altarThreshold: 1000,
  },
  pointsToWin: null,
  race: {
    seasonDays: 50,
    stageHeight: 20_000,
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
