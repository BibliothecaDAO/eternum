import { FRAGMENT_CENTS } from "@bibliothecadao/types";
import { directShopTargetCents, type ShopPackId } from "@bibliothecadao/eternum/game-client";

import { isPurchaseRail, type PurchaseRail } from "@realms-world/identity";
import { isShopPackId } from "./shop-targets";

type PurchasedTarget =
  | { kind: "fragments"; fragments: number }
  | { kind: "pack"; packId: ShopPackId; gift: boolean }
  | { kind: "seal"; gift: boolean };

export interface PaidPurchase {
  id: string;
  owner: string | null;
  rail: PurchaseRail;
  target: PurchasedTarget;
  cents: number;
  paidAt: number;
  refunded: boolean;
}

type PurchaseScope = { owner: string } | { chainId: string; gameId: number };

interface PaidRow {
  id: string;
  owner: string | null;
  rail: string;
  targetKind: "fragments" | "pack" | "seal";
  packId: string | null;
  fragments: number;
  gift: number;
  cents: number | null;
  paidAt: number;
  refunded: number;
}

const whereOf = (scope: PurchaseScope) => ("owner" in scope ? `"owner" = ?1` : `"chain_id" = ?1 AND "game_id" = ?2`);
const bindingsOf = (scope: PurchaseScope) => ("owner" in scope ? [scope.owner] : [scope.chainId, scope.gameId]);

const paidPurchasesSql = (scope: PurchaseScope) => `
  SELECT "id", "owner", 'starknet' AS "rail", "target_kind" AS "targetKind", "pack_id" AS "packId", "fragments", "gift",
    "cents", "created_at" AS "paidAt", "refund_transaction" IS NOT NULL AS "refunded"
  FROM "fragment_quotes" WHERE ${whereOf(scope)} AND "transaction_hash" IS NOT NULL AND "refused" = 0
  UNION ALL
  SELECT "id", "owner", "rail", "target_kind", "pack_id", "fragments", "gift", "cents", "created_at",
    "refund_transaction" IS NOT NULL
  FROM "external_payment_quotes" WHERE ${whereOf(scope)} AND "tx_hash" IS NOT NULL AND "refused" = 0
  UNION ALL
  SELECT "intent_id", "owner", 'stripe', "target_kind", "pack_id", "fragments", 0, "cents", "created_at",
    "status" = 'refunded' OR "refund_id" IS NOT NULL
  FROM "stripe_payment_intents" WHERE ${whereOf(scope)} AND "status" IN ('succeeded', 'refunded')
  ORDER BY "paidAt" DESC`;

const targetOf = (row: PaidRow): PurchasedTarget | null => {
  if (row.targetKind === "fragments") return { kind: "fragments", fragments: row.fragments };
  if (row.targetKind === "seal") return { kind: "seal", gift: row.gift === 1 };
  return row.packId && isShopPackId(row.packId) ? { kind: "pack", packId: row.packId, gift: row.gift === 1 } : null;
};

const centsOf = (row: PaidRow, target: PurchasedTarget): number => {
  if (row.cents !== null) return row.cents;
  if (target.kind === "fragments") return target.fragments * FRAGMENT_CENTS;
  return directShopTargetCents(target);
};

const railOf = (row: PaidRow): PurchaseRail => {
  if (!isPurchaseRail(row.rail)) throw new Error(`Purchase ${row.id} was paid on an unknown rail ${row.rail}`);
  return row.rail;
};

const purchaseOf = (row: PaidRow): PaidPurchase | null => {
  const target = targetOf(row);
  return (
    target && {
      id: row.id,
      owner: row.owner,
      rail: railOf(row),
      target,
      cents: centsOf(row, target),
      paidAt: row.paidAt,
      refunded: row.refunded === 1,
    }
  );
};

export const readPaidPurchases = async (db: D1Database, scope: PurchaseScope): Promise<PaidPurchase[]> =>
  (
    await db
      .prepare(paidPurchasesSql(scope))
      .bind(...bindingsOf(scope))
      .all<PaidRow>()
  ).results.flatMap((row) => purchaseOf(row) ?? []);
