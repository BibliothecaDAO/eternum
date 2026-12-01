import { FRAGMENT_CENTS } from "@bibliothecadao/types";
import { directShopTargetCents, type ShopPackId } from "@bibliothecadao/eternum/game-client";
import type { RedeemCodeKind } from "@realms-world/identity";

import type { IdentityAuth } from "./auth";
import { json } from "./http";
import { readOperatorCredits, type OperatorCreditRecord } from "./operator-credits";
import { isShopPackId } from "./shop-targets";

type Rail = "starknet" | "evm" | "solana" | "stripe";

type PurchasedTarget =
  | { kind: "fragments"; fragments: number }
  | { kind: "pack"; packId: ShopPackId; gift: boolean }
  | { kind: "seal"; gift: boolean };

interface AccountPurchase {
  id: string;
  rail: Rail;
  target: PurchasedTarget;
  cents: number;
  paidAt: number;
  refunded: boolean;
}

interface AccountRedeemedCode {
  kind: RedeemCodeKind;
  redeemedAt: number;
}

export interface AccountHistory {
  purchases: AccountPurchase[];
  credits: OperatorCreditRecord[];
  redeemed: AccountRedeemedCode[];
}

interface PaidRow {
  id: string;
  rail: Rail;
  targetKind: "fragments" | "pack" | "seal";
  packId: string | null;
  fragments: number;
  gift: number;
  cents: number | null;
  paidAt: number;
  refunded: number;
}

const PAID_PURCHASES_SQL = `
  SELECT "id", 'starknet' AS "rail", "target_kind" AS "targetKind", "pack_id" AS "packId", "fragments", "gift",
    "cents", "created_at" AS "paidAt", "refund_transaction" IS NOT NULL AS "refunded"
  FROM "fragment_quotes" WHERE "owner" = ?1 AND "transaction_hash" IS NOT NULL AND "refused" = 0
  UNION ALL
  SELECT "id", "rail", "target_kind", "pack_id", "fragments", "gift", "cents", "created_at",
    "refund_transaction" IS NOT NULL
  FROM "external_payment_quotes" WHERE "owner" = ?1 AND "tx_hash" IS NOT NULL AND "refused" = 0
  UNION ALL
  SELECT "intent_id", 'stripe', "target_kind", "pack_id", "fragments", 0, "cents", "created_at",
    "status" = 'refunded' OR "refund_id" IS NOT NULL
  FROM "stripe_payment_intents" WHERE "owner" = ?1 AND "status" IN ('succeeded', 'refunded')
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

const purchaseOf = (row: PaidRow): AccountPurchase | null => {
  const target = targetOf(row);
  return (
    target && {
      id: row.id,
      rail: row.rail,
      target,
      cents: centsOf(row, target),
      paidAt: row.paidAt,
      refunded: row.refunded === 1,
    }
  );
};

const readPurchases = async (db: D1Database, owner: string): Promise<AccountPurchase[]> =>
  (await db.prepare(PAID_PURCHASES_SQL).bind(owner).all<PaidRow>()).results.flatMap((row) => purchaseOf(row) ?? []);

const readRedeemedCodes = async (db: D1Database, owner: string): Promise<AccountRedeemedCode[]> =>
  (
    await db
      .prepare(
        `SELECT "kind", "redeemed_at" AS "redeemedAt" FROM "seal_codes"
         WHERE "owner" = ? AND "redeemed_at" IS NOT NULL ORDER BY "redeemed_at" DESC`,
      )
      .bind(owner)
      .all<AccountRedeemedCode>()
  ).results;

export async function handleAccountHistory(request: Request, auth: IdentityAuth, db: D1Database): Promise<Response> {
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  const session = await auth.api.getSession({ headers: request.headers }).catch(() => undefined);
  if (session === undefined) return json({ error: "authentication_unavailable" }, 503);
  const owner = session?.user.realmsId;
  if (!owner) return json({ error: "unauthorized" }, 401);
  const history: AccountHistory = {
    purchases: await readPurchases(db, owner),
    credits: await readOperatorCredits(db, owner),
    redeemed: await readRedeemedCodes(db, owner),
  };
  return json(history);
}
