import { configManager } from "@bibliothecadao/eternum";
import {
  currentSeasonIn,
  nativeFragmentConstants,
  shopItemKindsFor,
  SHOP_PACKS,
  type NativeFactStore,
  type ShopItemKind,
  type PackForSale,
} from "@bibliothecadao/eternum/game-client";
import { ASPECT_KNIGHT_SKINS, sharedWords, formatExact } from "@bibliothecadao/types";

import { useGame } from "@/hooks/context/game-context";
import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { useCallback } from "react";
import { readSealHolder } from "@/hooks/use-seal-holder";
import { shopItemMeaning, troopSkinMeaning } from "@/ui/design-system/domain-icon-meaning";
import type { IconMeaning } from "@/ui/design-system/icon";
import { words } from "@/ui/design-system/kit/words";

export const shopItemKindsIn = (store: Pick<NativeFactStore, "get">, gameId: number): readonly ShopItemKind[] =>
  shopItemKindsFor(currentSeasonIn(store), gameId);

export const ACCOUNT_ITEM_MODELS = ["AccountItem", "CurrentSeason", "GameRelease"] as const;

export interface OfferItem {
  readonly icon: IconMeaning;
  readonly figure: string;
  readonly label: string;
  readonly line: string;
}

type ShopPurchase = { readonly kind: "seal" } | { readonly kind: "pack"; readonly packId: PackForSale };

const benefitItem = (icon: IconMeaning, figure: string, label: string): OfferItem => ({
  icon,
  figure,
  label,
  line: words.shop.benefit(figure, label),
});

const benefitItems = (questBonusPercent: number | null, dailyFragments: number, days: number | null): OfferItem[] => [
  ...(questBonusPercent !== null && questBonusPercent > 0
    ? [benefitItem("reward", `+${formatExact(questBonusPercent)}%`, words.shop.questBonus(days))]
    : []),
  ...(dailyFragments > 0
    ? [benefitItem("fragment", `+${formatExact(dailyFragments)}`, words.shop.questFragments(days))]
    : []),
];

const packItems = (packId: PackForSale, questBonusPercent: number | null): readonly OfferItem[] => {
  const content = SHOP_PACKS[packId];
  const days = content.questBoostDays;
  return [
    ...(content.fragments > 0 ? [fragmentsItem(content.fragments)] : []),
    ...content.items.map(({ kind, count }) => ({
      icon: shopItemMeaning(kind),
      figure: words.shop.packCount(count),
      label: words.shop.items[kind].name,
      line: words.shop.itemCount(kind, count),
    })),
    ...(days > 0
      ? benefitItems(questBonusPercent, nativeFragmentConstants.WELCOME_PACK_DAILY_QUEST_FRAGMENTS, days)
      : []),
  ];
};

const KNIGHT_SKINS = Object.values(ASPECT_KNIGHT_SKINS);

const knightSkinsItem: OfferItem = benefitItem(
  troopSkinMeaning(KNIGHT_SKINS[0]!),
  words.armySkins.sealSkins(KNIGHT_SKINS.length),
  words.armySkins.sealSkinsLine,
);

const sealItems = (questBonusPercent: number | null): readonly OfferItem[] => [
  knightSkinsItem,
  ...benefitItems(questBonusPercent, nativeFragmentConstants.SEAL_DAILY_QUEST_FRAGMENTS, null),
];

export const fragmentsItem = (fragments: number): OfferItem => ({
  icon: "fragment",
  figure: `+${formatExact(fragments)}`,
  label: sharedWords.fragments.other,
  line: words.fragmentsPage.pack(fragments),
});

export const purchaseItems = (purchase: ShopPurchase, questBonusPercent: number | null): readonly OfferItem[] =>
  purchase.kind === "seal" ? sealItems(questBonusPercent) : packItems(purchase.packId, questBonusPercent);

export const packHoldsSeveralKinds = (packId: PackForSale): boolean =>
  SHOP_PACKS[packId].items.length + (SHOP_PACKS[packId].fragments > 0 ? 1 : 0) > 1;

export const packContents = (packId: PackForSale): readonly { kind: ShopItemKind; count: number }[] =>
  SHOP_PACKS[packId].items;

const readAccountItemCount = (
  store: Pick<NativeFactStore, "get">,
  gameId: number,
  account: bigint,
  kind: ShopItemKind,
): number => store.get("AccountItem", { game_id: gameId, account, item_kind: kind })?.count ?? 0;

export const readAccountItems = (
  store: Pick<NativeFactStore, "get">,
  gameId: number,
  account: bigint,
): Record<ShopItemKind, number> => ({
  StaminaRefill: readAccountItemCount(store, gameId, account, "StaminaRefill"),
  OathReroll: readAccountItemCount(store, gameId, account, "OathReroll"),
  FillRelics: readAccountItemCount(store, gameId, account, "FillRelics"),
  Sword: readAccountItemCount(store, gameId, account, "Sword"),
  Shield: readAccountItemCount(store, gameId, account, "Shield"),
});

export interface RealmBag {
  readonly items: readonly { readonly kind: ShopItemKind; readonly count: number }[];
  readonly sealed: boolean;
}

export const readRealmBag = (store: NativeFactStore, gameId: number, account: bigint): RealmBag => {
  const held = readAccountItems(store, gameId, account);
  return {
    items: shopItemKindsIn(store, gameId).map((kind) => ({ kind, count: held[kind] })),
    sealed: readSealHolder(store, gameId, account),
  };
};

export const readPackClaimed = (
  store: Pick<NativeFactStore, "get">,
  gameId: number,
  account: bigint,
  packId: PackForSale,
): boolean => store.get("PackClaimed", { game_id: gameId, account, pack_id: packId })?.claimed === true;

export const readGiftSealPurchaseCount = (
  store: Pick<NativeFactStore, "rows">,
  gameId: number,
  buyer: bigint,
): number => {
  let count = 0;
  for (const row of store.rows("GiftSealPurchase")) {
    if (row.game_id === gameId && row.buyer === buyer) count += 1;
  }
  return count;
};

export const useAccountItemCount = (kind: ShopItemKind): number | undefined => {
  const address = useGame().account?.account?.address;
  const select = useCallback(
    (store: NativeFactStore) =>
      address ? readAccountItemCount(store, configManager.getActiveGameId(), BigInt(address), kind) : undefined,
    [address, kind],
  );
  return useNativeSelection(ACCOUNT_ITEM_MODELS, select);
};
