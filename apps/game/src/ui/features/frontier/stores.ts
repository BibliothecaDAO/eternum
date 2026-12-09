import { troopTypeMeaning } from "@/ui/design-system/domain-icon-meaning";
import { type IconMeaning, resourceMeaning } from "@/ui/design-system/icon-meaning";
import { PRICE_FACES, type PriceKind } from "@/ui/design-system/kit/price-faces";
import { words } from "@/ui/design-system/kit/words";
import { nativeResearchConstants as research } from "@bibliothecadao/eternum/game-client";
import { sharedWords, TroopType, BuildingType, ResourcesIds } from "@bibliothecadao/types";

/** Where a full store is spent: labor on the realm board, wheat and troops by Deploy. */
export type SpentAt = "realm" | "deploy";

type Store = {
  resource: ResourcesIds;
  icon: IconMeaning;
  word: string;
  /** The building that makes it, by its research row (the row's building type, as research.cairo names it). */
  made?: { category: BuildingType; spentAt: SpentAt };
  troop?: TroopType;
};

/**
 * Frontier's stores, in the strip's order: the one table every surface reads (the strip, the realm panel, the store
 * cards, the build sheet and the makers' lines). Each holds a resource, drawn and named as that resource; the
 * three a building makes name its research row and where they are spent when full. Essence has no building and no
 * limit.
 */
export const FRONTIER_STORES = {
  essence: {
    resource: ResourcesIds.Essence,
    icon: resourceMeaning(ResourcesIds.Essence),
    word: words.essence,
  },
  labor: {
    resource: ResourcesIds.Labor,
    icon: resourceMeaning(ResourcesIds.Labor),
    word: words.labor,
    made: { category: research.WORKSHOP, spentAt: "realm" },
  },
  wheat: {
    resource: ResourcesIds.Wheat,
    icon: resourceMeaning(ResourcesIds.Wheat),
    word: words.wheat,
    made: { category: research.FARM, spentAt: "deploy" },
  },
  troops: {
    resource: ResourcesIds.Knight,
    icon: troopTypeMeaning(TroopType.Knight),
    word: sharedWords.frontierTroopNames[TroopType.Knight].other,
    made: { category: research.BARRACKS, spentAt: "deploy" },
    troop: TroopType.Knight,
  },
  archers: {
    resource: ResourcesIds.Archer,
    icon: troopTypeMeaning(TroopType.Archer),
    word: sharedWords.frontierTroopNames[TroopType.Archer].other,
    made: { category: research.RANGE, spentAt: "deploy" },
    troop: TroopType.Archer,
  },
  scouts: {
    resource: ResourcesIds.Paladin,
    icon: troopTypeMeaning(TroopType.Paladin),
    word: sharedWords.frontierTroopNames[TroopType.Paladin].other,
    made: { category: research.SCOUTS_LODGE, spentAt: "deploy" },
    troop: TroopType.Paladin,
  },
} as const satisfies Record<string, Store>;

export type StoreKind = keyof typeof FRONTIER_STORES;
export const STORE_KINDS = Object.keys(FRONTIER_STORES) as StoreKind[];

const isPriceKind = (kind: string): kind is PriceKind => kind in PRICE_FACES;

export const storePriceKind = (resource: number): PriceKind => {
  const kind = STORE_KINDS.find((store) => FRONTIER_STORES[store].resource === resource);
  if (!kind || !isPriceKind(kind)) throw new Error(`A realm price in resource ${resource} has no store`);
  return kind;
};

/** A store a building makes. */
export type MadeStore = {
  [K in StoreKind]: (typeof FRONTIER_STORES)[K] extends { made: object } ? K : never;
}[StoreKind];
export const isTroopStore = (kind: StoreKind): boolean => "troop" in FRONTIER_STORES[kind];
export const FRONTIER_TROOPS: readonly TroopType[] = Object.values(FRONTIER_STORES).flatMap((store) =>
  "troop" in store ? [store.troop] : [],
);

export const isMadeStore = (kind: string): kind is MadeStore =>
  kind in FRONTIER_STORES && "made" in FRONTIER_STORES[kind as StoreKind];
export const MADE_STORES = STORE_KINDS.filter(isMadeStore);

/** What a made store holds. */
export type MadeResource = (typeof FRONTIER_STORES)[MadeStore]["resource"];

/** The building type that makes a store: its research row's. */
export const storeBuilding = (kind: MadeStore): BuildingType => FRONTIER_STORES[kind].made.category;

/** The made store that holds a resource, if one does. */
export const madeStoreOf = (resource: number | undefined): MadeStore | undefined =>
  MADE_STORES.find((kind) => FRONTIER_STORES[kind].resource === resource);

/** The made store that holds a resource a building makes; a resource no Frontier building makes is loud. */
export const madeStore = (resource: MadeResource): MadeStore => {
  const kind = madeStoreOf(resource);
  if (!kind) throw new Error(`No Frontier building makes resource ${resource}`);
  return kind;
};

/** The made store a building type makes, if it makes one. */
export const storeMadeBy = (category: number): MadeStore | undefined =>
  MADE_STORES.find((kind) => storeBuilding(kind) === category);
