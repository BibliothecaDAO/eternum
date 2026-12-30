import { creditKeyOf, SEAL_CREDIT, type SentGift } from "@realms-world/identity";
import { creditIdOf } from "@realms-world/identity/account";
import { expect, it } from "vitest";

import { handleAccountHistory, type AccountHistory } from "./account-history";
import type { IdentityAuth } from "./auth";
import { createTestD1 } from "../../../packages/value-ledger/test-support/d1";
import { migrationStatements } from "./workerd-harness";

const PLAYER = "0xa1";

const setup = async () => {
  const db = createTestD1();
  await db.batch(migrationStatements().map((sql) => db.prepare(sql)));
  const user = db.prepare(
    `INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt", "realmsId")
     VALUES (?1, ?2, ?1 || '@realms.test', 1, 1, 1, ?1)`,
  );
  await db.batch([
    user.bind(PLAYER, "Ana"),
    user.bind("0xb2", "Mira"),
    user.bind("0xc3", "Theo"),
    user.bind("0xd4", "0xd4"),
  ]);
  const opened = await db.prepare(`SELECT "opened_at" AS "openedAt" FROM "gift_reveal"`).first<{ openedAt: number }>();
  return { db, before: opened!.openedAt - 60, after: opened!.openedAt + 60 };
};

const historyOf = async (db: D1Database, realmsId: string) => {
  const auth = { api: { getSession: async () => ({ user: { realmsId } }) } } as unknown as IdentityAuth;
  const response = await handleAccountHistory(new Request("https://realms.test/api/account/history"), auth, db);
  return (await response.json()) as AccountHistory;
};

const sent = (sender: string, gift: Omit<SentGift, "credit">): SentGift => ({
  credit: sender === SEAL_CREDIT ? SEAL_CREDIT : creditKeyOf(creditIdOf(sender)),
  ...gift,
});

const OPERATOR_CREDIT = `INSERT INTO "operator_credits"
  ("id", "realms_id", "chain_id", "game_id", "kind", "pack_id", "code_kind", "label", "status", "created_at")
  VALUES (?1, ?2, '0x1', 7, ?3, ?4, ?5, ?6, 'done', ?7)`;
const PAYOUT = `INSERT INTO "share_payouts" ("id", "sharer", "friend", "chain_id", "game_id", "amount", "created_at", "paid_at")
  VALUES (?1, ?2, ?3, '0x1', 7, ?5, 1, ?4)`;

it("lists each gift the account was sent, under the credit id its game holds, with what it was for (a friend by the name they chose) whether it came before the reveal, and how many Fragments a friend brought and when, and nothing it was refused", async () => {
  const { db, before, after } = await setup();
  await db.batch([
    db
      .prepare(
        `INSERT INTO "store_receipts" ("receipt", "product", "received_at", "owner") VALUES (?1, 'fragments', ?2, ?3)`,
      )
      .bind("stripe:pi_1", before, PLAYER),
    db
      .prepare(
        `INSERT INTO "fragment_credits" ("receipt", "owner", "fragments", "status", "created_at", "chain_id", "game_id", "delivered_at")
         VALUES ('stripe:pi_1', ?1, 500, 'delivered', ?2, '0x1', 7, ?3)`,
      )
      .bind(PLAYER, before, after),
    db
      .prepare(
        `INSERT INTO "direct_shop_fulfillments" ("receipt", "owner", "chain_id", "game_id", "target_kind", "status", "created_at", "gift")
         VALUES ('lords:0xe1', ?1, '0x1', 7, 'seal', 'delivered', ?2, 0)`,
      )
      .bind(PLAYER, before),
    db
      .prepare(
        `INSERT INTO "direct_shop_fulfillments" ("receipt", "owner", "chain_id", "game_id", "target_kind", "status", "created_at", "gift")
         VALUES ('stripe:pi_refused', ?1, '0x1', 8, 'seal', 'refused', ?2, 0)`,
      )
      .bind(PLAYER, after),
    db.prepare(OPERATOR_CREDIT).bind("giveaway:ana", PLAYER, "pack", "Expedition", null, "Gift from Ovrr", after),
    db.prepare(OPERATOR_CREDIT).bind("giveaway-code:ana", PLAYER, "code", null, "seal", "Giveaway", after),
    db.prepare(PAYOUT).bind("friend:0xb2", PLAYER, "0xb2", after, 100),
    db.prepare(PAYOUT).bind("friend:0xc3", PLAYER, "0xc3", null, 100),
    db.prepare(PAYOUT).bind("friend:0xd4", PLAYER, "0xd4", after + 5, 600),
    db
      .prepare(
        `INSERT INTO "seal_codes" ("code_hash", "label", "kind", "owner", "redeemed_at")
         VALUES ('hash-w', 'welcome', 'welcome-pack', ?1, ?2)`,
      )
      .bind(PLAYER, after),
  ]);

  expect((await historyOf(db, PLAYER)).gifts).toEqual([
    sent("stripe:pi_1", { chainId: "0x1", gameId: 7, past: false, reason: null }),
    sent(SEAL_CREDIT, { chainId: "0x1", gameId: 7, past: true, reason: null }),
    sent("giveaway:ana", {
      chainId: "0x1",
      gameId: 7,
      past: false,
      reason: { kind: "label", label: "Gift from Ovrr" },
    }),
    sent("friend:0xb2", {
      chainId: "0x1",
      gameId: 7,
      past: false,
      reason: { kind: "friend", friend: "Mira" },
      fragments: { amount: 100, sentAt: after },
    }),
    sent("friend:0xd4", {
      chainId: "0x1",
      gameId: 7,
      past: false,
      reason: { kind: "friend", friend: null },
      fragments: { amount: 600, sentAt: after + 5 },
    }),
    sent("welcome-pack-code:hash-w", { chainId: null, gameId: null, past: false, reason: null }),
  ]);
  expect((await historyOf(db, "0xb2")).gifts).toEqual([]);
});
