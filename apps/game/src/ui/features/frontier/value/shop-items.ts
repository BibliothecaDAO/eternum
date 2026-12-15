import { configManager } from "@bibliothecadao/eternum";
import { GAME_FAMILIES } from "../../../../../../../config/source/common/native-preset-modes";
import {
  nativeFragmentConstants,
  isSeasonItem,
  SHOP_ITEM_KINDS,
  SHOP_PACK_CONTENTS,
  type NativeFactStore,
  type ShopItemKind,
  type ShopPackId,
} from "@bibliothecadao/eternum/game-client";
import { sharedWords, formatExact, RealmLevels } from "@bibliothecadao/types";

import { useGame } from "@/hooks/context/game-context";
import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { useCallback } from "react";
import { readSealHolder } from "@/hooks/use-seal-holder";
import { REALM_SKINS, realmSkinIcon } from "@/three/cosmetics/realm-skins";
import { shopItemMeaning } from "@/ui/design-system/domain-icon-meaning";
import type { IconMeaning } from "@/ui/design-system/icon";
import { words } from "@/ui/design-system/kit/words";

export const currentSeasonIn = (store: Pick<NativeFactStore, "get">): number | null =>
  store.get("CurrentSeason", { family: GAME_FAMILIES.blitz })?.season_game_id ?? null;

export const shopItemKindsIn = (store: Pick<NativeFactStore, "get">, gameId: number): readonly ShopItemKind[] => {
  const season = currentSeasonIn(store);
  return SHOP_ITEM_KINDS.filter((kind) => !isSeasonItem(kind) || season === gameId);
};

export const ACCOUNT_ITEM_MODELS = ["AccountItem", "CurrentSeason", "GameRelease"] as const;

export interface OfferItem {
  readonly icon: IconMeaning;
  readonly figure: string;
  readonly label: string;
  readonly line: string;
}

type ShopPurchase = { readonly kind: "seal" } | { readonly kind: "pack"; readonly packId: ShopPackId };

const SEASON_ONE_REALM_SKINS = REALM_SKINS.filter((skin) => skin.family === "season-1");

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

const packItems = (packId: ShopPackId, questBonusPercent: number | null): readonly OfferItem[] => {
  const content = SHOP_PACK_CONTENTS[packId];
  const days = content.boostDays;
  return [
    ...(content.fragments > 0 ? [fragmentsItem(content.fragments)] : []),
    ...content.items.map(({ kind, count }) => ({
      icon: shopItemMeaning(kind),
      figure: words.shop.packCount(count),
      label: words.shop.items[kind].name,
      line: words.shop.itemCount(kind, count),
    })),
    ...(days > 0 ? benefitItems(questBonusPercent, content.dailyDripFragments, days) : []),
  ];
};

const sealItems = (questBonusPercent: number | null): readonly OfferItem[] => [
  ...benefitItems(questBonusPercent, nativeFragmentConstants.SEAL_DAILY_QUEST_FRAGMENTS, null),
  {
    icon: realmSkinIcon(SEASON_ONE_REALM_SKINS[0]!, RealmLevels.Kingdom),
    figure: formatExact(SEASON_ONE_REALM_SKINS.length),
    label: words.shop.aspectSkins,
    line: words.shop.skinsIncluded(SEASON_ONE_REALM_SKINS.length),
  },
];

export const fragmentsItem = (fragments: number): OfferItem => ({
  icon: "fragment",
  figure: `+${formatExact(fragments)}`,
  label: sharedWords.fragments.other,
  line: words.fragmentsPage.pack(fragments),
});

export const purchaseItems = (purchase: ShopPurchase, questBonusPercent: number | null): readonly OfferItem[] =>
  purchase.kind === "seal" ? sealItems(questBonusPercent) : packItems(purchase.packId, questBonusPercent);

export const packHoldsSeveralKinds = (packId: ShopPackId): boolean =>
  SHOP_PACK_CONTENTS[packId].items.length + (SHOP_PACK_CONTENTS[packId].fragments > 0 ? 1 : 0) > 1;

export const packContents = (packId: ShopPackId): readonly { kind: ShopItemKind; count: number }[] =>
  SHOP_PACK_CONTENTS[packId].items;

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
  packId: ShopPackId,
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
