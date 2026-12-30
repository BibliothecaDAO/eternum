import { armyFaceMeaning } from "./army-face";
import { homeIcon, homeKind, realmSkinPainting, type HomePaintingKind } from "./home-icons";
import {
  ARMY_RELIC_KINDS,
  BuildingType,
  type DeepSiteFamily,
  deepSites,
  getProducedResource,
  STORE_PRODUCTS,
  bundleForFragments,
  StructureType,
  TroopTier,
  TroopType,
  type ArmyRelicKind,
  type AspectId,
  type GameModeName,
  type PetModel,
  type StragglerModel,
  type Troops,
  type TroopSkin,
} from "@bibliothecadao/types";
import {
  frontierBeast,
  homeTroopSkin,
  type HomeTroops,
  isGuardedSite,
  nativeGameModeOfFamily,
  readFrontierBeast,
  realmAspect,
  type ArchivedStoryVariant,
  type FrontierSpecies,
} from "@bibliothecadao/eternum";
import {
  safeInteger,
  type NativeFactStore,
  type ShopItemKind,
  type PackForSale,
} from "@bibliothecadao/eternum/game-client";
import { type NativeRows, type NativeStoryVariant } from "../../../../../contracts/l3/world-native/schema/client.gen";
import { iconDefinition, iconUrl, resourceMeaning, type IconMeaning } from "./icon-meaning";
import relicMeanings from "../../../asset-sources/facets/relic-meanings.json";

const archivedStoryMeanings = {
  FaithPointsClaimedStory: "shrine",
  FaithPledged: "shrine",
  FaithRemoved: "shrine",
  TradeCreated: "trade",
  TradeAccepted: "trade",
  TradeCancelled: "trade",
  BankSwap: "swap",
  BankLiquidity: "bank",
  TierBought: "research",
  SkillPointSpent: "research",
} satisfies Record<ArchivedStoryVariant, IconMeaning>;

/** Every story the game can emit (the schema's story variants, a fight and a raid), by the act it tells. */
const storyMeanings = {
  ...archivedStoryMeanings,
  BattleEvent: "attack",
  RaidEvent: "raid",
  StructureLevelUpStory: "upgrade",
  RealmCreatedStory: "realm",
  StructureCapturedStory: "flag",
  GuardAddStory: "defend",
  GuardDeleteStory: "defend",
  ResourceBurnStory: "flame",
  ResourceTransferStory: "transfer",
  ResourceReceiveArrivalStory: "transfer",
  ProductionStory: "produce",
  BuildingPlacementStory: "build",
  BuildingPaymentStory: "build",
  ExplorationReward: "explore",
  SpireDiscovered: "spire",
  PetFreed: "pasture",
  SitePayout: "flag",
  BlitzFinalized: "victory",
  ExplorerCreateStory: "deploy",
  ExplorerAddStory: "deploy",
  ExplorerDeleteStory: "military",
  TroopsTransferred: "military",
  LordsWithdrawn: "lords",
  SiteUsed: "claim",
  RelicCollected: "ruin",
  GiftSealBought: "final-seal",
} satisfies Record<NativeStoryVariant | "BattleEvent" | "RaidEvent" | keyof typeof archivedStoryMeanings, IconMeaning>;

/** A story's painting, by its kind: the one table every Feed, Events and Log row reads. */
export function storyMeaning(story: string): IconMeaning {
  if (!Object.hasOwn(storyMeanings, story)) throw new Error(`Unknown story icon: ${story}`);
  return storyMeanings[story as keyof typeof storyMeanings];
}

const structureMeanings = {
  [StructureType.Realm]: "realm",
  [StructureType.Village]: "village",
  [StructureType.Camp]: "camp",
  [StructureType.Mine]: "mine",
  [StructureType.Hyperstructure]: "hyperstructure",
  [StructureType.Bank]: "bank",
  [StructureType.Rift]: "rift",
  [StructureType.Ruin]: "ruin",
  [StructureType.Beasts]: "beasts",
  [StructureType.DeepSite]: "deep-crystal",
  [StructureType.VeilBoss]: "beasts",
  [StructureType.DeepShadow]: "beasts",
} satisfies Record<StructureType, IconMeaning>;
export const DEEP_SITE_MEANINGS = {
  foundation: "hyperstructure",
  core: "essence",
  mine: "pickaxe",
  altar: "flame",
} as const satisfies Record<DeepSiteFamily, IconMeaning>;

export function deepSiteMeaning(kind: number): IconMeaning {
  const site = deepSites.find(({ id }) => id === kind);
  if (!site) throw new Error(`Unknown Deep site kind ${kind}`);
  return DEEP_SITE_MEANINGS[site.family];
}

export function structureMeaning(category: StructureType, mode?: GameModeName, guard?: FrontierSpecies): IconMeaning {
  if (mode === "frontier") {
    if (guard) return beastMeaning(guard);
    if (category === StructureType.Camp) return beastMeaning(frontierBeast(0, "camp").beast);
    if (category === StructureType.Rift) return beastMeaning(frontierBeast(0, "rift").beast);
  }
  return structureMeanings[category];
}

export function readStructureMeaning(
  store: Pick<NativeFactStore, "get" | "require">,
  structure: NativeRows["Structure"],
): IconMeaning {
  const category = structure.base.category;
  if (category === StructureType.Realm) return homeIcon(realmSkinPainting(store, structure), structure.base.level);
  if (category === StructureType.DeepSite)
    return deepSiteMeaning(
      store.require("DeepSite", { game_id: structure.game_id, entity_id: structure.entity_id }).kind,
    );
  if (!isGuardedSite(category)) return structureMeaning(category);
  const mode = nativeGameModeOfFamily(store.require("GameRegistry", { game_id: structure.game_id }).family);
  const guard =
    mode === "frontier"
      ? readFrontierBeast(store, structure.game_id, safeInteger(structure.entity_id))?.beast
      : undefined;
  return structureMeaning(category, mode, guard);
}

export function mineMeaning(kind: number): IconMeaning {
  if (kind === 1) return "rift";
  if (kind === 2) return "mine";
  throw new Error(`Unknown mine icon: ${kind}`);
}
export function realmMeaning(
  level: number,
  hasWonder = false,
  painting?: HomePaintingKind,
  aspect: AspectId | null = null,
): IconMeaning {
  return homeIcon(painting ?? homeKind(hasWonder, aspect), level);
}

export function realmMarkerMeaning(
  level: number,
  hasWonder = false,
  painting?: HomePaintingKind,
  aspect: AspectId | null = null,
): IconMeaning {
  const kind = painting ?? homeKind(hasWonder, aspect);
  if (kind !== "realm") return homeIcon(kind, level);
  return `map-${realmMeaning(level)}` as IconMeaning;
}

const BUILDING_PAINTINGS: Partial<Record<BuildingType, IconMeaning>> = {
  [BuildingType.ResourceWheat]: "farm",
  [BuildingType.ResourceLabor]: "workshop",
  [BuildingType.WorkersHut]: "workers-hut",
  [BuildingType.Storehouse]: "storehouse",
  [BuildingType.RationsDepot]: "rations",
  [BuildingType.SupplyYard]: "supply-yard",
  [BuildingType.ScoutsLodge]: "scout-lodge",
  [BuildingType.ConscriptionCamp]: "camp",
  [BuildingType.LaborStore]: "labor-store",
  [BuildingType.WheatStore]: "wheat-store",
  [BuildingType.TroopStore]: "troop-store",
  [BuildingType.Pond]: "pond",
  [BuildingType.Garden]: "garden",
  [BuildingType.Meadow]: "meadow",
  [BuildingType.Orchard]: "orchard",
  [BuildingType.Grove]: "grove",
  [BuildingType.Pasture]: "pasture",
  [BuildingType.DonkeyStable]: "donkey-stable",
  [BuildingType.Armory]: "armory",
  [BuildingType.Tavern]: "tavern",
};

const FRONTIER_BUILDING_PAINTINGS: Partial<Record<BuildingType, IconMeaning>> = {
  [BuildingType.ResourceKnightT1]: "barracks",
  [BuildingType.ResourceArcherT1]: "range",
};

export function buildingMeaning(building: BuildingType, frontier = false): IconMeaning {
  const own = (frontier ? FRONTIER_BUILDING_PAINTINGS[building] : undefined) ?? BUILDING_PAINTINGS[building];
  if (own) return own;
  const made = getProducedResource(building);
  if (made === undefined) throw new Error(`Building ${building} has no painting`);
  return resourceMeaning(made);
}

export type RelicKind = ArmyRelicKind;

export const RELIC_KINDS = ARMY_RELIC_KINDS;

const RELIC_MEANINGS = relicMeanings satisfies Record<RelicKind, string>;

export function relicMeaning(kind: RelicKind): IconMeaning {
  const meaning = RELIC_MEANINGS[kind] as IconMeaning;
  iconDefinition(meaning);
  return meaning;
}

/** Species identity selects the painting, independent of combat tier and remaining strength. */
export const petPortrait = (model: PetModel) => `/images/pets/${model}.webp`;

export function beastMeaning(species: FrontierSpecies): IconMeaning {
  return isStraggler(species) ? STRAGGLER_MEANINGS[species] : `beast-${species}`;
}

const TROOP_TYPE_MEANINGS = {
  [TroopType.Knight]: "knight-t1",
  [TroopType.Archer]: "archer-t1",
  [TroopType.Paladin]: "paladin-t1",
} as const satisfies Record<TroopType, IconMeaning>;

const STRAGGLER_MEANINGS = {
  scout: TROOP_TYPE_MEANINGS[TroopType.Paladin],
  knight: TROOP_TYPE_MEANINGS[TroopType.Knight],
  archer: TROOP_TYPE_MEANINGS[TroopType.Archer],
} as const satisfies Record<StragglerModel, IconMeaning>;

const isStraggler = (species: FrontierSpecies): species is StragglerModel => Object.hasOwn(STRAGGLER_MEANINGS, species);

export function troopTypeMeaning(type: TroopType): IconMeaning {
  const meaning = TROOP_TYPE_MEANINGS[type];
  iconDefinition(meaning);
  return meaning;
}

export function troopMeaning(troops: { category: string; tier: string }): IconMeaning {
  const name = `${troops.category.toLowerCase()}-${troops.tier.toLowerCase()}` as IconMeaning;
  if (!/^(knight|archer|paladin)-t[123]$/.test(name)) throw new Error(`Unknown troop icon: ${name}`);
  iconDefinition(name);
  return name;
}

export function troopSkinMeaning({ paint }: Pick<TroopSkin, "paint">): IconMeaning {
  const meaning = `troop-skin-${paint}` as IconMeaning;
  iconDefinition(meaning);
  return meaning;
}

export const TROOP_MEANING_MODELS = ["Structure", "HomeAspect", "AccountSkin"] as const;

export function readTroopMeaning(
  store: Pick<NativeFactStore, "get">,
  { game_id, home, troops }: Pick<HomeTroops, "game_id" | "home"> & { troops: Pick<Troops, "category" | "tier"> },
): IconMeaning {
  if (troops.tier !== TroopTier.T1) return troopMeaning(troops);
  const realm = store.get("Structure", { game_id, entity_id: home });
  return armyFaceMeaning({
    troop: troops.category,
    order: realm?.metadata.order || null,
    aspect: realm ? realmAspect(store, realm) : null,
    skin: homeTroopSkin(store, { game_id, home, troop: troops.category }),
  });
}

/** Reward rank bands use the approved sealed/opened chest family, never the world's crate. */
export function rewardChestMeaning(band?: number, opened = false): IconMeaning {
  if (band === undefined) return "reward-chest";
  if (!Number.isInteger(band) || band < 0 || band > 4) throw new Error(`Unknown reward chest band: ${band}`);
  return `reward-chest-${band}${opened ? "-opened" : ""}` as IconMeaning;
}

const SHOP_ITEM_MEANINGS = {
  StaminaRefill: "item-stamina-refill",
  OathReroll: "item-oath-reroll",
  FillRelics: "item-fill-relics",
  Sword: "item-sword",
  Shield: "item-shield",
} as const satisfies Record<ShopItemKind, IconMeaning>;

export function shopItemMeaning(kind: ShopItemKind): IconMeaning {
  const meaning = SHOP_ITEM_MEANINGS[kind];
  iconDefinition(meaning);
  return meaning;
}

const SHOP_PACK_MEANINGS = {
  Welcome: "pack-welcome",
  Expedition: "pack-expedition",
  Refills10: "pack-refills-10",
  Rerolls10: "pack-rerolls-10",
  FillRelics10: "pack-fill-relics-10",
  SwordsShields5: "pack-swords-shields-5",
  City: "realm-1",
  Kingdom: "realm-2",
  Empire: "realm-3",
  Boss: "pack-boss",
  Boon: "pack-boon",
} as const satisfies Record<PackForSale, IconMeaning>;

export function shopPackMeaning(packId: PackForSale): IconMeaning {
  const meaning = SHOP_PACK_MEANINGS[packId];
  iconDefinition(meaning);
  return meaning;
}

const SHOP_PACK_ART = {
  Welcome: "/images/shop/pack-welcome.webp",
  Expedition: "/images/shop/pack-expedition.webp",
  Refills10: "/images/shop/pack-refills-10.webp",
  Rerolls10: "/images/shop/pack-rerolls-10.webp",
  FillRelics10: "/images/shop/pack-fill-relics-10.webp",
  SwordsShields5: iconUrl(SHOP_PACK_MEANINGS.SwordsShields5, 256),
  City: iconUrl(SHOP_PACK_MEANINGS.City, 256),
  Kingdom: iconUrl(SHOP_PACK_MEANINGS.Kingdom, 256),
  Empire: iconUrl(SHOP_PACK_MEANINGS.Empire, 256),
  Boss: iconUrl(SHOP_PACK_MEANINGS.Boss, 256),
  Boon: iconUrl(SHOP_PACK_MEANINGS.Boon, 256),
} as const satisfies Record<PackForSale, string>;

export const shopPackArt = (packId: PackForSale): string => SHOP_PACK_ART[packId];

export const SEAL_ART_URL = "/images/shop/seal.webp";
export const STARKNET_BUNKER_ICON = "starknet-realm-3" satisfies IconMeaning;

const FRAGMENT_BUNDLE_ART = {
  "fragments-100": "/images/shop/fragments-100.webp",
  "fragments-500": "/images/shop/fragments-500.webp",
  "fragments-1000": "/images/shop/fragments-1000.webp",
} as const satisfies Record<keyof typeof STORE_PRODUCTS, string>;

export const fragmentBundleArt = (product: keyof typeof STORE_PRODUCTS): string => FRAGMENT_BUNDLE_ART[product];

const STORE_PRODUCT_KEYS = Object.keys(STORE_PRODUCTS) as (keyof typeof STORE_PRODUCTS)[];

export const fragmentsArt = (fragments: number): string => {
  const bundle = bundleForFragments(fragments);
  return FRAGMENT_BUNDLE_ART[STORE_PRODUCT_KEYS.find((product) => STORE_PRODUCTS[product] === bundle)!];
};
