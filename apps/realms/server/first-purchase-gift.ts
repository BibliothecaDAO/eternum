import { permanentRelayRefusalOutcome, type FirstPurchaseGift } from "./fragment-credit";

export interface FirstPurchaseGiftWorld {
  db: D1Database;
  creditFirstPurchaseGift?: ((gift: FirstPurchaseGift) => Promise<Response>) | undefined;
}

type PendingGift = FirstPurchaseGift & { receipt: string };

export const queueFirstPurchaseGiftStatement = (
  db: D1Database,
  input: { receipt: string; owner: string; chainId: string; gameId: number; now: number },
) =>
  db
    .prepare(
      `INSERT INTO "first_purchase_gifts" ("receipt", "owner", "chain_id", "game_id", "created_at")
       SELECT ?1, ?2, ?3, ?4, ?5
       WHERE EXISTS (SELECT 1 FROM "store_receipts" WHERE "receipt" = ?1 AND "outcome" IN ('fragments', 'pack', 'seal'))
       AND NOT EXISTS (SELECT 1 FROM "first_purchase_gifts" WHERE "owner" = ?2 AND "status" = 'delivered')
       ON CONFLICT ("receipt") DO NOTHING`,
    )
    .bind(input.receipt, input.owner, input.chainId, input.gameId, input.now);

export async function deliverFirstPurchaseGifts({ db, creditFirstPurchaseGift }: FirstPurchaseGiftWorld) {
  if (!creditFirstPurchaseGift) return;
  await dropGiftsOfUndeliveredPayments(db);
  const given = new Set<string>();
  for (const { receipt, ...gift } of await giftsOfDeliveredPayments(db)) {
    if (given.has(gift.realmsId)) continue;
    const answer = await giftAnswer(await creditFirstPurchaseGift(gift).catch(() => null));
    if (answer === "held") {
      await recordGiven(db, gift.realmsId, receipt);
      given.add(gift.realmsId);
    } else if (answer === "game_ended") await dropGift(db, receipt);
  }
}

async function giftAnswer(sent: Response | null): Promise<"held" | "game_ended" | "waits"> {
  if (!sent) return "waits";
  if (sent.ok) return "held";
  const outcome = await permanentRelayRefusalOutcome("pack", sent);
  if (outcome === "unfulfilled_already_claimed") return "held";
  if (outcome === "unfulfilled_game_ended") return "game_ended";
  console.error("[shop] a first purchase gift waits for the next minute", sent.status, outcome);
  return "waits";
}

const giftsOfDeliveredPayments = async (db: D1Database): Promise<PendingGift[]> =>
  (
    await db
      .prepare(
        `SELECT g."receipt", g."owner" AS "realmsId", g."chain_id" AS "chainId", g."game_id" AS "gameId"
         FROM "first_purchase_gifts" g
         WHERE g."status" = 'pending' AND (
           EXISTS (SELECT 1 FROM "fragment_credits" c WHERE c."receipt" = g."receipt" AND c."status" = 'delivered')
           OR EXISTS (SELECT 1 FROM "direct_shop_fulfillments" f WHERE f."receipt" = g."receipt" AND f."status" = 'delivered'))
         ORDER BY g."created_at", g."receipt"`,
      )
      .all<PendingGift>()
  ).results;

const dropGiftsOfUndeliveredPayments = (db: D1Database) =>
  db
    .prepare(
      `DELETE FROM "first_purchase_gifts" WHERE "status" = 'pending' AND EXISTS (SELECT 1 FROM "store_receipts" r
       WHERE r."receipt" = "first_purchase_gifts"."receipt" AND r."outcome" NOT IN ('fragments', 'pack', 'seal'))`,
    )
    .run();

const recordGiven = (db: D1Database, owner: string, receipt: string) =>
  db.batch([
    db.prepare(`UPDATE "first_purchase_gifts" SET "status" = 'delivered' WHERE "receipt" = ?`).bind(receipt),
    db.prepare(`DELETE FROM "first_purchase_gifts" WHERE "owner" = ? AND "status" = 'pending'`).bind(owner),
  ]);

const dropGift = (db: D1Database, receipt: string) =>
  db.prepare(`DELETE FROM "first_purchase_gifts" WHERE "receipt" = ? AND "status" = 'pending'`).bind(receipt).run();
