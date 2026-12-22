import { creditKeyOf, profileOfIdentityUser, SEAL_CREDIT, type SentGift } from "@realms-world/identity";
import { creditIdOf } from "@realms-world/identity/account";

interface SentRecord {
  sender: string;
  chainId: string | null;
  gameId: number | null;
  sentAt: number;
  reason: SentGift["reason"];
}

type ReadSent = (db: D1Database, owner: string) => Promise<SentRecord[]>;

export async function readSentGifts(db: D1Database, owner: string): Promise<SentGift[]> {
  const openedAt = await giftRevealOpenedAt(db);
  const sent = await Promise.all(SENDERS.map((read) => read(db, owner)));
  return sent.flat().map(({ sender, chainId, gameId, sentAt, reason }) => ({
    credit: sender === SEAL_CREDIT ? SEAL_CREDIT : creditKeyOf(creditIdOf(sender)),
    chainId,
    gameId,
    past: sentAt < openedAt,
    reason,
  }));
}

const giftRevealOpenedAt = async (db: D1Database): Promise<number> => {
  const opened = await db.prepare(`SELECT "opened_at" AS "openedAt" FROM "gift_reveal"`).first<{ openedAt: number }>();
  if (!opened) throw new Error("gift_reveal_unopened");
  return opened.openedAt;
};

type SentRow = Omit<SentRecord, "reason"> & { label: string; friendId: string | null; friendName: string };

const recordsOf = async (
  statement: D1PreparedStatement,
  reasonOf: (row: SentRow) => SentGift["reason"] = () => null,
): Promise<SentRecord[]> =>
  (await statement.all<SentRow>()).results.map((row) => ({
    sender: row.sender,
    chainId: row.chainId,
    gameId: row.gameId,
    sentAt: row.sentAt,
    reason: reasonOf(row),
  }));

const purchasedFragments: ReadSent = (db, owner) =>
  recordsOf(
    db
      .prepare(
        `SELECT "receipt" AS "sender", "chain_id" AS "chainId", "game_id" AS "gameId",
                coalesce("delivered_at", "created_at") AS "sentAt"
         FROM "fragment_credits" WHERE "owner" = ? AND "status" = 'delivered'`,
      )
      .bind(owner),
  );

const purchasedItems: ReadSent = (db, owner) =>
  recordsOf(
    db
      .prepare(
        `SELECT CASE "target_kind" WHEN 'seal' THEN ?2 ELSE "receipt" END AS "sender",
                "chain_id" AS "chainId", "game_id" AS "gameId", "created_at" AS "sentAt"
         FROM "direct_shop_fulfillments" WHERE "owner" = ?1 AND "gift" = 0 AND "status" = 'delivered'`,
      )
      .bind(owner, SEAL_CREDIT),
  );

const operatorGifts: ReadSent = (db, owner) =>
  recordsOf(
    db
      .prepare(
        `SELECT CASE "kind" WHEN 'seal' THEN ?2 ELSE "id" END AS "sender",
                "chain_id" AS "chainId", "game_id" AS "gameId", "created_at" AS "sentAt", "label"
         FROM "operator_credits" WHERE "realms_id" = ?1 AND "kind" <> 'code' AND "status" = 'done'`,
      )
      .bind(owner, SEAL_CREDIT),
    ({ label }) => ({ kind: "label", label }),
  );

const friendPayouts: ReadSent = (db, owner) =>
  recordsOf(
    db
      .prepare(
        `SELECT p."id" AS "sender", p."chain_id" AS "chainId", p."game_id" AS "gameId", p."paid_at" AS "sentAt",
                u."id" AS "friendId", u."name" AS "friendName"
         FROM "share_payouts" p LEFT JOIN "user" u ON u."realmsId" = p."friend"
         WHERE p."sharer" = ? AND p."receiver" = 'sharer' AND p."paid_at" IS NOT NULL`,
      )
      .bind(owner),
    ({ friendId, friendName }) => ({
      kind: "friend",
      friend: friendId === null ? null : profileOfIdentityUser({ id: friendId, name: friendName }).name,
    }),
  );

const invitedPayouts: ReadSent = (db, owner) =>
  recordsOf(
    db
      .prepare(
        `SELECT "id" AS "sender", "chain_id" AS "chainId", "game_id" AS "gameId", "paid_at" AS "sentAt"
         FROM "share_payouts" WHERE "friend" = ? AND "receiver" = 'friend' AND "paid_at" IS NOT NULL`,
      )
      .bind(owner),
  );

const redeemedCodes: ReadSent = (db, owner) =>
  recordsOf(
    db
      .prepare(
        `SELECT ?2 AS "sender", "season_chain" AS "chainId", "season_game" AS "gameId", "season_granted_at" AS "sentAt"
         FROM "seal_codes" WHERE "owner" = ?1 AND "kind" = 'seal' AND "season_granted_at" IS NOT NULL
         UNION ALL
         SELECT 'welcome-pack-code:' || "code_hash", NULL, NULL, "redeemed_at"
         FROM "seal_codes" WHERE "owner" = ?1 AND "kind" = 'welcome-pack' AND "redeemed_at" IS NOT NULL`,
      )
      .bind(owner, SEAL_CREDIT),
  );

const SENDERS: readonly ReadSent[] = [
  purchasedFragments,
  purchasedItems,
  operatorGifts,
  friendPayouts,
  invitedPayouts,
  redeemedCodes,
];
