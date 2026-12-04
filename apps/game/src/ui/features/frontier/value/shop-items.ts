import { configManager } from "@bibliothecadao/eternum";
import {
  nativeFragmentConstants,
  SHOP_ITEM_KINDS,
  SHOP_ITEM_PRICE,
  SHOP_PACK_CONTENTS,
  SHOP_PACK_IDS,
  SHOP_PACK_PRICE_CENTS,
  type NativeFactStore,
  type ShopItemKind,
  type ShopPackId,
} from "@bibliothecadao/eternum/game-client";
import { FRAGMENT_CENTS, FRAGMENTS, formatExact, RealmLevels } from "@bibliothecadao/types";

import { useGame } from "@/hooks/context/game-context";
import { useNativeRevision } from "@/hooks/helpers/use-native-facts";
import { readSealHolder } from "@/hooks/use-seal-holder";
import { REALM_SKINS, realmSkinIcon } from "@/three/cosmetics/realm-skins";
import { shopItemMeaning } from "@/ui/design-system/domain-icon-meaning";
import type { IconMeaning } from "@/ui/design-system/icon";
import { FRAGMENTS_PAGE_WORDS, SHOP_WORDS } from "@/ui/design-system/kit/words";

export const ACCOUNT_ITEM_MODELS = ["AccountItem", "GameRelease"] as const;

export const REPEATABLE_SHOP_PACKS: readonly Exclude<ShopPackId, "Welcome">[] = SHOP_PACK_IDS.filter(
  (packId): packId is Exclude<ShopPackId, "Welcome"> => !SHOP_PACK_CONTENTS[packId].onceOnly,
);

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
  line: SHOP_WORDS.benefit(figure, label),
});

const benefitItems = (questBonusPercent: number | null, dailyFragments: number, days: number | null): OfferItem[] => [
  ...(questBonusPercent !== null && questBonusPercent > 0
    ? [benefitItem("reward", `+${formatExact(questBonusPercent)}%`, SHOP_WORDS.questBonus(days))]
    : []),
  ...(dailyFragments > 0
    ? [benefitItem("fragment", `+${formatExact(dailyFragments)}`, SHOP_WORDS.questFragments(days))]
    : []),
];

const packItems = (packId: ShopPackId, questBonusPercent: number | null): readonly OfferItem[] => {
  const content = SHOP_PACK_CONTENTS[packId];
  const days = content.boostDays;
  return [
    ...(content.fragments > 0 ? [fragmentsItem(content.fragments)] : []),
    ...content.items.map(({ kind, count }) => ({
      icon: shopItemMeaning(kind),
      figure: SHOP_WORDS.packCount(count),
      label: SHOP_WORDS.items[kind].name,
      line: SHOP_WORDS.itemCount(kind, count),
    })),
    ...(days > 0 ? benefitItems(questBonusPercent, content.dailyDripFragments, days) : []),
  ];
};

const sealItems = (questBonusPercent: number | null): readonly OfferItem[] => [
  ...benefitItems(questBonusPercent, nativeFragmentConstants.SEAL_DAILY_QUEST_FRAGMENTS, null),
  {
    icon: realmSkinIcon(SEASON_ONE_REALM_SKINS[0]!, RealmLevels.Kingdom),
    figure: formatExact(SEASON_ONE_REALM_SKINS.length),
    label: SHOP_WORDS.aspectSkins,
    line: SHOP_WORDS.skinsIncluded(SEASON_ONE_REALM_SKINS.length),
  },
];

export const fragmentsItem = (fragments: number): OfferItem => ({
  icon: "fragment",
  figure: `+${formatExact(fragments)}`,
  label: FRAGMENTS,
  line: FRAGMENTS_PAGE_WORDS.pack(fragments),
});

export const purchaseItems = (purchase: ShopPurchase, questBonusPercent: number | null): readonly OfferItem[] =>
  purchase.kind === "seal" ? sealItems(questBonusPercent) : packItems(purchase.packId, questBonusPercent);

export const packHoldsSeveralKinds = (packId: ShopPackId): boolean =>
  SHOP_PACK_CONTENTS[packId].items.length + (SHOP_PACK_CONTENTS[packId].fragments > 0 ? 1 : 0) > 1;

export const packContents = (packId: ShopPackId): readonly { kind: ShopItemKind; count: number }[] =>
  SHOP_PACK_CONTENTS[packId].items;

export const packRetailCents = (packId: ShopPackId): number => {
  const content = SHOP_PACK_CONTENTS[packId];
  const items = content.items.reduce((sum, { kind, count }) => sum + SHOP_ITEM_PRICE[kind] * count, 0);
  return (content.fragments + items + content.dailyDripFragments * content.boostDays) * FRAGMENT_CENTS;
};

export const packSavingsPercent = (packId: ShopPackId): number | null => {
  const retail = packRetailCents(packId);
  const price = SHOP_PACK_PRICE_CENTS[packId];
  if (retail <= price || retail === 0) return null;
  return Math.round(((retail - price) / retail) * 100);
};

export const BEST_VALUE_PACK: ShopPackId = REPEATABLE_SHOP_PACKS.reduce((best, packId) =>
  (packSavingsPercent(packId) ?? 0) > (packSavingsPercent(best) ?? 0) ? packId : best,
);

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
});

export interface RealmBag {
  readonly items: readonly { readonly kind: ShopItemKind; readonly count: number }[];
  readonly sealed: boolean;
}

export const readRealmBag = (store: NativeFactStore, gameId: number, account: bigint): RealmBag => {
  const held = readAccountItems(store, gameId, account);
  return {
    items: SHOP_ITEM_KINDS.map((kind) => ({ kind, count: held[kind] })),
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
  const { setup, account } = useGame();
  useNativeRevision(ACCOUNT_ITEM_MODELS);
  const address = account?.account?.address;
  if (!setup?.store || !address) return undefined;
  return readAccountItemCount(setup.store, configManager.getActiveGameId(), BigInt(address), kind);
};
