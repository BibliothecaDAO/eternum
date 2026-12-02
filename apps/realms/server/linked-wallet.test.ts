import { afterEach, expect, it } from "vitest";

import { linkedWalletsOfAccounts } from "./linked-wallet";
import { createTestD1 } from "./test-d1";
import { migrationStatements } from "./workerd-harness";

const databases: { close(): Promise<void> }[] = [];
afterEach(async () => {
  for (const database of databases.splice(0)) await database.close();
});

const migrated = async () => {
  const database = createTestD1();
  databases.push(database);
  const { db } = database;
  await db.batch(migrationStatements().map((sql) => db.prepare(sql)));
  return db;
};

const account = (index: number) => `0x${(0xa000 + index).toString(16)}`;
const wallet = (index: number) => `0x${(0xb000 + index).toString(16)}`;

it("answers every account's linked wallet in one call, past one query's worth, null for an account with none or unknown", async () => {
  const db = await migrated();
  const players = Array.from({ length: 150 }, (_, index) => index);
  await db.batch(
    players.flatMap((index) => [
      db
        .prepare(
          `INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt", "realmsId", "address")
           VALUES (?1, ?1, ?1 || '@realms.test', 1, 1, 1, ?2, ?3)`,
        )
        .bind(`player-${index}`, `0x${(0xc000 + index).toString(16)}`, index % 2 === 0 ? wallet(index) : null),
      db
        .prepare('INSERT INTO "realms_accounts" ("address", "realmsId") VALUES (?, ?)')
        .bind(account(index), `0x${(0xc000 + index).toString(16)}`),
    ]),
  );
  const padded = `0x0000${account(4).slice(2).toUpperCase()}`;
  const asked = [...players.map(account), padded, "0xdead"];

  const answered = await linkedWalletsOfAccounts(db, asked);

  expect(Object.keys(answered)).toEqual(asked);
  for (const index of players) expect(answered[account(index)]).toBe(index % 2 === 0 ? wallet(index) : null);
  expect(answered[padded]).toBe(wallet(4));
  expect(answered["0xdead"]).toBeNull();
});
