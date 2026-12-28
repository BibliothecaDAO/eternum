import type { BuildingType, RealmLevels } from "../../../packages/types/src/constants";
import type { deepSites } from "../../../packages/types/src/constants/deep-sites";
import type { ConfigPatch } from "./merge-config";
import type { GameType } from "./types";

type DeepKind = (typeof deepSites)[number]["key"];
type DeepFamily = (typeof deepSites)[number]["family"];

/** Five chest tiers, common to legendary: a depth's odds in basis points, or the shares each tier pays. */
export interface ChestTiers {
  common: number;
  uncommon: number;
  rare: number;
  epic: number;
  legendary: number;
}

export type FindKind = "herd" | "band" | "camp" | "rift" | "shrine" | "well";

export type AchievementSteps = { times: readonly number[] } | { amounts: readonly number[] };

export interface NativePreset {
  id: number;
  /**
   * Days and activity scale independently. Activity accelerates army ticks and per-second production.
   */
  clockScale?: number;
  /**
   * What a preset changes in its mode's balance (starting stock, prices); the rest of the balance is the mode's.
   * Applied wherever a preset's configuration is loaded.
   */
  balance?: ConfigPatch;
  gameType: GameType;
  environmentGameType: GameType;
  startingTroops: readonly ("Knight" | "Paladin" | "Archer")[];
  realmResources: readonly number[];
  bridgeResources: readonly number[];
  modeRules: number;
  entryRule: number;
  commandMask: bigint;
  spacing: number;
  /** One Aspect per canonical Order, in Order-id order; empty disables teams. */
  orderAspects: readonly number[];
  /** The unit a season's days are counted in (Frontier rules §9): a day lasts 2 to 6 units; 0 in modes without days. */
  dayUnitSeconds: number;
  relicSecondsPerRank: number;
  board: null | {
    demolitionRefundBps: number;
    workshopRate: number;
    /** What one tier pick adds for every building of its type: Fields, Tools and Drill, of the base output. */
    outputStepBps: number;
    storageStepBps: number;
    /** Wheat a Rations pick takes off each deployed troop. */
    rationStep: number;
    resourceStoreCaps: readonly [number, number, number, number];
    opensAt?: Readonly<Record<Exclude<BuildingType, BuildingType.None>, RealmLevels | null>>;
  };
  researchRules: null | {
    firstEssence: readonly number[];
    doctrineStepBps: number;
    homecomingStepBps: number;
    rows: readonly { row: number; opensAt: number; lastLevel: number; ladder: boolean }[];
  };
  natureGains: null | readonly { place: number; building: number; gainBps: number }[];
  placeRules: null | {
    farBps: number;
    copyBps: number;
    joinedBps: number;
    rooms: number;
    growing: readonly number[];
    likings: readonly { place: number; neighbour: number; liked: boolean; stepBps: number }[];
  };
  petRules: null | {
    chanceBps: number;
    newChanceBps: number;
    newByWin: number;
    kindBps: number;
    familyBps: number;
    kindStrengthsBps: readonly number[];
  };
  fishRules: null | {
    waitSeconds: number;
    shimmerBps: number;
    strengthsBps: readonly number[];
    chancesBps: readonly number[];
  };
  pointsToWin: null | number;
  race: null | {
    seasonDays: number;
    height: number;
  };
  glory: null | {
    byStep: readonly number[];
    questRenownPercent: number;
    renownQuestLimit: number;
    gardenPlaceKinds: number;
    tacticianFoePercent: number;
    tacticianLossPercent: number;
    raiderHeldTicks: number;
    warlordTroopsPerRealm: number;
    achievements: Readonly<Record<string, AchievementSteps>>;
  };
  deep: null | {
    ringSpacing: number;
    growth: readonly number[];
    drawnDarkRings: number;
    bows: Record<DeepFamily, boolean>;
    sizes: ReadonlyArray<
      ReadonlyArray<{ guard: number; poison: number; pay: number; sites: Partial<Record<DeepKind, number>> }>
    >;
    gatePoison: number;
    darkPoison: number;
    buildingPay: { center: number; ring: number };
    altarThreshold: number;
  };
  boons: null | {
    travellerPercent: number;
    hunterPercent: number;
    workerPercent: number;
    warriorPercent: number;
  };
  dailyQuest: null | {
    baseCounts: readonly number[];
    labor: number;
    essence: number;
    bonusPercent: number;
  };
  labor: null | { amount: number; campaignEssence: number; goldenAmount: number; goldenEssence: number };
  chests: null | {
    poolBps: number;
    topN: number;
    priceCeiling: number;
    shares: ChestTiers;
    claimWindowSeconds: number;
  };
  depths: Array<{
    siteGuardLower: number;
    siteGuardUpper: number;
    riftGuardLower: number;
    riftGuardUpper: number;
    guardStep: number;
    beastWeakLower: number;
    beastWeakUpper: number;
    beastStrongLower: number;
    beastStrongUpper: number;
    revealSiteNeighbors: boolean;
  }>;
  rings?: {
    width: number;
    emptyRevealLimit: number;
    veilBoss: { firstPoints: number; lastPoints: number; troopsPerPoint: number; firstRingCountPercent: number };
    bossPowers: {
      venomTroopsPerPoint: number;
      drainStaminaPerPoint: number;
      charmPercentPerPoint: number;
      executionPercentPerPoint: number;
      infernoPercentPerPoint: number;
      infernoSteps: number;
      thickHidePercentPerPoint: number;
    };
    deepShadow: { deepGuardsPercent: number; deadPercent: number; stragglerPercent: number };
    stragglersPerRelic: number;
    layers: ReadonlyArray<{
      guards: readonly number[];
      spreadPercent: number;
      darkGrowthPercent: number;
      guardPayPercents: readonly number[];
      emptyTilePayPercent: number;
      findPercents: ReadonlyArray<Record<FindKind, number>>;
    }>;
  };
}
