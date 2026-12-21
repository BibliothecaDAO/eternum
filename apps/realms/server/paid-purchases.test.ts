import { PURCHASE_RAILS } from "@realms-world/identity";
import { expect, it } from "vitest";

import { createTestD1 } from "../../../packages/value-ledger/test-support/d1";
import { migrationStatements } from "./workerd-harness";

const railsAllowedBy = async (db: D1Database, table: string): Promise<string[]> => {
  const schema = await db
    .prepare(`SELECT "sql" FROM "sqlite_master" WHERE "type" = 'table' AND "name" = ?`)
    .bind(table)
    .first<{ sql: string }>();
  const allowed = schema?.sql.match(/check \("rail" in \(([^)]*)\)\)/i)?.[1];
  if (!allowed) throw new Error(`${table} names no rails its "rail" column takes`);
  return [...allowed.matchAll(/'([^']+)'/g)].flatMap(([, rail]) => (rail ? [rail] : []));
};

it("names every rail the external payments table can hold as a purchase rail, so no paid row breaks the history it is read into", async () => {
  const db = createTestD1();
  await db.batch(migrationStatements().map((sql) => db.prepare(sql)));

  const allowed = await railsAllowedBy(db, "external_payment_quotes");

  expect(allowed.length).toBeGreaterThan(0);
  expect(allowed.filter((rail) => !(PURCHASE_RAILS as readonly string[]).includes(rail))).toEqual([]);
});
