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
import { onLanguageChange } from "./language";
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
export let REALM_LEVELS: readonly string[] = Object.values(sharedWords.realmLevelNames);
onLanguageChange(() => {
  REALM_LEVELS = Object.values(sharedWords.realmLevelNames);
});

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

export const frontierBuildingForms = (category: BuildingType | number): PluralForms | undefined =>
  (sharedWords.frontierBuildingNames as Partial<Record<number, PluralForms>>)[category];

export const FRONTIER_BUILDING_TYPES: readonly BuildingType[] = Object.values(BuildingType)
  .filter((category): category is BuildingType => typeof category === "number" && category !== BuildingType.None)
  .filter(isOnFrontierBoard)
  .sort((a, b) => buildingOpensAtLevel(a) - buildingOpensAtLevel(b) || a - b);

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
export const beastFamilyName = (family: BeastFamily): string => sharedWords.beastFamilyNames[family];
type BeastLook = { model: BeastModel };
type BeastRow = {
  name: string;
  family: BeastFamily;
  layer: MapLayer;
} & BeastLook;
type DeepBeastRow = { name: string } & BeastLook;

export const BEASTS = {
  cyclops: {
    get name() {
      return sharedWords.beastNames.cyclops;
    },
    family: "herd",
    layer: 0,
    model: "cyclops",
  },
  hydra: {
    get name() {
      return sharedWords.beastNames.hydra;
    },
    family: "herd",
    layer: 1,
    model: "hydra",
  },
  tarrasque: {
    get name() {
      return sharedWords.beastNames.tarrasque;
    },
    family: "herd",
    layer: 2,
    model: "tarrasque",
  },
  wraith: {
    get name() {
      return sharedWords.beastNames.wraith;
    },
    family: "band",
    layer: 0,
    model: "wraith",
  },
  banshee: {
    get name() {
      return sharedWords.beastNames.banshee;
    },
    family: "band",
    layer: 1,
    model: "banshee",
  },
  lich: {
    get name() {
      return sharedWords.beastNames.lich;
    },
    family: "band",
    layer: 2,
    model: "lich",
  },
  troll: {
    get name() {
      return sharedWords.beastNames.troll;
    },
    family: "camp",
    layer: 0,
    model: "troll",
  },
  golem: {
    get name() {
      return sharedWords.beastNames.golem;
    },
    family: "camp",
    layer: 1,
    model: "golem",
  },
  ettin: {
    get name() {
      return sharedWords.beastNames.ettin;
    },
    family: "camp",
    layer: 2,
    model: "ettin",
  },
  fairy: {
    get name() {
      return sharedWords.beastNames.fairy;
    },
    family: "rift",
    layer: 0,
    model: "dark-fey",
  },
  kappa: {
    get name() {
      return sharedWords.beastNames.kappa;
    },
    family: "rift",
    layer: 1,
    model: "kappa",
  },
  kitsune: {
    get name() {
      return sharedWords.beastNames.kitsune;
    },
    family: "rift",
    layer: 2,
    model: "kitsune",
  },
  wyvern: {
    get name() {
      return sharedWords.beastNames.wyvern;
    },
    family: "ruin",
    layer: 0,
    model: "wyvern",
  },
  ammit: {
    get name() {
      return sharedWords.beastNames.ammit;
    },
    family: "ruin",
    layer: 1,
    model: "ammit",
  },
  minotaur: {
    get name() {
      return sharedWords.beastNames.minotaur;
    },
    family: "ruin",
    layer: 2,
    model: "minotaur",
  },
} as const satisfies Record<string, BeastRow>;

export type VeilBossKind = "Hydra" | "Wyvern" | "Ammit" | "Kappa" | "Kitsune" | "Basilisk";
export const VEIL_BOSSES = {
  Hydra: {
    get name() {
      return sharedWords.beastNames.hydra;
    },
    model: "hydra",
    troop: TroopType.Knight,
  },
  Wyvern: {
    get name() {
      return sharedWords.beastNames.wyvern;
    },
    model: "wyvern",
    troop: TroopType.Knight,
  },
  Ammit: {
    get name() {
      return sharedWords.beastNames.ammit;
    },
    model: "ammit",
    troop: TroopType.Knight,
  },
  Kappa: {
    get name() {
      return sharedWords.beastNames.kappa;
    },
    model: "kappa",
    troop: TroopType.Archer,
  },
  Kitsune: {
    get name() {
      return sharedWords.beastNames.kitsune;
    },
    model: "kitsune",
    troop: TroopType.Archer,
  },
  Basilisk: {
    get name() {
      return sharedWords.beastNames.basilisk;
    },
    model: "basilisk",
    troop: TroopType.Archer,
  },
} as const satisfies Record<VeilBossKind, DeepBeastRow & { troop: TroopType }>;

export const DEEP_BEASTS = {
  foundation: {
    get name() {
      return sharedWords.deepBeastNames.foundation;
    },
    model: "colossus",
  },
  core: {
    get name() {
      return sharedWords.deepBeastNames.core;
    },
    model: "warlock",
  },
  mine: {
    get name() {
      return sharedWords.deepBeastNames.mine;
    },
    model: "balrog",
  },
  altar: {
    get name() {
      return sharedWords.deepBeastNames.altar;
    },
    model: "lich",
  },
} as const satisfies Record<DeepSiteFamily, DeepBeastRow>;

const BASILISK = {
  get name() {
    return sharedWords.beastNames.basilisk;
  },
  model: "basilisk",
} as const satisfies DeepBeastRow;

const beastKeys = Object.keys(BEASTS) as (keyof typeof BEASTS)[];
export const PET_KINDS = [
  ...beastKeys.map((key) => ({
    ...BEASTS[key],
    get name() {
      return sharedWords.petNames[key];
    },
  })),
  BASILISK,
] as const;
export type PetModel = (typeof PET_KINDS)[number]["model"];
export const beastOfPetKind = (kind: number) => {
  const beast = PET_KINDS[kind - 1];
  if (!beast) throw new Error(`No pet of kind ${kind}`);
  return beast;
};
export const petKindOf = ({ model }: BeastLook): number => {
  const index = PET_KINDS.findIndex((beast) => beast.model === model);
  if (index < 0) throw new Error(`The beast ${model} hides no pet`);
  return index + 1;
};

export const DEEP_SHADOW = {
  get name() {
    return sharedWords.structureNames[StructureType.DeepShadow].one;
  },
  model: "lich",
} as const satisfies DeepBeastRow;

export type StragglerModel = "scout" | "knight" | "archer";
export const STRAGGLERS = {
  [TroopType.Paladin]: {
    get name() {
      return sharedWords.stragglerNames[TroopType.Paladin].one;
    },
    model: "scout",
  },
  [TroopType.Knight]: {
    get name() {
      return sharedWords.stragglerNames[TroopType.Knight].one;
    },
    model: "knight",
  },
  [TroopType.Archer]: {
    get name() {
      return sharedWords.stragglerNames[TroopType.Archer].one;
    },
    model: "archer",
  },
} as const satisfies Record<TroopType, DeepBeastRow & { model: StragglerModel }>;

function beastAt(beast: BeastRow, layer: MapLayer, family = beast.family): BeastRow {
  return {
    model: beast.model,
    family,
    layer,
    get name() {
      return beast.name;
    },
  };
}

const DEEPLESS_FOURTH_LAYER = 3;
export const DEEPLESS_FOURTH_LAYER_BEASTS = {
  herd: beastAt(BEASTS.cyclops, 3),
  band: beastAt(BEASTS.wraith, 3),
  camp: beastAt(BEASTS.troll, 3),
  rift: {
    model: BEASTS.fairy.model,
    family: BEASTS.fairy.family,
    get name() {
      return sharedWords.beastNames.darkFey;
    },
    layer: 3,
  },
  ruin: beastAt(BEASTS.hydra, 3, "ruin"),
} as const satisfies Record<BeastFamily, BeastRow>;

const SURFACE_RING_BEASTS: Partial<Record<number, Partial<Record<BeastFamily, BeastRow>>>> = {
  2: { camp: beastAt(BEASTS.golem, 0) },
  3: {
    band: beastAt(BEASTS.lich, 0),
    camp: beastAt(BEASTS.minotaur, 0, "camp"),
  },
  4: {
    herd: beastAt(BEASTS.tarrasque, 0),
    band: beastAt(BEASTS.lich, 0),
    camp: beastAt(BEASTS.ettin, 0),
    rift: beastAt(BEASTS.banshee, 0, "rift"),
  },
};

export const beastModel = (beast: BeastLook): BeastModel => beast.model;

const NAMED_BEASTS: readonly DeepBeastRow[] = [
  ...Object.values(BEASTS),
  ...Object.values(DEEP_BEASTS),
  BASILISK,
  ...Object.values(STRAGGLERS),
];
export const BEAST_ROWS: readonly BeastLook[] = [
  ...NAMED_BEASTS,
  ...Object.values(DEEPLESS_FOURTH_LAYER_BEASTS),
  ...Object.values(SURFACE_RING_BEASTS).flatMap((beasts) => Object.values(beasts ?? {})),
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
  { gameHasDeep, ring }: { gameHasDeep: boolean; ring: number },
): BeastRow => {
  if (!gameHasDeep && depth === DEEPLESS_FOURTH_LAYER) return DEEPLESS_FOURTH_LAYER_BEASTS[family];
  return (depth === 0 && SURFACE_RING_BEASTS[ring]?.[family]) || beastOf(family, depth);
};

const STRAGGLER_PETS = {
  [TroopType.Knight]: BEASTS.tarrasque,
  [TroopType.Paladin]: BEASTS.ettin,
  [TroopType.Archer]: BEASTS.banshee,
} as const satisfies Record<TroopType, BeastLook>;
const MAP_RINGS = [1, 2, 3, 4] as const;
const HOLLOW_PET_RINGS = MAP_RINGS.filter((ring) => ring >= 3);
const SURFACE_FAMILIES = ["herd", "band", "camp", "rift"] as const satisfies readonly BeastFamily[];

interface PetHaunt {
  layer: 0 | 1 | 2;
  rings: readonly number[];
}

type SurfaceFamily = (typeof SURFACE_FAMILIES)[number];

export const petHaunts = (
  kind: number,
  discovery: (ring: number) => Record<`${SurfaceFamily}_bps`, number>,
): PetHaunt[] => {
  const { model } = beastOfPetKind(kind);
  const isThisPet = (beast: BeastLook) => beast.model === model;
  const surfaceRings = MAP_RINGS.filter((ring) =>
    SURFACE_FAMILIES.some(
      (family) =>
        discovery(ring)[`${family}_bps`] > 0 && isThisPet(siteBeastOf(family, 0, { gameHasDeep: true, ring })),
    ),
  );
  const haunts: PetHaunt[] = [
    { layer: 0, rings: surfaceRings },
    { layer: 1, rings: Object.values(VEIL_BOSSES).some(isThisPet) ? MAP_RINGS : [] },
    { layer: 2, rings: Object.values(STRAGGLER_PETS).some(isThisPet) ? HOLLOW_PET_RINGS : [] },
  ];
  return haunts.filter(({ rings }) => rings.length > 0);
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
    : structureName(type === StructureType.Camp ? StructureType.Beasts : type);

export const guardedSiteKind = (type: StructureType, beast?: { name: string }): string =>
  beast && (type === StructureType.Rift || type === StructureType.Ruin)
    ? joinWords([beast.name, structureName(type)])
    : frontierSiteName(type, beast);

export const questObjective = (quest: QuestLine): string => joinWords([quest.verb, quest.unit.other]);

export const questLine = (quest: QuestLine, target: number): string =>
  joinWords([quest.verb, formatCount(target, quest.unit)]);
