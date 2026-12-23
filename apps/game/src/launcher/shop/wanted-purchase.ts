import {
  type PackForSale,
  isPackForSale,
  SHOP_ITEM_KINDS,
  SHOP_PACKS,
  type ShopItemKind,
} from "@bibliothecadao/eternum/game-client";
import { STORE_PRODUCTS } from "@bibliothecadao/types";
import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import type { ShopOrder } from "@/shell/shop/fragments-route";

export type WantedPurchase =
  | { readonly kind: "seal" | "code" }
  | { readonly kind: "pack"; readonly packId: PackForSale }
  | { readonly kind: "fragments"; readonly fragments: number }
  | { readonly kind: "item"; readonly item: ShopItemKind };

export const wantedOrder = (order: ShopOrder): WantedPurchase =>
  typeof order === "number" ? { kind: "fragments", fragments: order } : order;

const PARAM = "buy";

const keyOf = (wanted: WantedPurchase): string => {
  switch (wanted.kind) {
    case "pack":
      return `pack-${wanted.packId}`;
    case "fragments":
      return `fragments-${wanted.fragments}`;
    case "item":
      return `item-${wanted.item}`;
    default:
      return wanted.kind;
  }
};

const FOR_SALE: readonly WantedPurchase[] = [
  { kind: "seal" },
  { kind: "code" },
  ...Object.keys(SHOP_PACKS)
    .filter(isPackForSale)
    .map((packId) => ({ kind: "pack" as const, packId })),
  ...Object.values(STORE_PRODUCTS).map(({ fragments }) => ({ kind: "fragments" as const, fragments })),
  ...SHOP_ITEM_KINDS.map((item) => ({ kind: "item" as const, item })),
];
const BY_KEY = new Map(FOR_SALE.map((wanted) => [keyOf(wanted), wanted]));

export const useWantedPurchase = () => {
  const { search } = useLocation();
  const navigate = useNavigate();
  const keep = useCallback(
    (key: string | null) => {
      const params = new URLSearchParams(search);
      if (key === null) params.delete(PARAM);
      else params.set(PARAM, key);
      navigate({ search: params.toString() }, { replace: true });
    },
    [navigate, search],
  );
  return {
    wanted: BY_KEY.get(new URLSearchParams(search).get(PARAM) ?? "") ?? null,
    want: useCallback((wanted: WantedPurchase) => keep(keyOf(wanted)), [keep]),
    forget: useCallback(() => keep(null), [keep]),
  };
};
