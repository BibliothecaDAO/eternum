import { SEAL_PRICE_CENTS } from "@bibliothecadao/types";
import { nativeFragmentConstants } from "../../../../../contracts/l3/world-native/schema/balance.gen";
import { nativeFactModels, type NativeRows } from "../../../../../contracts/l3/world-native/schema/client.gen";

const DAY_SECONDS = 86_400;

export type ShopItemKind = NativeRows["AccountItem"]["item_kind"];
export type ShopPackId = NativeRows["PackClaimed"]["pack_id"];

export const SHOP_ITEM_KINDS = nativeFactModels.AccountItem.fields.item_kind.enum as readonly ShopItemKind[];
export const SHOP_PACK_IDS = nativeFactModels.PackClaimed.fields.pack_id.enum as readonly ShopPackId[];

export { SEAL_PRICE_CENTS };

export const SHOP_ITEM_PRICE = {
  StaminaRefill: nativeFragmentConstants.ITEM_PRICE_STAMINA_REFILL,
  OathReroll: nativeFragmentConstants.ITEM_PRICE_OATH_REROLL,
  FillRelics: nativeFragmentConstants.ITEM_PRICE_FILL_RELICS,
} as const satisfies Record<ShopItemKind, number>;

const STAMINA_REFILL_PERCENTS: readonly number[] = nativeFragmentConstants.STAMINA_REFILL_PERCENTS;

export const staminaRefillPercent = (used: number): number => STAMINA_REFILL_PERCENTS[used] ?? 0;

export const SHOP_PACK_PRICE_CENTS = {
  Welcome: nativeFragmentConstants.PACK_PRICE_WELCOME,
  Expedition: nativeFragmentConstants.PACK_PRICE_EXPEDITION,
  Refills10: nativeFragmentConstants.PACK_PRICE_REFILLS_10,
  Rerolls10: nativeFragmentConstants.PACK_PRICE_REROLLS_10,
  FillRelics10: nativeFragmentConstants.PACK_PRICE_FILL_RELICS_10,
} as const satisfies Record<ShopPackId, number>;

export const directShopTargetCents = (
  target: { readonly kind: "seal" } | { readonly kind: "pack"; readonly packId: ShopPackId },
): number => (target.kind === "seal" ? SEAL_PRICE_CENTS : SHOP_PACK_PRICE_CENTS[target.packId]);

export const isCardPayable = (target: { readonly gift?: boolean } | undefined): boolean => target?.gift !== true;

interface ShopPackContents {
  readonly onceOnly: boolean;
  readonly fragments: number;
  readonly boostDays: number;
  readonly dailyDripFragments: number;
  readonly items: readonly { readonly kind: ShopItemKind; readonly count: number }[];
}

export const SHOP_PACK_CONTENTS = {
  Welcome: {
    onceOnly: true,
    fragments: nativeFragmentConstants.WELCOME_PACK_FRAGMENTS,
    boostDays: Math.round(nativeFragmentConstants.WELCOME_PACK_BOOST_SECONDS / DAY_SECONDS),
    dailyDripFragments: nativeFragmentConstants.WELCOME_PACK_DAILY_QUEST_FRAGMENTS,
    items: [
      { kind: "StaminaRefill", count: nativeFragmentConstants.WELCOME_PACK_REFILLS },
      { kind: "OathReroll", count: nativeFragmentConstants.WELCOME_PACK_REROLLS },
    ],
  },
  Expedition: {
    onceOnly: false,
    fragments: 0,
    boostDays: 0,
    dailyDripFragments: 0,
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
    dailyDripFragments: 0,
    items: [{ kind: "StaminaRefill", count: nativeFragmentConstants.REFILL_PACK_QTY }],
  },
  Rerolls10: {
    onceOnly: false,
    fragments: 0,
    boostDays: 0,
    dailyDripFragments: 0,
    items: [{ kind: "OathReroll", count: nativeFragmentConstants.REROLL_PACK_QTY }],
  },
  FillRelics10: {
    onceOnly: false,
    fragments: 0,
    boostDays: 0,
    dailyDripFragments: 0,
    items: [{ kind: "FillRelics", count: nativeFragmentConstants.FILL_RELICS_PACK_QTY }],
  },
} as const satisfies Record<ShopPackId, ShopPackContents>;

export const isOnceOnlyShopPack = (packId: ShopPackId): boolean => SHOP_PACK_CONTENTS[packId].onceOnly;

export const ONCE_ONLY_SHOP_PACKS: readonly ShopPackId[] = SHOP_PACK_IDS.filter(isOnceOnlyShopPack);
