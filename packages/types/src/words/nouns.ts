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
import { ResourcesIds } from "../constants/resource-ids";
import { type BlitzBuilding, BuildingType } from "../constants/structures";
import type { GuardSlot } from "../constants/troops";
import { buildingOpensAtLevel, isOnFrontierBoard } from "../constants/realmLevels";
import { StructureType } from "../constants/structure-type";
import type { DeepSiteFamily } from "../constants/deep-sites";
import { troopOfResource, type TroopTier, TroopType } from "../types/common";
import type { QuestLine } from "../constants/quests";
import { formatCount, joinWords, nounFor, type PluralForms } from "./count";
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
export const REALM_LEVELS: readonly string[] = Object.values(sharedWords.realmLevelNames);

/** A realm's rank by its level: "City", never "Level 2". */
export const rankName = (level: number | undefined): string =>
  (level === undefined ? undefined : REALM_LEVELS[level]) ?? sharedWords.unknown;

export const frontierTroopName = (troop: TroopType | string, count?: number): string | undefined => {
  const words = (sharedWords.frontierTroopNames as Record<string, PluralForms>)[troop];
  return words && (count === undefined ? words.other : nounFor(count, words));
};

export const troopName = (troop: TroopType, tier: TroopTier, frontier: boolean, count?: number): string => {
  const words: PluralForms = frontier ? sharedWords.frontierTroopNames[troop] : sharedWords.troop[troop][tier];
  return count === undefined ? words.other : nounFor(count, words);
};

export const resourceName = (id: ResourcesIds | number | undefined, frontier: boolean, count?: number): string => {
  if (id === undefined) return sharedWords.unknown;
  if (id === ResourcesIds.Lords) return sharedWords.lords;
  const troop = troopOfResource(id);
  if (troop) return troopName(troop.troopType, troop.troopTier, frontier, count);
  return (sharedWords.resourceNames as Partial<Record<number, string>>)[id] ?? sharedWords.unknown;
};

const mineForms = (kind: number): PluralForms => {
  const forms = (sharedWords.mineNames as Partial<Record<number, PluralForms>>)[kind];
  if (!forms) throw new Error(`Unknown mine kind ${kind}`);
  return forms;
};

const structureForms = (type: StructureType, mineKind?: number): PluralForms | undefined =>
  type === StructureType.Mine && mineKind !== undefined
    ? mineForms(mineKind)
    : (sharedWords.structureNames as Partial<Record<number, PluralForms>>)[type];

export const structureName = (type: StructureType, mineKind?: number): string => {
  const forms = structureForms(type, mineKind);
  return forms ? (forms.one ?? forms.other) : sharedWords.unknown;
};

export const structurePlural = (type: StructureType, mineKind?: number): string =>
  structureForms(type, mineKind)?.other ?? sharedWords.unknown;

const FRONTIER_NAMED = sharedWords.frontierBuildingNames;

export const frontierBuildingForms = (category: BuildingType | number): PluralForms | undefined =>
  (FRONTIER_NAMED as Partial<Record<number, PluralForms>>)[category];

export const FRONTIER_BUILDING_TYPES: readonly BuildingType[] = Object.values(BuildingType)
  .filter((category): category is BuildingType => typeof category === "number" && category !== BuildingType.None)
  .filter(isOnFrontierBoard)
  .sort((a, b) => buildingOpensAtLevel(a) - buildingOpensAtLevel(b) || a - b);

/** Whether Frontier raises this building. */
export const isFrontierBuilding = (category: number): boolean => FRONTIER_BUILDING_TYPES.includes(category);

export const blitzBuildingsName = (building: BlitzBuilding, count: number): string => {
  const forms = sharedWords.blitzBuildingNames[building];
  return count > 1 ? formatCount(count, forms) : forms.one;
};

export const buildingName = (category: BuildingType | number, frontier: boolean): string =>
  (frontier ? frontierBuildingForms(category)?.one : undefined) ??
  sharedWords.buildingNames[category as BuildingType] ??
  sharedWords.unknown;

/** A guard slot by its wall, never its internal name: "Castle Wall", not "Gamma". */
export const guardSlotName = (slot: GuardSlot): string => sharedWords.guardSlotNames[slot] ?? sharedWords.unknown;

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
  | "minotaur"
  | StragglerModel;
export type BeastFamily = "herd" | "band" | "camp" | "rift" | "ruin";
type BeastLook = { model: BeastModel };
type BeastRow = {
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

export type VeilBossKind = "Hydra" | "Wyvern" | "Ammit" | "Kappa" | "Kitsune" | "Basilisk";
export const VEIL_BOSSES = {
  Hydra: { name: sharedWords.beastNames.hydra, scale: 1.35, model: "hydra" },
  Wyvern: { name: sharedWords.beastNames.wyvern, scale: 1.35, model: "wyvern" },
  Ammit: { name: sharedWords.beastNames.ammit, scale: 1.35, model: "ammit" },
  Kappa: { name: sharedWords.beastNames.kappa, scale: 1.35, model: "kappa" },
  Kitsune: { name: sharedWords.beastNames.kitsune, scale: 1.35, model: "kitsune" },
  Basilisk: { name: sharedWords.beastNames.basilisk, scale: 1.35, model: "basilisk" },
} as const satisfies Record<VeilBossKind, DeepBeastRow>;

export const DEEP_BEASTS = {
  foundation: { name: sharedWords.deepBeastNames.foundation, scale: 1.3, model: "colossus" },
  core: { name: sharedWords.deepBeastNames.core, scale: 1.4, model: "warlock" },
  mine: { name: sharedWords.deepBeastNames.mine, scale: 1.1, model: "balrog" },
  altar: { name: sharedWords.deepBeastNames.altar, scale: 1.2, model: "lich" },
} as const satisfies Record<DeepSiteFamily, DeepBeastRow>;

const BASILISK = {
  name: sharedWords.beastNames.basilisk,
  scale: 1.2,
  model: "basilisk",
} as const satisfies DeepBeastRow;

export const DEEP_SHADOW = {
  name: sharedWords.structureNames[StructureType.DeepShadow].one,
  scale: 2,
  model: "lich",
} as const satisfies DeepBeastRow;

export type StragglerModel = "scout" | "knight" | "archer";
export const STRAGGLERS = {
  [TroopType.Paladin]: { name: sharedWords.stragglerNames[TroopType.Paladin].one, scale: 1, model: "scout" },
  [TroopType.Knight]: { name: sharedWords.stragglerNames[TroopType.Knight].one, scale: 1, model: "knight" },
  [TroopType.Archer]: { name: sharedWords.stragglerNames[TroopType.Archer].one, scale: 1, model: "archer" },
} as const satisfies Record<TroopType, DeepBeastRow & { model: StragglerModel }>;

const DEEPLESS_FOURTH_LAYER = 3;
export const DEEPLESS_FOURTH_LAYER_BEASTS = {
  herd: { ...BEASTS.cyclops, layer: 3 },
  band: { ...BEASTS.wraith, layer: 3 },
  camp: { ...BEASTS.troll, layer: 3 },
  rift: { ...BEASTS.fairy, name: sharedWords.beastNames.darkFey, layer: 3 },
  ruin: { ...BEASTS.hydra, family: "ruin", layer: 3, scale: 1.2 },
} as const satisfies Record<BeastFamily, BeastRow>;

const SURFACE_DARK_BEASTS = {
  herd: { ...BEASTS.tarrasque, layer: 0 },
  camp: { ...BEASTS.ettin, layer: 0 },
  rift: { ...BEASTS.banshee, family: "rift", layer: 0 },
} as const satisfies Partial<Record<BeastFamily, BeastRow>>;

export const beastModel = (beast: BeastLook): BeastModel => beast.model;

const NAMED_BEASTS: readonly DeepBeastRow[] = [
  ...Object.values(BEASTS),
  ...Object.values(DEEP_BEASTS),
  BASILISK,
  ...Object.values(STRAGGLERS),
];
export const BEAST_ROWS: readonly ({ scale: number } & BeastLook)[] = [
  ...NAMED_BEASTS,
  ...Object.values(DEEPLESS_FOURTH_LAYER_BEASTS),
  ...Object.values(SURFACE_DARK_BEASTS),
  DEEP_SHADOW,
];

export const beastOfModel = (model: BeastModel) => NAMED_BEASTS.find((beast) => beast.model === model)!;

export const beastOf = (family: BeastFamily, layer: number): BeastRow => {
  const beast = Object.values<BeastRow>(BEASTS).find((each) => each.family === family && each.layer === layer);
  if (!beast) throw new Error(`No ${family} beast on layer ${layer}`);
  return beast;
};

export const siteBeastOf = (
  family: BeastFamily,
  depth: number,
  { gameHasDeep, inTheDark }: { gameHasDeep: boolean; inTheDark: boolean },
): BeastRow => {
  if (!gameHasDeep && depth === DEEPLESS_FOURTH_LAYER) return DEEPLESS_FOURTH_LAYER_BEASTS[family];
  const darkBeasts: Partial<Record<BeastFamily, BeastRow>> = SURFACE_DARK_BEASTS;
  return (inTheDark && depth === 0 && darkBeasts[family]) || beastOf(family, depth);
};

export const beastsOfFamily = (family: BeastFamily): BeastRow[] =>
  Object.values<BeastRow>(BEASTS)
    .filter((beast) => beast.family === family)
    .sort((a, b) => a.layer - b.layer);

/** Frontier creatures are the encounter itself; a rift or ruin retains its landmark name. */
export const frontierSiteName = (type: StructureType, beast?: { name: string }): string =>
  (type === StructureType.Camp ||
    type === StructureType.Beasts ||
    type === StructureType.VeilBoss ||
    type === StructureType.DeepShadow) &&
  beast
    ? beast.name
    : structureName(type);

export const guardedSiteKind = (type: StructureType, beast?: { name: string }): string =>
  beast && type === StructureType.Ruin
    ? joinWords([beast.name, structureName(type)])
    : beast && type === StructureType.Rift
      ? beast.name
      : frontierSiteName(type, beast);

export const questObjective = (quest: QuestLine): string => joinWords([quest.verb, quest.unit.other]);

export const questLine = (quest: QuestLine, target: number): string =>
  joinWords([quest.verb, formatCount(target, quest.unit)]);
