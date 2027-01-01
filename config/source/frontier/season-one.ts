import { orders, ResourcesIds } from "../../../packages/types/src/constants";
import type { NativePreset } from "../common/native-preset";
import { FRONTIER_S1_PRESET_ID } from "../common/native-preset-modes";
import { frontierPreset } from "./native";
import { seasonOneDesign } from "./season-one-design";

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
        staminaAttackReq: seasonOneDesign.stamina.attack,
        staminaDefenseReq: 0,
        staminaExploreWheatCost: seasonOneDesign.armies.wheatPerTroopPerReveal,
        staminaExploreFishCost: 0,
        staminaExploreStaminaCost: 20,
        staminaTravelWheatCost: seasonOneDesign.armies.wheatPerTroopPerTile,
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
      { resource: ResourcesIds.Knight, amount: seasonOneDesign.start.knights },
      { resource: ResourcesIds.Wheat, amount: seasonOneDesign.start.wheat },
      { resource: ResourcesIds.Labor, amount: seasonOneDesign.start.labor },
    ],
    realmUpgradeCosts: Object.fromEntries(
      seasonOneDesign.realm.upgradeLabor.map((amount, index) => [
        index + 1,
        [{ resource: ResourcesIds.Labor, amount }],
      ]),
    ),
  },
  orderAspects,
  depths: frontierPreset.depths.slice(0, frontierPreset.rings.layers.length),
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
  dailyQuest: {
    baseCounts: [1, 2, 3, 4, 5, 10, 15, 20, 1, 2, 3, 4, 1, 1, 1, 1],
    labor: 1000,
    essence: 1000,
    bonusPercent: 150,
  },
  boons: { travellerPercent: 25, hunterPercent: 25, workerPercent: 25, warriorPercent: 15 },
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
    buildingPay: seasonOneDesign.deep.buildingPay,
    altarProgress: seasonOneDesign.deep.altarProgress,
    altarThreshold: 3000,
  },
  pointsToWin: null,
  race: { seasonDays: 50, height: 100_000 },
  glory: seasonOneDesign.glory,
  chests: null,
} satisfies NativePreset;
