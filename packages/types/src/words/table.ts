import { nativeQuestConstants as quest } from "../../../../contracts/l3/world-native/schema/balance.gen";
import type { NativeRows } from "../../../../contracts/l3/world-native/schema/client.gen";
import type { DeepSiteFamily } from "../constants/deep-sites";
import type { QuestId } from "../constants/quests";
import { RealmLevels } from "../constants/realmLevels";
import { ResourcesIds } from "../constants/resource-ids";
import type { ResourceTier } from "../constants/resources";
import { StructureType } from "../constants/structure-type";
import {
  type BlitzBuilding,
  BuildingType,
  FRAGMENT_MINE_KIND,
  type MineKind,
  RIFT_MINE_KIND,
} from "../constants/structures";
import { GuardSlot } from "../constants/troops";
import type { TroopResource, TroopTier, TroopType } from "../types/common";
import type { PluralForms } from "./count";
import type { BeastFamily } from "./nouns";
import { LANGUAGE, type Language, type Translation } from "./language";
import { ALERT_WORDS } from "./alerts";
import { FACTION } from "./faction";

const UNKNOWN = "—";
const BRAND = "Realms";
const WORD_GAP = " ";

const LORDS = "LORDS";
const FRAGMENTS = { one: "Fragment", other: "Fragments" } as const satisfies PluralForms;
const SEASON_PASS = { one: "Season Pass", other: "Season Passes" } as const satisfies PluralForms;
const TRAINING_FOCUS = "Training focus";
const TIER_WORDS = ["Common", "Uncommon", "Rare", "Epic", "Legendary"] as const;
const SHRINE_USED_LINE = "Shrine used: Oath offered";
const SHRINE_USED = "Shrine used";
const wellUsedLine = (amount: string) => `Well used: +${amount} stamina`;
const POINTS = { one: "point", other: "points" } as const satisfies PluralForms;

const TROOP_WORDS = {
  Knight: {
    T1: { one: "Knight", other: "Knights" },
    T2: { one: "Sentinel", other: "Sentinels" },
    T3: { one: "Royal Guardian", other: "Royal Guardians" },
  },
  Archer: {
    T1: { one: "Archer", other: "Archers" },
    T2: { one: "Ranger", other: "Rangers" },
    T3: { one: "Beast Hunter", other: "Beast Hunters" },
  },
  Paladin: {
    T1: { one: "Scout", other: "Scouts" },
    T2: { one: "Lancer", other: "Lancers" },
    T3: { one: "Dragon Rider", other: "Dragon Riders" },
  },
} as const satisfies Record<TroopType, Record<TroopTier, PluralForms>>;

const FRONTIER_TROOP_NAMES = {
  Knight: TROOP_WORDS.Knight.T1,
  Paladin: TROOP_WORDS.Paladin.T1,
  Archer: TROOP_WORDS.Archer.T1,
} as const satisfies Record<TroopType, PluralForms>;

const COMBAT_CLASS_WORDS = {
  blade: "Melee",
  bow: "Ranged",
} as const;

const FRONTIER_BUILDING_NAMES = {
  [BuildingType.ResourceWheat]: { one: "Farm", other: "Farms" },
  [BuildingType.ResourceLabor]: { one: "Workshop", other: "Workshops" },
  [BuildingType.SupplyYard]: { one: "Supply yard", other: "Supply yards" },
  [BuildingType.RationsDepot]: { one: "Rations Depot", other: "Rations Depots" },
  [BuildingType.ConscriptionCamp]: { one: "Conscription Camp", other: "Conscription Camps" },
  [BuildingType.ResourceKnightT1]: { one: "Barracks", other: "Barracks" },
  [BuildingType.ScoutsLodge]: { one: "Scouts' lodge", other: "Scouts' lodges" },
  [BuildingType.ResourceArcherT1]: { one: "Range", other: "Ranges" },
  [BuildingType.Storehouse]: { one: "Storeroom", other: "Storerooms" },
  [BuildingType.LaborStore]: { one: "Labor store", other: "Labor stores" },
  [BuildingType.WheatStore]: { one: "Wheat store", other: "Wheat stores" },
  [BuildingType.TroopStore]: { one: "Troop store", other: "Troop stores" },
  [BuildingType.Pond]: { one: "Pond", other: "Ponds" },
  [BuildingType.Garden]: { one: "Garden", other: "Gardens" },
  [BuildingType.Meadow]: { one: "Meadow", other: "Meadows" },
  [BuildingType.Orchard]: { one: "Orchard", other: "Orchards" },
  [BuildingType.Grove]: { one: "Grove", other: "Groves" },
  [BuildingType.Pasture]: { one: "Pasture", other: "Pastures" },
  [BuildingType.Tavern]: { one: "Tavern", other: "Taverns" },
} as const satisfies Partial<Record<BuildingType, PluralForms>>;

const LAYER_NAMES = ["Surface", "Veil", "Hollow", "Deep"] as const;
const ETERNUM_MAP_NAMES = [LAYER_NAMES[0], "Ethereal Layer"] as const;

const BEAST_FAMILY_NAMES = {
  herd: "Grain Raiders",
  band: "Oathsworn",
  camp: "Forge Brutes",
  rift: "Essence Weavers",
  ruin: "Relic Wardens",
} as const satisfies Record<BeastFamily, string>;

const PET_NAMES = {
  cyclops: "Cyclops",
  hydra: "Hydra",
  tarrasque: "Tarrasque",
  wraith: "Wraith",
  banshee: "Banshee",
  basilisk: "Basilisk",
  lich: "Lich",
  troll: "Orc",
  golem: "Golem",
  ettin: "Ettin",
  fairy: "Dark Fey",
  kappa: "Kappa",
  kitsune: "Kitsune",
  wyvern: "Wyvern",
  ammit: "Ammit",
  minotaur: "Minotaur",
} as const;

const BEAST_NAMES = {
  ...PET_NAMES,
  cyclops: BEAST_FAMILY_NAMES.herd,
  wraith: BEAST_FAMILY_NAMES.band,
  troll: BEAST_FAMILY_NAMES.camp,
  fairy: BEAST_FAMILY_NAMES.rift,
  darkFey: PET_NAMES.fairy,
} as const;

const STRAGGLER_NAMES = {
  Paladin: { one: "Corrupted Scout", other: "Corrupted Scouts" },
  Knight: { one: "Corrupted Knight", other: "Corrupted Knights" },
  Archer: { one: "Corrupted Archer", other: "Corrupted Archers" },
} as const satisfies Record<TroopType, PluralForms>;

const DEEP_BEAST_NAMES = {
  foundation: "Colossus",
  core: "Warlock",
  mine: "Balrog",
  altar: BEAST_NAMES.lich,
} as const satisfies Record<DeepSiteFamily, string>;

const DEEP_CAPTURE_LINES = {
  slew: (aspect: string, beast: string, site: string) => `(${aspect}) slew ${beast} and took ${site}`,
  seized: (aspect: string, site: string, previousAspect: string) => `(${aspect}) seized ${site} from ${previousAspect}`,
};

const VICTORY = "Victory";
const ARMY_LOST = "Army lost";
const GUARD_HOLDS = "Guard holds";

const ARMY_RELIC_KIND_NAMES = {
  Blade: "Blade",
  Ward: "Ward",
  Plunder: "Plunder",
  StaminaRegen: "Stamina",
  Antidote: "Antidote",
} as const;

const AGES = {
  blitz: { game: "Blitz", age: "Age I" },
  frontier: { game: "Frontier", age: "Age II" },
  eternum: { game: "Eternum", age: "Age III" },
} as const;

const ageLine = (game: string, age: string) => `${game} · ${age}`;

const GAME_MODE_NAMES = {
  blitz: AGES.blitz.game,
  frontier: AGES.frontier.game,
  eternum: AGES.eternum.game,
} as const;

const TIME_WORDS = {
  justNow: "just now",
  ago: (elapsed: string) => `${elapsed} ago`,
  seconds: (count: number | string) => `${count}s`,
  minutes: (count: number | string) => `${count}m`,
  hours: (count: number | string) => `${count}h`,
  days: (count: number | string) => `${count}d`,
  weeks: (count: number | string) => `${count}w`,
  years: (count: number | string) => `${count}y`,
  pastYears: "99y+",
};

const AMOUNT_WORDS = {
  underOne: "under 1",
  thousands: "K",
  millions: "M",
  billions: "B",
  trillions: "T",
  perMinute: (figure: string) => `${figure}/min`,
  ordinalEndings: { one: "st", two: "nd", few: "rd", other: "th" },
  population: (used: string, capacity: string) => `Population ${used} of ${capacity}`,
} as const;

const RESOURCE_NAMES = {
  [ResourcesIds.Stone]: "Stone",
  [ResourcesIds.Coal]: "Coal",
  [ResourcesIds.Wood]: "Wood",
  [ResourcesIds.Copper]: "Copper",
  [ResourcesIds.Ironwood]: "Ironwood",
  [ResourcesIds.Obsidian]: "Obsidian",
  [ResourcesIds.Gold]: "Gold",
  [ResourcesIds.Silver]: "Silver",
  [ResourcesIds.Mithral]: "Mithral",
  [ResourcesIds.AlchemicalSilver]: "Alchemical Silver",
  [ResourcesIds.ColdIron]: "Cold Iron",
  [ResourcesIds.DeepCrystal]: "Deep Crystal",
  [ResourcesIds.Ruby]: "Ruby",
  [ResourcesIds.Diamonds]: "Diamonds",
  [ResourcesIds.Hartwood]: "Hartwood",
  [ResourcesIds.Ignium]: "Ignium",
  [ResourcesIds.TwilightQuartz]: "Twilight Quartz",
  [ResourcesIds.TrueIce]: "True Ice",
  [ResourcesIds.Adamantine]: "Adamantine",
  [ResourcesIds.Sapphire]: "Sapphire",
  [ResourcesIds.EtherealSilica]: "Ethereal Silica",
  [ResourcesIds.Dragonhide]: "Dragonhide",
  [ResourcesIds.Labor]: "Labor",
  [ResourcesIds.AncientFragment]: FRAGMENTS.other,
  [ResourcesIds.Donkey]: "Donkey",
  [ResourcesIds.Wheat]: "Wheat",
  [ResourcesIds.Fish]: "Fish",
  [ResourcesIds.Essence]: "Essence",
  [ResourcesIds.Research]: "Research",
  [ResourcesIds.SAT]: "SAT",
  [ResourcesIds.StaminaRelic1]: "Stamina Relic I",
  [ResourcesIds.StaminaRelic2]: "Stamina Relic II",
  [ResourcesIds.DamageRelic1]: "Damage Relic I",
  [ResourcesIds.DamageRelic2]: "Damage Relic II",
  [ResourcesIds.DamageReductionRelic1]: "Damage Reduction Relic I",
  [ResourcesIds.DamageReductionRelic2]: "Damage Reduction Relic II",
  [ResourcesIds.ExplorationRelic1]: "Exploration Relic I",
  [ResourcesIds.ExplorationRelic2]: "Exploration Relic II",
  [ResourcesIds.ExplorationRewardRelic1]: "Exploration Reward Relic I",
  [ResourcesIds.ExplorationRewardRelic2]: "Exploration Reward Relic II",
  [ResourcesIds.StructureDamageReductionRelic1]: "Structure Defense Relic I",
  [ResourcesIds.StructureDamageReductionRelic2]: "Structure Defense Relic II",
  [ResourcesIds.ProductionRelic1]: "Production Relic I",
  [ResourcesIds.ProductionRelic2]: "Production Relic II",
  [ResourcesIds.LaborProductionRelic1]: "Labor Production Relic I",
  [ResourcesIds.LaborProductionRelic2]: "Labor Production Relic II",
  [ResourcesIds.TroopProductionRelic1]: "Troop Production Relic I",
  [ResourcesIds.TroopProductionRelic2]: "Troop Production Relic II",
} as const satisfies Record<Exclude<ResourcesIds, TroopResource | ResourcesIds.Lords>, string>;

const RESOURCE_TIER_NAMES = {
  lords: "Lords & Fragments",
  relics: "Relics",
  essence: "Essence",
  labor: "Labor",
  military: "Military",
  transport: "Transport",
  food: "Food",
  materials: "Materials",
} as const satisfies Record<ResourceTier, string>;

const STRUCTURE_NAMES = {
  [StructureType.Realm]: { one: "Realm", other: "Realms" },
  [StructureType.Hyperstructure]: { one: "Hyperstructure", other: "Hyperstructures" },
  [StructureType.Bank]: { one: "Bank", other: "Banks" },
  [StructureType.Mine]: { one: "Mine", other: "Mines" },
  [StructureType.Village]: { one: "Village", other: "Villages" },
  [StructureType.Camp]: { one: "Camp", other: "Camps" },
  [StructureType.Rift]: { one: "Rift", other: "Rifts" },
  [StructureType.Ruin]: { one: "Ruin", other: "Ruins" },
  [StructureType.Beasts]: { one: "Beasts", other: "Beasts" },
  [StructureType.DeepSite]: { one: "Deep Site", other: "Deep Sites" },
  [StructureType.VeilBoss]: { one: "Veil Boss", other: "Veil Bosses" },
  [StructureType.DeepShadow]: { one: "Deep Shadow", other: "Deep Shadows" },
} as const satisfies Record<StructureType, PluralForms>;

const FISH_NAMES = {
  silverMinnow: "Silver Minnow",
  speckledPerch: "Speckled Perch",
  redCarp: "Red Carp",
  pondLoach: "Pond Loach",
  blueTrout: "Blue Trout",
  sunPike: "Sun Pike",
  lanternKoi: "Lantern Koi",
  glassEel: "Glass Eel",
  mistSturgeon: "Mist Sturgeon",
  crownKoi: "Crown Koi",
  moonCatfish: "Moon Catfish",
  sunkenPearlback: "Sunken Pearlback",
} as const;

const REVERT_WORDS = {
  refused: "The game refused this action.",
  staleRelease: "The game was updated. Reload to keep playing.",
  insufficientResources: "You do not have enough resources for this.",
  tileOccupied: "That tile is taken. Pick another.",
  deepSettling: `The ${LAYER_NAMES[3]} is settling. Try again in a moment.`,
  deepClosed: `The ${LAYER_NAMES[3]} is closed. Defeat the ${STRUCTURE_NAMES[StructureType.DeepShadow].one} first.`,
  oathHeld: "Your Realm already holds that Oath today.",
  refillsSpent:
    "Another Stamina Refill would add 0 stamina to this army today. You keep it, and refills give a full bar again next game day.",
  mapEdge: "That tile is past the edge of the map. Pick one inside it.",
  buildingPlace: "You cannot build there. Pick another place.",
  buildingClosed: "This building cannot be built in this match.",
  buildingTop: "This building is at its highest level.",
  noMaker: "None of your buildings makes this. Build one first.",
  castleFirst: "Raise the castle first.",
  troopChoice: `Pick a troop kind for ${TRAINING_FOCUS}, and none for other research.`,
  armyLimit: "Army limit reached. Upgrade your castle to deploy another.",
  castleStays: "The castle cannot be destroyed.",
  noRealm: "You hold no realm in this match.",
  gearAtMatchEnd: "A Sword or a Shield works by itself when a Blitz match ends.",
  seasonShopOnly: "Swords and Shields are sold in the season's shop.",
  noBlitzSeason: "No Blitz season is open.",
  campNotYours: "Only the camp's holder can settle it.",
  notOneAccount: "Ask for one account's rating.",
  pastureFull: "This Pasture is full. Pick another, or move a pet out first.",
  noPasture: "No Pasture stands there. Pick a Pasture.",
  noPond: "No Pond stands there. Pick a Pond.",
  waterSettling: "The water is still settling. Cast again in a moment.",
} as const;

const MINE_NAMES = {
  [RIFT_MINE_KIND]: { one: "Rift", other: "Rifts" },
  [FRAGMENT_MINE_KIND]: { one: "Fragment Mine", other: "Fragment Mines" },
} as const satisfies Record<MineKind, PluralForms>;

const SCOUTS_LODGE = "Scouts' Lodge";
const BLITZ_BUILDING_NAMES = {
  [BuildingType.ResourceWheat]: FRONTIER_BUILDING_NAMES[BuildingType.ResourceWheat],
  [BuildingType.ResourceFish]: { one: "Fishing Village", other: "Fishing Villages" },
  [BuildingType.ResourceLabor]: FRONTIER_BUILDING_NAMES[BuildingType.ResourceLabor],
  [BuildingType.ResourceWood]: { one: "Lumber Mill", other: "Lumber Mills" },
  [BuildingType.ResourceColdIron]: { one: "Cold Iron Mine", other: "Cold Iron Mines" },
  [BuildingType.ResourceIronwood]: { one: "Ironwood Grove", other: "Ironwood Groves" },
  [BuildingType.ResourceGold]: { one: "Gold Mine", other: "Gold Mines" },
  [BuildingType.ResourceKnightT1]: FRONTIER_BUILDING_NAMES[BuildingType.ResourceKnightT1],
  [BuildingType.ResourceArcherT1]: FRONTIER_BUILDING_NAMES[BuildingType.ResourceArcherT1],
  [BuildingType.ResourcePaladinT1]: { one: SCOUTS_LODGE, other: "Scouts' Lodges" },
} as const satisfies Record<BlitzBuilding, PluralForms>;

const BUILDING_NAMES = {
  [BuildingType.None]: "None",
  [BuildingType.WorkersHut]: "Workers Hut",
  [BuildingType.Storehouse]: "Storehouse",
  [BuildingType.ResourceStone]: "Stone",
  [BuildingType.ResourceCoal]: "Coal Pit",
  [BuildingType.ResourceWood]: BLITZ_BUILDING_NAMES[BuildingType.ResourceWood].one,
  [BuildingType.ResourceCopper]: "Copper Mine",
  [BuildingType.ResourceIronwood]: BLITZ_BUILDING_NAMES[BuildingType.ResourceIronwood].one,
  [BuildingType.ResourceObsidian]: "Obsidian",
  [BuildingType.ResourceGold]: BLITZ_BUILDING_NAMES[BuildingType.ResourceGold].one,
  [BuildingType.ResourceSilver]: "Silver",
  [BuildingType.ResourceMithral]: "Mithral",
  [BuildingType.ResourceAlchemicalSilver]: "Alchemical Silver",
  [BuildingType.ResourceColdIron]: BLITZ_BUILDING_NAMES[BuildingType.ResourceColdIron].one,
  [BuildingType.ResourceDeepCrystal]: "Deep Crystal",
  [BuildingType.ResourceRuby]: "Ruby",
  [BuildingType.ResourceDiamonds]: "Diamonds",
  [BuildingType.ResourceHartwood]: "Hartwood Sanctum",
  [BuildingType.ResourceIgnium]: "Ignium",
  [BuildingType.ResourceTwilightQuartz]: "Twilight Quartz",
  [BuildingType.ResourceTrueIce]: "True Ice",
  [BuildingType.ResourceAdamantine]: "Adamantine Vault",
  [BuildingType.ResourceSapphire]: "Sapphire",
  [BuildingType.ResourceEtherealSilica]: "Ethereal Silica",
  [BuildingType.ResourceDragonhide]: "Dragon Lair",
  [BuildingType.ResourceLabor]: BLITZ_BUILDING_NAMES[BuildingType.ResourceLabor].one,
  [BuildingType.ResourceAncientFragment]: FRAGMENTS.other,
  [BuildingType.ResourceDonkey]: "Market",
  [BuildingType.ResourceKnightT1]: BLITZ_BUILDING_NAMES[BuildingType.ResourceKnightT1].one,
  [BuildingType.ResourceKnightT2]: TROOP_WORDS.Knight.T2.other,
  [BuildingType.ResourceKnightT3]: TROOP_WORDS.Knight.T3.other,
  [BuildingType.ResourceArcherT1]: BLITZ_BUILDING_NAMES[BuildingType.ResourceArcherT1].one,
  [BuildingType.ResourceArcherT2]: TROOP_WORDS.Archer.T2.other,
  [BuildingType.ResourceArcherT3]: TROOP_WORDS.Archer.T3.other,
  [BuildingType.ResourcePaladinT1]: BLITZ_BUILDING_NAMES[BuildingType.ResourcePaladinT1].one,
  [BuildingType.ResourcePaladinT2]: TROOP_WORDS.Paladin.T2.other,
  [BuildingType.ResourcePaladinT3]: TROOP_WORDS.Paladin.T3.other,
  [BuildingType.ResourceWheat]: BLITZ_BUILDING_NAMES[BuildingType.ResourceWheat].one,
  [BuildingType.ResourceFish]: BLITZ_BUILDING_NAMES[BuildingType.ResourceFish].one,
  [BuildingType.ResourceEssence]: "Essence Mine",
  [BuildingType.ResourceResearch]: "Research Lab",
  [BuildingType.RationsDepot]: FRONTIER_BUILDING_NAMES[BuildingType.RationsDepot].one,
  [BuildingType.SupplyYard]: "Supply Yard",
  [BuildingType.ScoutsLodge]: SCOUTS_LODGE,
  [BuildingType.ConscriptionCamp]: FRONTIER_BUILDING_NAMES[BuildingType.ConscriptionCamp].one,
  [BuildingType.LaborStore]: FRONTIER_BUILDING_NAMES[BuildingType.LaborStore].one,
  [BuildingType.WheatStore]: FRONTIER_BUILDING_NAMES[BuildingType.WheatStore].one,
  [BuildingType.TroopStore]: FRONTIER_BUILDING_NAMES[BuildingType.TroopStore].one,
  [BuildingType.Pond]: FRONTIER_BUILDING_NAMES[BuildingType.Pond].one,
  [BuildingType.Garden]: FRONTIER_BUILDING_NAMES[BuildingType.Garden].one,
  [BuildingType.Meadow]: FRONTIER_BUILDING_NAMES[BuildingType.Meadow].one,
  [BuildingType.Orchard]: FRONTIER_BUILDING_NAMES[BuildingType.Orchard].one,
  [BuildingType.Grove]: FRONTIER_BUILDING_NAMES[BuildingType.Grove].one,
  [BuildingType.Pasture]: FRONTIER_BUILDING_NAMES[BuildingType.Pasture].one,
  [BuildingType.Tavern]: FRONTIER_BUILDING_NAMES[BuildingType.Tavern].one,
} as const satisfies Record<BuildingType, string>;

const REALM_LEVEL_NAMES = {
  [RealmLevels.Settlement]: "Settlement",
  [RealmLevels.City]: "City",
  [RealmLevels.Kingdom]: "Kingdom",
  [RealmLevels.Empire]: "Empire",
} as const satisfies Record<RealmLevels, string>;

const GUARD_SLOT_NAMES = {
  [GuardSlot.Delta]: "Inner Wall",
  [GuardSlot.Gamma]: "Castle Wall",
  [GuardSlot.Beta]: "Outer Wall",
  [GuardSlot.Alpha]: "Watchtower",
} as const satisfies Record<GuardSlot, string>;

const QUEST_WORDS = {
  [quest.DEPLOY]: { name: "Deploy", verb: "Deploy", unit: { one: "army", other: "armies" } },
  [quest.MAP]: { name: "Explore", verb: "Explore", unit: { one: "new tile", other: "new tiles" } },
  [quest.HUNT]: { name: "Hunt", verb: "Defeat", unit: { one: "guard", other: "guards" } },
  [quest.UPGRADE]: {
    name: "Upgrade",
    verb: "Add",
    unit: { one: "building or 1 research level", other: "buildings or research levels" },
  },
} as const satisfies Record<QuestId, { name: string; verb: string; unit: PluralForms }>;

const BOON_NAMES = {
  Traveller: { boon: "Tireless Stride", bane: "Heavy Step" },
  Hunter: { boon: "Rich Prey", bane: "Cursed Bounty" },
  Worker: { boon: "Golden Harvest", bane: "Rust and Rot" },
  Warrior: { boon: "Scattered Foes", bane: "Swarming Foes" },
} as const satisfies Record<NativeRows["BoonDay"]["banes"][number]["kind"], { boon: string; bane: string }>;

const en = {
  unknown: UNKNOWN,
  brand: BRAND,
  wordGap: WORD_GAP,
  lords: LORDS,
  fragments: FRAGMENTS,
  ancientSeal: SEASON_PASS,
  trainingFocus: TRAINING_FOCUS,
  faction: FACTION,
  aspectOf: (faction: string) => `Aspect of ${faction}`,
  tier: TIER_WORDS,
  shrineUsedLine: SHRINE_USED_LINE,
  petFreedLine: (beast: string) => `${beast} freed from the Mist`,
  shrineUsed: SHRINE_USED,
  wellUsedLine,
  points: POINTS,
  troop: TROOP_WORDS,
  frontierTroopNames: FRONTIER_TROOP_NAMES,
  combatClass: COMBAT_CLASS_WORDS,
  frontierBuildingNames: FRONTIER_BUILDING_NAMES,
  blitzBuildingNames: BLITZ_BUILDING_NAMES,
  layerNames: LAYER_NAMES,
  eternumMapNames: ETERNUM_MAP_NAMES,
  petNames: PET_NAMES,
  beastNames: BEAST_NAMES,
  beastFamilyNames: BEAST_FAMILY_NAMES,
  fishNames: FISH_NAMES,
  deepBeastNames: DEEP_BEAST_NAMES,
  stragglerNames: STRAGGLER_NAMES,
  deepCaptureLines: DEEP_CAPTURE_LINES,
  victory: VICTORY,
  armyLost: ARMY_LOST,
  guardHolds: GUARD_HOLDS,
  armyRelicKindNames: ARMY_RELIC_KIND_NAMES,
  revert: REVERT_WORDS,
  ages: AGES,
  ageLine,
  gameModeNames: GAME_MODE_NAMES,
  time: TIME_WORDS,
  amount: AMOUNT_WORDS,
  resourceNames: RESOURCE_NAMES,
  resourceTierNames: RESOURCE_TIER_NAMES,
  structureNames: STRUCTURE_NAMES,
  mineNames: MINE_NAMES,
  buildingNames: BUILDING_NAMES,
  realmLevelNames: REALM_LEVEL_NAMES,
  guardSlotNames: GUARD_SLOT_NAMES,
  quests: QUEST_WORDS,
  boons: BOON_NAMES,
  alerts: ALERT_WORDS,
  seasonName: (season: number) => `Season ${season}`,
} as const;

type SharedWords = Translation<typeof en>;
const TABLES: Record<Language, SharedWords> = { en };
export const sharedWords: SharedWords = TABLES[LANGUAGE];
