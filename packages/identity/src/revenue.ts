export const PURCHASE_RAILS = ["starknet", "evm", "solana", "layerswap", "stripe"] as const;
export type PurchaseRail = (typeof PURCHASE_RAILS)[number];

export type RevenueItem = "fragments" | "pack" | "seal" | "gift";

interface RevenueTally {
  count: number;
  cents: number;
}

export interface PublicRevenue {
  game: number;
  paid: RevenueTally & { payers: number };
  days: (RevenueTally & { day: string })[];
  rails: (RevenueTally & { rail: PurchaseRail })[];
  items: (RevenueTally & { item: RevenueItem })[];
}

export const isPurchaseRail = (rail: string): rail is PurchaseRail =>
  (PURCHASE_RAILS as readonly string[]).includes(rail);
