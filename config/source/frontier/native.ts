import { BuildingType } from "../../../packages/types/src/constants";
import { PET_KINDS } from "../../../packages/types/src/words/nouns";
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
  emptyRevealLimit: seasonOneDesign.exploration.emptyRevealsBeforeFind,
  veilBoss: seasonOneDesign.beasts.veilBoss,
  bossPowers: seasonOneDesign.beasts.bossPowers,
  deepShadow: seasonOneDesign.beasts.deepShadow,
  stragglersPerRelic: seasonOneDesign.beasts.stragglersPerRelic,
  layers: seasonOneDesign.beasts.troopsByLayerAndRing.map((guards, layer) => ({
    guards,
    spreadPercent: seasonOneDesign.beasts.spreadPercent,
    darkGrowthPercent: seasonOneDesign.beasts.darkGrowthPercentByLayer[layer]!,
    guardPayPercents: seasonOneDesign.exploration.guardPayPercentByLayerAndRing[layer]!,
    emptyTilePayPercent: seasonOneDesign.exploration.emptyTilePayPercentByLayer[layer]!,
    findPercents: seasonOneDesign.exploration.siteOddsPercentByLayerAndRing[layer]!,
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

export const researchRowIds = {
  fields: research.FIELDS_RESEARCH,
  tools: research.TOOLS_RESEARCH,
  conscription: research.CONSCRIPTION_RESEARCH,
  lore: research.LORE_RESEARCH,
  oathSlots: research.OATH_SLOTS_RESEARCH,
  stamina: research.STAMINA_RESEARCH,
  rations: research.RATIONS_RESEARCH,
  doctrine: research.DOCTRINE_RESEARCH,
  homecoming: research.HOMECOMING_RESEARCH,
} satisfies Record<keyof typeof seasonOneDesign.research.rows, number>;

const researchRules = {
  firstEssence: seasonOneDesign.research.firstEssence,
  doctrineStepBps: seasonOneDesign.research.doctrineStepPercent * 100,
  homecomingStepBps: seasonOneDesign.research.homecomingStepPercent * 100,
  rows: (Object.keys(researchRowIds) as (keyof typeof researchRowIds)[]).map((name) => ({
    row: researchRowIds[name],
    ...seasonOneDesign.research.rows[name],
  })),
};

const natureGains = Object.entries(seasonOneDesign.buildings.natureGainPercent).flatMap(([place, gains]) =>
  Object.entries(gains).map(([building, percent]) => ({
    place: Number(place),
    building: Number(building),
    gainBps: percent * 100,
  })),
);

const PLACE_NEIGHBOURS = { castle: research.CASTLE_NEIGHBOUR, edge: research.EDGE_NEIGHBOUR } as const;

const placeRules = {
  farBps: seasonOneDesign.buildings.placeRules.farPercent * 100,
  copyBps: seasonOneDesign.buildings.placeRules.copyPercent * 100,
  joinedBps: seasonOneDesign.buildings.placeRules.joinedPercent * 100,
  rooms: seasonOneDesign.buildings.placeRules.roomsPerTile,
  growing: seasonOneDesign.buildings.placeRules.growing,
  likings: Object.entries(seasonOneDesign.buildings.placeRules.likings).flatMap(
    ([place, { likes, dislikes, stepPercent }]) => {
      const rowsOf = (neighbours: typeof likes, liked: boolean) =>
        neighbours.map((neighbour) => ({
          place: Number(place),
          neighbour: typeof neighbour === "string" ? PLACE_NEIGHBOURS[neighbour] : neighbour,
          liked,
          stepBps: stepPercent * 100,
        }));
      return [...rowsOf(likes, true), ...rowsOf(dislikes, false)];
    },
  ),
};

const { pets } = seasonOneDesign;
const petRules = {
  chanceBps: pets.chancePercent * 100,
  newChanceBps: pets.newKindChancePercent * 100,
  newByWin: pets.newKindByWin,
  kindBps: pets.percentPerKindFreed * 100,
  familyBps: pets.percentPerFamilyFreed * 100,
  kindStrengthsBps: PET_KINDS.map(({ model }) => pets.strengthPercent[model] * 100),
};

const { fishing } = seasonOneDesign;
const FISH_GROUPS = ["small", "deep", "rare"] as const;
const fishRules = {
  waitSeconds: fishing.secondsBetweenCatches,
  shimmerBps: fishing.shimmerPercent * 100,
  strengthsBps: FISH_GROUPS.map((group) => fishing.strengthPercentBySize[group] * 100),
  chancesBps: fishing.chancePercentByLake.flatMap((lake) => FISH_GROUPS.map((group) => lake[group] * 100)),
};

export const frontierPreset = {
  orderAspects: [],
  deep: null,
  pointsToWin: null,
  race: null,
  glory: null,
  dailyQuest: null,
  boons: null,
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
      "HousePet",
      "CatchFish",
      "KeepFish",
      "ChooseOath",
      "RerollOath",
      "BuyItem",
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
  spacing: 200_000,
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
  researchRules,
  natureGains,
  placeRules,
  petRules,
  fishRules,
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
      ...ringOneGuards(0),
      revealSiteNeighbors: false,
    },
    {
      ...ringOneGuards(1),
      revealSiteNeighbors: false,
    },
    {
      ...ringOneGuards(2),
      revealSiteNeighbors: false,
    },
    {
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
    },
  ],
} satisfies NativePreset;
