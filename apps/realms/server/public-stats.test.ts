import { FRAGMENT_CENTS } from "@bibliothecadao/types";
import { afterEach, expect, it } from "vitest";

import { handleRevenue } from "./public-stats";
import { createTestD1 } from "./test-d1";
import { migrationStatements } from "./workerd-harness";

const CHAIN = "0x5345415a4f4e";
const OTHER_CHAIN = "0x4f54484552";
const BUYER = "0xb0b";
const FRIEND = "0xf00d";
const DAY_ONE = Date.parse("2026-12-02T12:00:00Z") / 1000;
const DAY_TWO = DAY_ONE + 86_400;
const OLD_FRAGMENTS = 100;

const databases: { close(): Promise<void> }[] = [];
afterEach(async () => {
  for (const database of databases.splice(0)) await database.close();
});

const noCache = { match: async () => undefined, put: async () => undefined } as unknown as Cache;

type Purchase = {
  rail: "lords" | "evm" | "solana" | "card";
  id: string;
  item: "fragments" | "pack" | "seal";
  cents: number | null;
  at: number;
  owner?: string;
  gift?: 1;
  refunded?: true;
  refused?: true;
  game?: number;
  chain?: string;
};

const migrated = async () => {
  const database = createTestD1();
  databases.push(database);
  const { db } = database;
  await db.batch(migrationStatements().map((sql) => db.prepare(sql)));
  for (const realmsId of [BUYER, FRIEND])
    await db
      .prepare(
        `INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt", "realmsId")
         VALUES (?1, ?1, ?1 || '@realms.test', 1, 1, 1, ?1)`,
      )
      .bind(realmsId)
      .run();
  await db
    .prepare(`INSERT INTO "shards" ("slot", "chainId", "url") VALUES (1, ?, 'https://herald.test')`)
    .bind(CHAIN)
    .run();
  return db;
};

const quoteOf = (db: D1Database, purchase: Purchase) => {
  const owner = purchase.owner ?? BUYER;
  const chain = purchase.chain ?? CHAIN;
  const game = purchase.game ?? 1;
  const refund = purchase.refunded ? "0xrefund" : null;
  const refused = purchase.refused ? 1 : 0;
  const pack = purchase.item === "pack" ? "Welcome" : null;
  if (purchase.rail === "lords")
    return db
      .prepare(
        `INSERT INTO "fragment_quotes" ("id", "owner", "chain_id", "game_id", "fragments", "lords_wei", "token", "treasury",
           "expires_at", "created_at", "transaction_hash", "cents", "target_kind", "pack_id", "gift", "refund_transaction",
           "refused")
         VALUES (?1, ?2, ?3, ?4, ?5, '1', '0x1', '0x2', ?6, ?6, ?1, ?7, ?8, ?9, ?10, ?11, ?12)`,
      )
      .bind(
        purchase.id,
        owner,
        chain,
        game,
        OLD_FRAGMENTS,
        purchase.at,
        purchase.cents,
        purchase.item,
        pack,
        purchase.gift ?? 0,
        refund,
        refused,
      );
  if (purchase.rail === "card")
    return db
      .prepare(
        `INSERT INTO "stripe_payment_intents" ("intent_id", "owner", "chain_id", "game_id", "fragments", "cents", "status",
           "created_at", "target_kind", "pack_id", "refund_id")
         VALUES (?1, ?2, ?3, ?4, 100, ?5, ?6, ?7, ?8, ?9, ?10)`,
      )
      .bind(
        purchase.id,
        owner,
        chain,
        game,
        purchase.cents,
        purchase.refused ? "canceled" : "succeeded",
        purchase.at,
        purchase.item,
        pack,
        refund,
      );
  return db
    .prepare(
      `INSERT INTO "external_payment_quotes" ("id", "owner", "chain_id", "game_id", "fragments", "cents", "rail", "token",
         "treasury", "units", "expires_at", "created_at", "tx_hash", "receipt", "target_kind", "pack_id", "gift",
         "refund_transaction", "refused")
       VALUES (?1, ?2, ?3, ?4, 100, ?5, ?6, 'usdc', '0xtreasury', '1', ?7, ?7, ?1, 'ext:' || ?1, ?8, ?9, ?10, ?11, ?12)`,
    )
    .bind(
      purchase.id,
      owner,
      chain,
      game,
      purchase.cents,
      purchase.rail,
      purchase.at,
      purchase.item,
      pack,
      purchase.gift ?? 0,
      refund,
      refused,
    );
};

const buy = (db: D1Database, purchases: Purchase[]) => db.batch(purchases.map((purchase) => quoteOf(db, purchase)));

const revenue = async (db: D1Database, query = "?game=1", cache = noCache) => {
  const response = await handleRevenue(new Request(`https://realms.test/api/stats/revenue${query}`), db, cache);
  return { status: response.status, cacheControl: response.headers.get("cache-control"), text: await response.text() };
};

it("totals a game's paid purchases by day, rail and item, leaving out refunded, refused and other games' payments", async () => {
  const db = await migrated();
  const oldCents = OLD_FRAGMENTS * FRAGMENT_CENTS;
  await buy(db, [
    { rail: "lords", id: "0xa1", item: "fragments", cents: 1_000, at: DAY_ONE },
    { rail: "lords", id: "0xa2", item: "seal", cents: 999, at: DAY_ONE, gift: 1, owner: FRIEND },
    { rail: "lords", id: "0xab", item: "fragments", cents: null, at: DAY_ONE },
    { rail: "solana", id: "0xa3", item: "pack", cents: 499, at: DAY_TWO },
    { rail: "evm", id: "0xa4", item: "fragments", cents: 2_000, at: DAY_TWO },
    { rail: "card", id: "pi_a5", item: "seal", cents: 999, at: DAY_TWO },
    { rail: "card", id: "pi_a6", item: "fragments", cents: 5_000, at: DAY_TWO, refunded: true },
    { rail: "evm", id: "0xa7", item: "pack", cents: 799, at: DAY_TWO, refused: true },
    { rail: "solana", id: "0xa8", item: "pack", cents: 799, at: DAY_TWO, refunded: true },
    { rail: "lords", id: "0xa9", item: "fragments", cents: 1_000, at: DAY_ONE, game: 2 },
    { rail: "lords", id: "0xaa", item: "fragments", cents: 1_000, at: DAY_ONE, chain: OTHER_CHAIN },
  ]);

  const answer = await revenue(db);

  expect(answer.status).toBe(200);
  expect(answer.cacheControl).toBe("public, max-age=60");
  expect(JSON.parse(answer.text)).toEqual({
    game: 1,
    paid: { count: 6, cents: 5_497 + oldCents, payers: 2 },
    days: [
      { day: "2026-12-02", count: 3, cents: 1_999 + oldCents },
      { day: "2026-12-03", count: 3, cents: 3_498 },
    ],
    rails: [
      { rail: "evm", count: 1, cents: 2_000 },
      { rail: "solana", count: 1, cents: 499 },
      { rail: "starknet", count: 3, cents: 1_999 + oldCents },
      { rail: "stripe", count: 1, cents: 999 },
    ],
    items: [
      { item: "fragments", count: 3, cents: 3_000 + oldCents },
      { item: "gift", count: 1, cents: 999 },
      { item: "pack", count: 1, cents: 499 },
      { item: "seal", count: 1, cents: 999 },
    ],
  });
  for (const secret of [BUYER, FRIEND, "0xa1", "pi_a5", "ext:", CHAIN]) expect(answer.text).not.toContain(secret);
});

it("answers a game with no sales with zeros, and refuses a request without a game", async () => {
  const db = await migrated();
  expect(JSON.parse((await revenue(db, "?game=3")).text)).toEqual({
    game: 3,
    paid: { count: 0, cents: 0, payers: 0 },
    days: [],
    rails: [],
    items: [],
  });
  for (const query of ["", "?game=0", "?game=abc", "?game=1;"]) expect((await revenue(db, query)).status).toBe(400);
});

it("serves a game's revenue from the cache for a minute once read", async () => {
  const db = await migrated();
  const cached = new Map<string, Response>();
  const cache = {
    match: async (key: Request) => cached.get(key.url)?.clone(),
    put: async (key: Request, response: Response) => void cached.set(key.url, response),
  } as unknown as Cache;
  expect(JSON.parse((await revenue(db, "?game=1", cache)).text).paid.count).toBe(0);
  await buy(db, [{ rail: "lords", id: "0xb1", item: "fragments", cents: 1_000, at: DAY_ONE }]);
  expect(JSON.parse((await revenue(db, "?game=1", cache)).text).paid.count).toBe(0);
  expect(JSON.parse((await revenue(db)).text).paid.count).toBe(1);
});
