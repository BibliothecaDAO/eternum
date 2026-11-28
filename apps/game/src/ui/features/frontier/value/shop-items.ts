import { configManager } from "@bibliothecadao/eternum";
import { nativeFragmentConstants, type NativeFactStore } from "@bibliothecadao/eternum/game-client";

import { useGame } from "@/hooks/context/game-context";
import { useNativeRevision } from "@/hooks/helpers/use-native-facts";
import { SHOP_PACK_IDS, type ShopItemKind, type ShopPackId } from "@/ui/design-system/domain-icon-meaning";
import { SHOP_WORDS } from "@/ui/design-system/kit/words";

const ACCOUNT_ITEM_MODELS = ["AccountItem", "GameRelease"] as const;
const DAY_SECONDS = 86_400;

export const SHOP_ITEM_PRICE = {
  StaminaRefill: nativeFragmentConstants.ITEM_PRICE_STAMINA_REFILL,
  OathReroll: nativeFragmentConstants.ITEM_PRICE_OATH_REROLL,
  FillRelics: nativeFragmentConstants.ITEM_PRICE_FILL_RELICS,
} as const satisfies Record<ShopItemKind, number>;

export const SHOP_PACK_PRICE = {
  Welcome: nativeFragmentConstants.PACK_PRICE_WELCOME,
  Expedition: nativeFragmentConstants.PACK_PRICE_EXPEDITION,
  Refills10: nativeFragmentConstants.PACK_PRICE_REFILLS_10,
  Rerolls10: nativeFragmentConstants.PACK_PRICE_REROLLS_10,
} as const satisfies Record<ShopPackId, number>;

interface ShopPackContents {
  readonly onceOnly: boolean;
  readonly fragments: number;
  readonly boostDays: number;
  readonly items: readonly { readonly kind: ShopItemKind; readonly count: number }[];
}

export const SHOP_PACK_CONTENTS = {
  Welcome: {
    onceOnly: true,
    fragments: nativeFragmentConstants.WELCOME_PACK_FRAGMENTS,
    boostDays: Math.round(nativeFragmentConstants.WELCOME_PACK_BOOST_SECONDS / DAY_SECONDS),
    items: [],
  },
  Expedition: {
    onceOnly: false,
    fragments: 0,
    boostDays: 0,
    items: [
      { kind: "StaminaRefill", count: nativeFragmentConstants.EXPEDITION_PACK_REFILLS },
      { kind: "OathReroll", count: nativeFragmentConstants.EXPEDITION_PACK_REROLLS },
      { kind: "FillRelics", count: nativeFragmentConstants.EXPEDITION_PACK_FILL_RELICS },
    ],
  },
  Refills10: {
    onceOnly: false,
    fragments: 0,
    boostDays: 0,
    items: [{ kind: "StaminaRefill", count: nativeFragmentConstants.REFILL_PACK_QTY }],
  },
  Rerolls10: {
    onceOnly: false,
    fragments: 0,
    boostDays: 0,
    items: [{ kind: "OathReroll", count: nativeFragmentConstants.REROLL_PACK_QTY }],
  },
} as const satisfies Record<ShopPackId, ShopPackContents>;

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
    return SHOP_WORDS.packRefillsDetail(qty, Math.round(SHOP_PACK_PRICE.Refills10 / qty));
  },
  Rerolls10: () => {
    const qty = packItemCount("Rerolls10", "OathReroll");
    return SHOP_WORDS.packRerollsDetail(qty, Math.round(SHOP_PACK_PRICE.Rerolls10 / qty));
  },
} as const satisfies Record<Exclude<ShopPackId, "Welcome">, () => string>;

export const shopPackDetail = (packId: Exclude<ShopPackId, "Welcome">): string => SHOP_PACK_DETAIL[packId]();

const packItemValue = (packId: ShopPackId): number =>
  SHOP_PACK_CONTENTS[packId].items.reduce((sum, { kind, count }) => sum + SHOP_ITEM_PRICE[kind] * count, 0);

export const packSavingsPercent = (packId: ShopPackId): number | null => {
  const retail = packItemValue(packId);
  const price = SHOP_PACK_PRICE[packId];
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
