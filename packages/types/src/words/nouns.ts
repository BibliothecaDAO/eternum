/**
 * The game's nouns as a player reads them, each read from the game's own table through one function: resources,
 * troops, structures, ranks, guard walls and the three ages. Never a table's raw value ("KnightT2") or an enum's key
 * ("AncientFragment"); unknown is a dash.
 */
/**
 * The game's nouns as a player reads them, each read from the game's own table through one function: resources,
 * troops, structures, ranks, guard walls and the three ages. Never a table's raw value ("KnightT2") or an enum's key
 * ("AncientFragment"); unknown is a dash.
 */
import { RealmLevelNames } from "../constants/realmLevels";
import { ResourcesIds } from "../constants/resource-ids";
import { resources } from "../constants/resources";
import {
  BuildingType,
  BuildingTypeToString,
  getMinePresentation,
  StructureTypeToNameMapping,
} from "../constants/structures";
import { GUARD_SLOT_NAMES, type GuardSlot } from "../constants/troops";
import { StructureType } from "../constants/structure-type";
import { deepSites } from "../constants/deep-sites";
import { TROOP_TYPES, TroopType } from "../types/common";
import type { QuestLine } from "../constants/quests";
import { formatCount, nounFor, type PluralForms } from "./count";
import { sharedWords } from "./table";

const TIER_NUMERALS = ["I", "II", "III", "IV", "V"] as const;
export const tierNumeral = (rank: number): string => {
  const numeral = Number.isInteger(rank) && TIER_NUMERALS[rank - 1];
  if (!numeral) throw new Error(`Invalid rank ${rank}`);
  return numeral;
};
/**
 * Words with ranks in them ("Battle II", "III: +45% damage"): each rank stands as its own part, which a screen draws as
 * the level gem and plain text says as its numeral (rankedText). Every rank a line names is written this way.
 */
export type RankedWords = readonly (string | { rank: number })[];
/** Plain words as ranked words with no rank in them, so either joins into one line. */
export const asRanked = (words: RankedWords | string): RankedWords => (typeof words === "string" ? [words] : words);
/** Words with ranks in them as plain text, each rank as its numeral; untrained, 0. */
export const rankedText = (words: RankedWords | string): string =>
  typeof words === "string"
    ? words
    : words.map((part) => (typeof part === "string" ? part : part.rank === 0 ? "0" : tierNumeral(part.rank))).join("");

/** A realm's ranks, by level. */
export const REALM_LEVELS = [
  RealmLevelNames.Settlement,
  RealmLevelNames.City,
  RealmLevelNames.Kingdom,
  RealmLevelNames.Empire,
] as const;

/** A realm's rank by its level: "City", never "Level 2". */
export const rankName = (level: number | undefined): string =>
  (level === undefined ? undefined : REALM_LEVELS[level]) ?? sharedWords.unknown;

export const frontierTroopName = (troop: TroopType | string, count?: number): string | undefined => {
  const words = (sharedWords.frontierTroopNames as Record<string, PluralForms>)[troop];
  return words && (count === undefined ? words.other : nounFor(count, words));
};

export const troopPlural = (troop: TroopType | string): string | undefined =>
  (sharedWords.troop as Record<string, PluralForms>)[troop]?.other;

export const troopName = (troop: TroopType, tier: string, frontier: boolean): string =>
  frontier ? sharedWords.frontierTroopNames[troop].other : `${troop} ${tier}`;

const TROOP_RESOURCE = new RegExp(`^(${TROOP_TYPES.join("|")})(T[23])?$`);

/**
 * A resource by its id, as a player reads it: its name in the game's table, a troop with its tier ("Knight T2", where
 * the table says "KnightT2"), LORDS in capitals. Unknown is a dash.
 */
export const resourceName = (id: ResourcesIds | number | undefined, frontier: boolean): string => {
  if (id === undefined) return sharedWords.unknown;
  if (id === ResourcesIds.Lords) return sharedWords.lords;
  const name = resources.find((resource) => resource.id === id)?.trait;
  if (!name) return sharedWords.unknown;
  const troop = TROOP_RESOURCE.exec(name);
  return troop ? troopName(troop[1] as TroopType, troop[2] ?? "T1", frontier) : name;
};

export const structureName = (type: StructureType, mineKind?: number): string =>
  type === StructureType.Mine && mineKind !== undefined
    ? getMinePresentation(mineKind).name
    : (StructureTypeToNameMapping[type] ?? sharedWords.unknown);

/** The same category names for list headings and discovery choices. */
export const structurePlural = (type: StructureType, mineKind?: number): string => {
  if (type === StructureType.Beasts) return structureName(type, mineKind);
  return `${structureName(type, mineKind)}s`;
};

/** The buildings Frontier raises, by Frontier's names: its barracks trains knights, its hut houses workers. */
const FRONTIER_NAMED = sharedWords.frontierBuildingNames;
const FRONTIER_BUILDINGS = new Map<BuildingType, string>([
  [BuildingType.ResourceWheat, FRONTIER_NAMED[BuildingType.ResourceWheat].one],
  [BuildingType.ResourceLabor, FRONTIER_NAMED[BuildingType.ResourceLabor].one],
  [BuildingType.ConscriptionCamp, BuildingTypeToString[BuildingType.ConscriptionCamp]],
  [BuildingType.RationsDepot, BuildingTypeToString[BuildingType.RationsDepot]],
  [BuildingType.SupplyYard, FRONTIER_NAMED[BuildingType.SupplyYard].one],
  [BuildingType.ResourceKnightT1, FRONTIER_NAMED[BuildingType.ResourceKnightT1].one],
  [BuildingType.ScoutsLodge, FRONTIER_NAMED[BuildingType.ScoutsLodge].one],
  [BuildingType.ResourceArcherT1, FRONTIER_NAMED[BuildingType.ResourceArcherT1].one],
  [BuildingType.Storehouse, FRONTIER_NAMED[BuildingType.Storehouse].one],
]);

export const frontierBuildingForms = (category: BuildingType | number): PluralForms | undefined =>
  (FRONTIER_NAMED as Partial<Record<number, PluralForms>>)[category];

export const FRONTIER_BUILDING_TYPES: readonly BuildingType[] = [...FRONTIER_BUILDINGS.keys()];

/** Whether Frontier raises this building. */
export const isFrontierBuilding = (category: number): boolean => FRONTIER_BUILDINGS.has(category as BuildingType);

/**
 * A building as its game's player reads it, the one name every list, panel and story uses: Frontier's own name where
 * Frontier raises it ("Barracks"), else the game's table ("Knight T1", "Farm"). Unknown is a dash.
 */
export const buildingName = (category: BuildingType | number, frontier: boolean): string =>
  (frontier ? FRONTIER_BUILDINGS.get(category as BuildingType) : undefined) ??
  BuildingTypeToString[category as BuildingType] ??
  sharedWords.unknown;

/** A guard slot by its wall, never its internal name: "Castle Wall", not "Gamma". */
export const guardSlotName = (slot: GuardSlot): string => GUARD_SLOT_NAMES[slot] ?? sharedWords.unknown;

export type MapLayer = 0 | 1 | 2 | 3;
export type LayerPlace = "veil" | "hollow" | "deep";
export const LAYER_PLACES: Readonly<Record<MapLayer, LayerPlace | null>> = Object.freeze({
  0: null,
  1: "veil",
  2: "hollow",
  3: "deep",
});
export const layerName = (depth: number): string => {
  const name = sharedWords.layerNames[depth];
  if (name === undefined) throw new Error(`No layer at depth ${depth}`);
  return name;
};
export const eternumMapName = (alt: boolean): string => sharedWords.eternumMapNames[alt ? 1 : 0];

export type BeastModel =
  | "troll"
  | "wyvern"
  | "hydra"
  | "wraith"
  | "cyclops"
  | "ammit"
  | "basilisk"
  | "dark-fey"
  | "balrog"
  | "colossus"
  | "warlock"
  | "banshee"
  | "golem"
  | "kappa"
  | "tarrasque"
  | "lich"
  | "ettin"
  | "kitsune"
  | "minotaur";
export type BeastFamily = "herd" | "band" | "camp" | "rift" | "ruin";
type BeastLook = { model: BeastModel };
export type BeastRow = {
  name: string;
  family: BeastFamily;
  layer: MapLayer;
  scale: number;
} & BeastLook;
type DeepBeastRow = { name: string; scale: number } & BeastLook;

export const BEASTS = {
  cyclops: { name: sharedWords.beastNames.cyclops, family: "herd", layer: 0, scale: 1, model: "cyclops" },
  hydra: { name: sharedWords.beastNames.hydra, family: "herd", layer: 1, scale: 1.2, model: "hydra" },
  tarrasque: { name: sharedWords.beastNames.tarrasque, family: "herd", layer: 2, scale: 1, model: "tarrasque" },
  wraith: { name: sharedWords.beastNames.wraith, family: "band", layer: 0, scale: 1, model: "wraith" },
  banshee: { name: sharedWords.beastNames.banshee, family: "band", layer: 1, scale: 1, model: "banshee" },
  lich: { name: sharedWords.beastNames.lich, family: "band", layer: 2, scale: 1, model: "lich" },
  troll: { name: sharedWords.beastNames.troll, family: "camp", layer: 0, scale: 0.85, model: "troll" },
  golem: { name: sharedWords.beastNames.golem, family: "camp", layer: 1, scale: 0.85, model: "golem" },
  ettin: { name: sharedWords.beastNames.ettin, family: "camp", layer: 2, scale: 0.85, model: "ettin" },
  fairy: { name: sharedWords.beastNames.fairy, family: "rift", layer: 0, scale: 0.75, model: "dark-fey" },
  kappa: { name: sharedWords.beastNames.kappa, family: "rift", layer: 1, scale: 0.75, model: "kappa" },
  kitsune: { name: sharedWords.beastNames.kitsune, family: "rift", layer: 2, scale: 0.75, model: "kitsune" },
  wyvern: { name: sharedWords.beastNames.wyvern, family: "ruin", layer: 0, scale: 1.35, model: "wyvern" },
  ammit: { name: sharedWords.beastNames.ammit, family: "ruin", layer: 1, scale: 1.2, model: "ammit" },
  minotaur: { name: sharedWords.beastNames.minotaur, family: "ruin", layer: 2, scale: 1.2, model: "minotaur" },
} as const satisfies Record<string, BeastRow>;

export const DEEP_BEASTS = {
  foundation: { name: sharedWords.deepBeastNames.foundation, scale: 1.3, model: "colossus" },
  core: { name: sharedWords.deepBeastNames.core, scale: 1.4, model: "warlock" },
  mine: { name: sharedWords.deepBeastNames.mine, scale: 1.1, model: "balrog" },
  altar: { name: sharedWords.deepBeastNames.altar, scale: 1.2, model: "basilisk" },
} as const satisfies Record<(typeof deepSites)[number]["key"], DeepBeastRow>;

const DEEPLESS_FOURTH_LAYER = 3;
export const DEEPLESS_FOURTH_LAYER_BEASTS = {
  herd: { ...BEASTS.cyclops, layer: 3 },
  band: { ...BEASTS.wraith, layer: 3 },
  camp: { ...BEASTS.troll, layer: 3 },
  rift: { ...BEASTS.fairy, name: sharedWords.beastNames.darkFey, layer: 3 },
  ruin: { ...BEASTS.hydra, family: "ruin", layer: 3, scale: 1.2 },
} as const satisfies Record<BeastFamily, BeastRow>;

export const beastModel = (beast: BeastLook): BeastModel => beast.model;

export const beastOfModel = (model: BeastModel) =>
  [...Object.values<DeepBeastRow>(BEASTS), ...Object.values<DeepBeastRow>(DEEP_BEASTS)].find(
    (beast) => beast.model === model,
  )!;

export const beastOf = (family: BeastFamily, layer: number): BeastRow => {
  const beast = Object.values<BeastRow>(BEASTS).find((each) => each.family === family && each.layer === layer);
  if (!beast) throw new Error(`No ${family} beast on layer ${layer}`);
  return beast;
};

export const siteBeastOf = (family: BeastFamily, depth: number, gameHasDeep: boolean): BeastRow =>
  !gameHasDeep && depth === DEEPLESS_FOURTH_LAYER ? DEEPLESS_FOURTH_LAYER_BEASTS[family] : beastOf(family, depth);

export const beastsOfFamily = (family: BeastFamily): BeastRow[] =>
  Object.values<BeastRow>(BEASTS)
    .filter((beast) => beast.family === family)
    .sort((a, b) => a.layer - b.layer);

/** Frontier creatures are the encounter itself; a rift or ruin retains its landmark name. */
export const frontierSiteName = (type: StructureType, beast?: { name: string }): string =>
  (type === StructureType.Camp || type === StructureType.Beasts) && beast ? beast.name : structureName(type);

export const guardedSiteKind = (type: StructureType, beast?: { name: string }): string =>
  beast && (type === StructureType.Rift || type === StructureType.Ruin)
    ? `${beast.name} ${structureName(type)}`
    : frontierSiteName(type, beast);

export const questObjective = (quest: QuestLine): string => `${quest.verb} ${quest.unit.other}`;

export const questLine = (quest: QuestLine, target: number): string =>
  `${quest.verb} ${formatCount(target, quest.unit)}`;
