import type { ShopPackId } from "@bibliothecadao/eternum/game-client";

export type DirectPurchaseTarget = { readonly kind: "pack"; readonly packId: ShopPackId } | { readonly kind: "seal" };

export const FRAGMENTS_PATH = "/shop";
