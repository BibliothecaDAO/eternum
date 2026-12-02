import type { RedeemCodeKind } from "@realms-world/identity";

import type { IdentityAuth } from "./auth";
import { json } from "./http";
import { readOperatorCredits, type OperatorCreditRecord } from "./operator-credits";
import { readPaidPurchases, type PaidPurchase } from "./paid-purchases";

type AccountPurchase = Omit<PaidPurchase, "owner">;

interface AccountRedeemedCode {
  kind: RedeemCodeKind;
  redeemedAt: number;
}

export interface AccountHistory {
  purchases: AccountPurchase[];
  credits: OperatorCreditRecord[];
  redeemed: AccountRedeemedCode[];
}

const readPurchases = async (db: D1Database, owner: string): Promise<AccountPurchase[]> =>
  (await readPaidPurchases(db, { owner })).map(({ id, rail, target, cents, paidAt, refunded }) => ({
    id,
    rail,
    target,
    cents,
    paidAt,
    refunded,
  }));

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
