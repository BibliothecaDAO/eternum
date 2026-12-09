import { BuildingType } from "../constants/structures";
import type { deepSites } from "../constants/deep-sites";
import type { TroopType } from "../types/common";
import type { PluralForms } from "./count";
import { LANGUAGE, type Language, type Translation } from "./language";

const UNKNOWN = "—";

const LORDS = "LORDS";
const FRAGMENTS = { one: "Fragment", other: "Fragments" } as const satisfies PluralForms;
const ANCIENT_SEAL = "Ancient Seal";
const TIER_WORDS = ["Common", "Uncommon", "Rare", "Epic", "Legendary"] as const;
const SHRINE_USED_LINE = "Shrine used: Oath offered";
const SHRINE_USED = "Shrine used";
const wellUsedLine = (amount: string) => `Well used: +${amount} stamina`;
const POINTS = { one: "point", other: "points" } as const satisfies PluralForms;

const TROOP_WORDS = {
  Knight: { one: "Knight", other: "Knights" },
  Archer: { one: "Archer", other: "Archers" },
  Paladin: { one: "Paladin", other: "Paladins" },
} as const satisfies Record<TroopType, PluralForms>;

const FRONTIER_TROOP_NAMES = {
  Knight: TROOP_WORDS.Knight,
  Paladin: { one: "Scout", other: "Scouts" },
  Archer: TROOP_WORDS.Archer,
} as const satisfies Record<TroopType, PluralForms>;

const COMBAT_CLASS_WORDS = {
  blade: "Melee",
  bow: "Ranged",
} as const;

const FRONTIER_BUILDING_NAMES = {
  [BuildingType.ResourceWheat]: { one: "Farm", other: "Farms" },
  [BuildingType.ResourceLabor]: { one: "Workshop", other: "Workshops" },
  [BuildingType.SupplyYard]: { one: "Supply yard", other: "Supply yards" },
  [BuildingType.ResourceKnightT1]: { one: "Barracks", other: "Barracks" },
  [BuildingType.ScoutsLodge]: { one: "Scouts' lodge", other: "Scouts' lodges" },
  [BuildingType.ResourceArcherT1]: { one: "Range", other: "Ranges" },
  [BuildingType.Storehouse]: { one: "Storeroom", other: "Storerooms" },
} as const satisfies Partial<Record<BuildingType, PluralForms>>;

const LAYER_NAMES = ["Surface", "Veil", "Hollow", "Deep"] as const;
const ETERNUM_MAP_NAMES = [LAYER_NAMES[0], "Ethereal Layer"] as const;

const BEAST_NAMES = {
  cyclops: "Cyclops",
  hydra: "Hydra",
  tarrasque: "Tarrasque",
  wraith: "Wraith",
  banshee: "Banshee",
  lich: "Lich",
  troll: "Orc",
  golem: "Golem",
  ettin: "Ettin",
  fairy: "Fairy",
  kappa: "Kappa",
  kitsune: "Kitsune",
  wyvern: "Wyvern",
  ammit: "Ammit",
  minotaur: "Minotaur",
  darkFey: "Dark fey",
} as const;

const DEEP_BEAST_NAMES = {
  foundation: "Colossus",
  core: "Warlock",
  mine: "Balrog",
  altar: "Basilisk",
} as const satisfies Record<(typeof deepSites)[number]["key"], string>;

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

const REVERT_WORDS = {
  refused: "The game refused this action.",
  staleRelease: "The game was updated. Reload to keep playing.",
  insufficientResources: "You do not have enough resources for this.",
  tileOccupied: "That tile is taken. Pick another.",
  deepSettling: `The ${LAYER_NAMES[3]} is settling. Try again in a moment.`,
  refillsSpent: "This army has no refill left today. The refill is kept for the next game day.",
  mapEdge: "That tile is past the edge of the map. Pick one inside it.",
} as const;

const AGES = {
  blitz: { game: "Blitz", age: "Age I" },
  frontier: { game: "Frontier", age: "Age II" },
  eternum: { game: "Eternum", age: "Age III" },
} as const;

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

const en = {
  unknown: UNKNOWN,
  lords: LORDS,
  fragments: FRAGMENTS,
  ancientSeal: ANCIENT_SEAL,
  tier: TIER_WORDS,
  shrineUsedLine: SHRINE_USED_LINE,
  shrineUsed: SHRINE_USED,
  wellUsedLine,
  points: POINTS,
  troop: TROOP_WORDS,
  frontierTroopNames: FRONTIER_TROOP_NAMES,
  combatClass: COMBAT_CLASS_WORDS,
  frontierBuildingNames: FRONTIER_BUILDING_NAMES,
  layerNames: LAYER_NAMES,
  eternumMapNames: ETERNUM_MAP_NAMES,
  beastNames: BEAST_NAMES,
  deepBeastNames: DEEP_BEAST_NAMES,
  deepCaptureLines: DEEP_CAPTURE_LINES,
  victory: VICTORY,
  armyLost: ARMY_LOST,
  guardHolds: GUARD_HOLDS,
  armyRelicKindNames: ARMY_RELIC_KIND_NAMES,
  revert: REVERT_WORDS,
  ages: AGES,
  gameModeNames: GAME_MODE_NAMES,
  time: TIME_WORDS,
  amount: AMOUNT_WORDS,
} as const;

type SharedWords = Translation<typeof en>;
const TABLES: Record<Language, SharedWords> = { en };
export const sharedWords: SharedWords = TABLES[LANGUAGE];
