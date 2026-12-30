import {
  type PackForSale,
  isPackForSale,
  SHOP_ITEM_KINDS,
  SHOP_PACKS,
  type ShopItemKind,
} from "@bibliothecadao/eternum/game-client";
import { STORE_PRODUCTS } from "@bibliothecadao/types";
import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { prefilledCode } from "@/shell/play/seal-code";
import type { ShopOrder } from "@/shell/shop/fragments-route";
import { keepEntryThrough, onceOffClosedSheets } from "@/utils/page-layers";

import type { ShopTab } from "./use-shop-view";

export type WantedPurchase =
  | { readonly kind: "seal" | "code" }
  | { readonly kind: "pack"; readonly packId: PackForSale }
  | { readonly kind: "fragments"; readonly fragments: number }
  | { readonly kind: "item"; readonly item: ShopItemKind };

export const wantedOrder = (order: ShopOrder): WantedPurchase =>
  typeof order === "number" ? { kind: "fragments", fragments: order } : order;

const PARAM = "buy";
const CODE_PARAM = "code";
const ITEMS_SHELF: ShopTab = "fragments";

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

const wantedIn = (search: string): WantedPurchase | null =>
  BY_KEY.get(new URLSearchParams(search).get(PARAM) ?? (prefilledCode(search) === "" ? "" : "code")) ?? null;

export const useWantedPurchase = () => {
  const step = useLocation();
  const navigate = useNavigate();
  const [answeredStep, setAnsweredStep] = useState<string | null>(null);
  const [taken, setTaken] = useState<WantedPurchase | null>(null);
  const inAddress = wantedIn(step.search);
  const wanted = step.key === answeredStep ? null : inAddress;
  const readdress = useCallback(
    (change: (params: URLSearchParams) => void, hash = step.hash) => {
      const params = new URLSearchParams(step.search);
      change(params);
      keepEntryThrough(() => navigate({ search: params.toString(), hash }, { replace: true }));
    },
    [navigate, step],
  );
  useEffect(() => {
    if (step.key !== answeredStep || !inAddress) return;
    let current = true;
    onceOffClosedSheets(() => {
      if (!current) return;
      readdress(
        (params) => [PARAM, CODE_PARAM].forEach((param) => params.delete(param)),
        inAddress.kind === "item" ? ITEMS_SHELF : step.hash,
      );
    });
    return () => {
      current = false;
    };
  }, [step, answeredStep, inAddress, readdress]);
  const forget = useCallback(() => setAnsweredStep(step.key), [step.key]);
  const take = useCallback(() => {
    forget();
    setTaken(wanted);
  }, [forget, wanted]);
  return {
    wanted,
    take,
    taken: inAddress === null ? taken : null,
    putDown: useCallback(() => setTaken(null), []),
    want: useCallback((wanted: WantedPurchase) => readdress((params) => params.set(PARAM, keyOf(wanted))), [readdress]),
    forget,
  };
};
