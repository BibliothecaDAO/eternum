import { FRAGMENT_CENTS, SEAL_PRICE_CENTS } from "@bibliothecadao/types";
import { nativeFragmentConstants, nativeOffers } from "../../../../../contracts/l3/world-native/schema/balance.gen";
import { nativeFactModels, type NativeRows } from "../../../../../contracts/l3/world-native/schema/client.gen";

export type ShopItemKind = NativeRows["AccountItem"]["item_kind"];
type OfferId = keyof typeof nativeOffers;
export type ShopPackId = {
  [Id in OfferId]: (typeof nativeOffers)[Id]["moment"] extends "always" ? Id : never;
}[OfferId];

export const SHOP_ITEM_KINDS = nativeFactModels.AccountItem.fields.item_kind.enum as readonly ShopItemKind[];
const isOfferId = (id: string): id is OfferId => Object.hasOwn(nativeOffers, id);
export const isShopPackId = (id: unknown): id is ShopPackId =>
  typeof id === "string" && isOfferId(id) && nativeOffers[id].moment === "always";
export const SHOP_PACK_IDS: readonly ShopPackId[] = Object.keys(nativeOffers).filter(isShopPackId);

const isSeasonItem = (kind: ShopItemKind): boolean =>
  ((nativeFragmentConstants.SEASON_ITEM_MASK >> SHOP_ITEM_KINDS.indexOf(kind)) & 1) === 1;

const sellsSeasonItems = (season: number | null, gameId: number | null): boolean =>
  season !== null && season === gameId;

export const shopItemKindsFor = (season: number | null, gameId: number | null): readonly ShopItemKind[] =>
  SHOP_ITEM_KINDS.filter((kind) => !isSeasonItem(kind) || sellsSeasonItems(season, gameId));

export { SEAL_PRICE_CENTS };

export const SHOP_ITEM_PRICE = {
  StaminaRefill: nativeFragmentConstants.ITEM_PRICE_STAMINA_REFILL,
  OathReroll: nativeFragmentConstants.ITEM_PRICE_OATH_REROLL,
  FillRelics: nativeFragmentConstants.ITEM_PRICE_FILL_RELICS,
  Sword: nativeFragmentConstants.ITEM_PRICE_SWORD,
  Shield: nativeFragmentConstants.ITEM_PRICE_SHIELD,
} as const satisfies Record<ShopItemKind, number>;

interface ShopPack {
  readonly repeat: (typeof nativeOffers)[OfferId]["repeat"];
  readonly cents: number;
  readonly fragments: number;
  readonly questBoostDays: number;
  readonly items: readonly { readonly kind: ShopItemKind; readonly count: number }[];
}

export const SHOP_PACKS: Readonly<Record<ShopPackId, ShopPack>> = nativeOffers;

export const directShopTargetCents = (
  target: { readonly kind: "seal" } | { readonly kind: "pack"; readonly packId: ShopPackId },
): number => (target.kind === "seal" ? SEAL_PRICE_CENTS : SHOP_PACKS[target.packId].cents);

export const isOnceOnlyShopPack = (packId: ShopPackId): boolean => SHOP_PACKS[packId].repeat !== "always";

export const ONCE_ONLY_SHOP_PACKS: readonly ShopPackId[] = SHOP_PACK_IDS.filter(isOnceOnlyShopPack);

export const REPEATABLE_SHOP_PACKS: readonly Exclude<ShopPackId, "Welcome">[] = SHOP_PACK_IDS.filter(
  (packId): packId is Exclude<ShopPackId, "Welcome"> => !isOnceOnlyShopPack(packId),
);

const needsSeason = (packId: ShopPackId): boolean => SHOP_PACKS[packId].items.some(({ kind }) => isSeasonItem(kind));

export const shopPacksOffered = (
  season: number | null,
  gameId: number | null,
): readonly Exclude<ShopPackId, "Welcome">[] =>
  REPEATABLE_SHOP_PACKS.filter((packId) => !needsSeason(packId) || sellsSeasonItems(season, gameId));

export const packRetailCents = (packId: ShopPackId): number => {
  const content = SHOP_PACKS[packId];
  const items = content.items.reduce((sum, { kind, count }) => sum + SHOP_ITEM_PRICE[kind] * count, 0);
  return (
    (content.fragments + items + nativeFragmentConstants.WELCOME_PACK_DAILY_QUEST_FRAGMENTS * content.questBoostDays) *
    FRAGMENT_CENTS
  );
};

export const packSavingsPercent = (packId: ShopPackId): number | null => {
  const retail = packRetailCents(packId);
  const price = SHOP_PACKS[packId].cents;
  if (retail <= price || retail === 0) return null;
  return Math.round(((retail - price) / retail) * 100);
};

export const BEST_VALUE_PACK: ShopPackId = shopPacksOffered(null, null).reduce((best, packId) =>
  (packSavingsPercent(packId) ?? 0) > (packSavingsPercent(best) ?? 0) ? packId : best,
);
