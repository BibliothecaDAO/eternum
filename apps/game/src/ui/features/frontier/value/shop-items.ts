import { configManager } from "@bibliothecadao/eternum";
import {
  SHOP_ITEM_PRICE,
  SHOP_PACK_CONTENTS,
  SHOP_PACK_IDS,
  SHOP_PACK_PRICE_CENTS,
  type NativeFactStore,
  type ShopItemKind,
  type ShopPackId,
} from "@bibliothecadao/eternum/game-client";
import { FRAGMENT_CENTS } from "@bibliothecadao/types";

import { useGame } from "@/hooks/context/game-context";
import { useNativeRevision } from "@/hooks/helpers/use-native-facts";
import { SHOP_WORDS } from "@/ui/design-system/kit/words";

export const ACCOUNT_ITEM_MODELS = ["AccountItem", "GameRelease"] as const;

export const welcomePackSummary = (questBonusPercent: number | null): string => {
  const content = SHOP_PACK_CONTENTS.Welcome;
  return SHOP_WORDS.welcomeSummary(
    content.fragments,
    packItemCount("Welcome", "StaminaRefill"),
    packItemCount("Welcome", "OathReroll"),
    content.boostDays,
    questBonusPercent,
    content.dailyDripFragments,
  );
};

export const REPEATABLE_SHOP_PACKS: readonly Exclude<ShopPackId, "Welcome">[] = SHOP_PACK_IDS.filter(
  (packId): packId is Exclude<ShopPackId, "Welcome"> => !SHOP_PACK_CONTENTS[packId].onceOnly,
);

const packItemCount = (packId: ShopPackId, kind: ShopItemKind): number =>
  SHOP_PACK_CONTENTS[packId].items.find((entry) => entry.kind === kind)?.count ?? 0;

const SHOP_PACK_DETAIL = {
  Expedition: () =>
    SHOP_WORDS.packExpeditionDetail(
      packItemCount("Expedition", "StaminaRefill"),
      packItemCount("Expedition", "OathReroll"),
      packItemCount("Expedition", "FillRelics"),
    ),
  Refills10: () => {
    const qty = packItemCount("Refills10", "StaminaRefill");
    return SHOP_WORDS.packRefillsDetail(qty, Math.round(SHOP_PACK_PRICE_CENTS.Refills10 / qty));
  },
  Rerolls10: () => {
    const qty = packItemCount("Rerolls10", "OathReroll");
    return SHOP_WORDS.packRerollsDetail(qty, Math.round(SHOP_PACK_PRICE_CENTS.Rerolls10 / qty));
  },
  FillRelics10: () => {
    const qty = packItemCount("FillRelics10", "FillRelics");
    return SHOP_WORDS.packFillRelicsDetail(qty, Math.round(SHOP_PACK_PRICE_CENTS.FillRelics10 / qty));
  },
} as const satisfies Record<Exclude<ShopPackId, "Welcome">, () => string>;

export const shopPackDetail = (packId: Exclude<ShopPackId, "Welcome">): string => SHOP_PACK_DETAIL[packId]();

const packItemValueCents = (packId: ShopPackId): number =>
  (SHOP_PACK_CONTENTS[packId].fragments +
    SHOP_PACK_CONTENTS[packId].items.reduce((sum, { kind, count }) => sum + SHOP_ITEM_PRICE[kind] * count, 0)) *
  FRAGMENT_CENTS;

export const packSavingsPercent = (packId: ShopPackId): number | null => {
  const retail = packItemValueCents(packId);
  const price = SHOP_PACK_PRICE_CENTS[packId];
  if (retail <= price || retail === 0) return null;
  return Math.round(((retail - price) / retail) * 100);
};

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

export const readPackClaimed = (
  store: Pick<NativeFactStore, "get">,
  gameId: number,
  account: bigint,
  packId: ShopPackId,
): boolean => store.get("PackClaimed", { game_id: gameId, account, pack_id: packId })?.claimed === true;

export const readQuestBoostExpiresAt = (store: Pick<NativeFactStore, "get">, gameId: number, account: bigint): number =>
  Number(store.get("QuestBoost", { game_id: gameId, account })?.expires_at ?? 0n);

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

export const useAccountItemCount = (kind: ShopItemKind): number => {
  const { setup, account } = useGame();
  useNativeRevision(ACCOUNT_ITEM_MODELS);
  const address = account?.account?.address;
  if (!setup?.store || !address) return 0;
  return readAccountItemCount(setup.store, configManager.getActiveGameId(), BigInt(address), kind);
};
