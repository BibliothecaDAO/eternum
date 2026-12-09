import { STORE_PRODUCTS } from "@bibliothecadao/types";
import { create } from "zustand";

import type { ShopGameRef } from "./fragment-payment";
import type { ShopOrder } from "./fragments-route";

export const DEFAULT_FRAGMENT_BUNDLE = STORE_PRODUCTS["fragments-500"].fragments;
export const SHOP_RETURN = "#shop";

export interface InGameShopCheckoutRequest {
  readonly game: ShopGameRef;
  readonly selection: ShopOrder | null;
  readonly questBonusPercent: number | null;
  readonly nonce: number;
}

interface InGameShopCheckoutStore {
  request: InGameShopCheckoutRequest | null;
  open: (game: ShopGameRef, selection: ShopOrder | null, questBonusPercent: number | null) => void;
  close: () => void;
}

let nextNonce = 1;

export const useInGameShopCheckoutStore = create<InGameShopCheckoutStore>((set) => ({
  request: null,
  open: (game, selection, questBonusPercent) =>
    set({ request: { game, selection, questBonusPercent, nonce: nextNonce++ } }),
  close: () => set({ request: null }),
}));
