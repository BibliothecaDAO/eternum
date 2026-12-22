import { BuildingType, RealmLevels } from "../../../packages/types/src/constants";
import {
  nativeResearchConstants as research,
  nativeRuleConstants as rule,
} from "../../../contracts/l3/world-native/schema/balance.gen";
import { nativeCommandBits } from "../../../contracts/l3/world-native/schema/commands.gen";
import type { NativePreset } from "../common/native-preset";
import { FRONTIER_PRESET_ID } from "../common/native-preset-modes";
import { FRONTIER_DAY_UNIT_SECONDS } from "./clock";
import { seasonOneDesign } from "./season-one-design";

/** Every building a Frontier board can raise, by its category id. */
export const buildingIds = Object.values(BuildingType).filter(
  (id): id is BuildingType => typeof id === "number" && id !== BuildingType.None,
);

export const FRONTIER_COST_GROWTH_BPS = 10000;

const frontierRings = {
  width: seasonOneDesign.beasts.ringWidth,
  layers: seasonOneDesign.beasts.troopsByLayerAndRing.map((guards, layer) => ({
    guards,
    spreadPercent: seasonOneDesign.beasts.spreadPercent,
    darkGrowthPercent: seasonOneDesign.beasts.darkGrowthPercentByLayer[layer]!,
  })),
} satisfies NativePreset["rings"];

function ringOneGuards(layer: number) {
  const { guards, spreadPercent } = frontierRings.layers[layer]!;
  const lower = (guards[0]! * (100 - spreadPercent)) / 100;
  const upper = (guards[0]! * (100 + spreadPercent)) / 100;
  return {
    siteGuardLower: lower,
    siteGuardUpper: upper,
    riftGuardLower: lower,
    riftGuardUpper: upper,
    guardStep: 1,
    beastWeakLower: lower,
    beastWeakUpper: upper,
    beastStrongLower: lower,
    beastStrongUpper: upper,
  };
}

const RESEARCH_RANK_STARTS = [
  { essenceCost: 1000, laborCost: 500 },
  { essenceCost: 2500, laborCost: 1000 },
  { essenceCost: 5000, laborCost: 2500 },
  { essenceCost: 10000, laborCost: 5000 },
] as const;

function researchTierScaleBps(tier: number, growthBps = FRONTIER_COST_GROWTH_BPS): number {
  return 10000 + (tier - 1) ** 2 * growthBps;
}

function buildResearchRow(row: number, rank: number, tiers: number) {
  const start = RESEARCH_RANK_STARTS[rank]!;
  return Array.from({ length: tiers }, (_, index) => {
    const tier = index + 1;
    const scaleBps = researchTierScaleBps(tier);
    return {
      row,
      tier,
      essenceCost: (start.essenceCost * scaleBps) / 10000,
      laborCost: (start.laborCost * scaleBps) / 10000,
    };
  });
}

const researchRows = [
  { row: research.ROW_FARM, rank: 0, tiers: 5 },
  { row: research.ROW_WORKSHOP, rank: 0, tiers: 5 },
  { row: research.ROW_CONSCRIPTION, rank: RealmLevels.City, tiers: 5 },
  { row: research.ROW_RATIONS, rank: RealmLevels.Kingdom, tiers: 5 },
  { row: research.ROW_SUPPLY_YARD, rank: RealmLevels.Kingdom, tiers: 5 },
  { row: research.ROW_KNIGHT_OATHS, rank: 3, tiers: research.OATH_SLOTS_STEPS },
  { row: research.ROW_SCOUT_OATHS, rank: 3, tiers: research.OATH_SLOTS_STEPS },
  { row: research.ROW_ARCHER_OATHS, rank: 3, tiers: research.OATH_SLOTS_STEPS },
];

export const researchRowIds = {
  fields: research.FIELDS_RESEARCH,
  tools: research.TOOLS_RESEARCH,
  conscription: research.CONSCRIPTION_RESEARCH,
  lore: research.LORE_RESEARCH,
  oathSlots: research.OATH_SLOTS_RESEARCH,
  stamina: research.STAMINA_RESEARCH,
  rations: research.RATIONS_RESEARCH,
} satisfies Record<keyof typeof seasonOneDesign.research.rows, number>;

const researchRules = {
  firstEssence: seasonOneDesign.research.firstEssence,
  rows: (Object.keys(researchRowIds) as (keyof typeof researchRowIds)[]).map((name) => ({
    row: researchRowIds[name],
    ...seasonOneDesign.research.rows[name],
  })),
};

export const frontierPreset = {
  orderAspects: [],
  deep: null,
  pointsToWin: null,
  race: null,
  glory: null,
  dailyQuest: null,
  banes: null,
  startingTroops: Array.from({ length: 17 }, () => "Knight" as const),
  realmResources: [],
  bridgeResources: [],
  id: FRONTIER_PRESET_ID,
  gameType: "frontier",
  environmentGameType: "frontier",
  modeRules: rule.HOME_REWARDS | rule.UNOWNED_TARGETS | rule.DEPTH_CONTENTS | rule.REVEAL_SUPPLIES,
  entryRule: rule.ENTRY_OPEN,
  commandMask: (
    [
      "SettleSeason",
      "CreateExplorer",
      "ManageTroops",
      "Explore",
      "Move",
      "Battle",
      "BattleGuard",
      "CreateBuilding",
      "DestroyBuilding",
      "LevelUp",
      "Research",
      "ChooseOath",
      "RerollOath",
      "BuyItem",
      "SpendGlory",
      "UseItem",
      "BuySeal",
      "BuyGiftSeal",
      "ApplyRelic",
      "ClaimDailyQuest",
      "EnterDepth",
      "InteractSite",
      "SetEntityName",
      "SetRealmSkin",
      "MarkGameSettled",
    ] satisfies Array<keyof typeof nativeCommandBits>
  ).reduce((mask, command) => mask | BigInt(nativeCommandBits[command]), 0n),
  spacing: 100_000,
  // Four-hour units: days of 8 to 24 hours, bags of 80 hours, a season of 21 bags in ten weeks.
  dayUnitSeconds: FRONTIER_DAY_UNIT_SECONDS,
  relicSecondsPerRank: 900,
  board: {
    demolitionRefundBps: 5000,
    workshopRate: 0.056,
    outputStepBps: 2000,
    storageStepBps: 4000,
    rationStep: 0.2,
    resourceStoreCaps: [6000, 18000, 40000, 80000],
  },
  research: [
    ...researchRows.flatMap(({ row, rank, tiers }) => buildResearchRow(row, rank, tiers)),
    ...[2500, 5000, 10000].map((essenceCost, index) => ({
      row: research.ROW_LORE,
      tier: index + 1,
      essenceCost,
      laborCost: 0,
    })),
  ],
  researchRules,
  discovery: {
    layers: seasonOneDesign.exploration.siteOddsPercentByLayer.map((odds) => ({
      herdBps: odds.herd * 100,
      bandBps: odds.band * 100,
      campBps: odds.camp * 100,
      riftBps: odds.rift * 100,
      ruinBps: odds.ruin * 100,
      shrineBps: odds.shrine * 100,
      wellBps: odds.well * 100,
    })),
    emptyRevealLimit: seasonOneDesign.exploration.emptyRevealsBeforeFind,
  },
  labor: { amount: 1000, campaignEssence: 0, goldenAmount: 1000, goldenEssence: 0 },
  // Daily chest prices cannot exceed 50 LORDS per share.
  chests: {
    poolBps: 7_000,
    topN: 10,
    priceCeiling: 50,
    shares: { common: 1, uncommon: 2, rare: 4, epic: 10, legendary: 20 },
    claimWindowSeconds: 7 * 86400,
  },
  rings: frontierRings,
  depths: [
    {
      revealPercent: 5,
      revealCap: 500,
      campLaborBps: 6250,
      riftEssenceBps: 15000,
      ...ringOneGuards(0),
      revealSiteNeighbors: false,
      chest: { common: 5000, uncommon: 2700, rare: 1400, epic: 600, legendary: 300 },
    },
    {
      revealPercent: 5,
      revealCap: 750,
      campLaborBps: 6250,
      riftEssenceBps: 15000,
      ...ringOneGuards(1),
      revealSiteNeighbors: false,
      chest: { common: 0, uncommon: 5000, rare: 2833, epic: 1500, legendary: 667 },
    },
    {
      revealPercent: 5,
      revealCap: 1000,
      campLaborBps: 6250,
      riftEssenceBps: 15000,
      ...ringOneGuards(2),
      revealSiteNeighbors: false,
      chest: { common: 0, uncommon: 0, rare: 5500, epic: 3000, legendary: 1500 },
    },
    {
      revealPercent: 5,
      revealCap: 1250,
      campLaborBps: 6250,
      riftEssenceBps: 15000,
      siteGuardLower: 9300,
      siteGuardUpper: 11500,
      riftGuardLower: 10700,
      riftGuardUpper: 13200,
      guardStep: 100,
      beastWeakLower: 3040,
      beastWeakUpper: 3360,
      beastStrongLower: 3440,
      beastStrongUpper: 3760,
      revealSiteNeighbors: false,
      chest: { common: 0, uncommon: 0, rare: 0, epic: 6400, legendary: 3600 },
    },
  ],
} satisfies NativePreset;
