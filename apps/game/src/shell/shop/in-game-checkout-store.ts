import { STORE_PRODUCTS } from "@bibliothecadao/types";
import { create } from "zustand";

import type { ShopGameRef } from "./fragment-payment";
import type { DirectPurchaseTarget } from "./fragments-route";

export const DEFAULT_FRAGMENT_BUNDLE = STORE_PRODUCTS["fragments-500"].fragments;
export const SHOP_RETURN = "#shop";

export type CheckoutSelection =
  | { readonly kind: "fragments"; readonly fragments: number }
  | { readonly kind: "direct"; readonly target: DirectPurchaseTarget };

export interface InGameShopCheckoutRequest {
  readonly game: ShopGameRef;
  readonly selection: CheckoutSelection | null;
  readonly questBonusPercent: number | null;
  readonly nonce: number;
}

interface InGameShopCheckoutStore {
  request: InGameShopCheckoutRequest | null;
  open: (game: ShopGameRef, selection: CheckoutSelection | null, questBonusPercent: number | null) => void;
  close: () => void;
}

let nextNonce = 1;

export const useInGameShopCheckoutStore = create<InGameShopCheckoutStore>((set) => ({
  request: null,
  open: (game, selection, questBonusPercent) =>
    set({ request: { game, selection, questBonusPercent, nonce: nextNonce++ } }),
  close: () => set({ request: null }),
}));
