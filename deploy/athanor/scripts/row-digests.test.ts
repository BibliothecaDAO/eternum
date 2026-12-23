import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { join } from "node:path";
import { command } from "../../first/process";
import { root } from "../../first/settings";

const { PGlite } = createRequire(join(root, "apps/indexer/package.json"))("@electric-sql/pglite") as {
  PGlite: new () => {
    exec(sql: string): Promise<unknown>;
    query<T>(sql: string): Promise<{ rows: T[] }>;
    close(): Promise<void>;
  };
};

const digestsQuery = async (table: string) =>
  (
    await command({
      argv: ["python3", "-B", "-c", "import sys, backup; print(backup.row_digests_query(sys.argv[1]))", table],
      cwd: join(root, "deploy/shard"),
    })
  ).trim();

test("Postgres takes the comparison's query and answers in the byte order that comm needs", async () => {
  const postgres = new PGlite();
  try {
    await postgres.exec("CREATE TABLE facts (id INTEGER, name TEXT)");
    await postgres.exec("INSERT INTO facts SELECT n, 'row ' || n FROM generate_series(1, 200) AS n");
    const { rows } = await postgres.query<{ md5: string }>(await digestsQuery("facts"));
    const digests = rows.map(({ md5 }) => md5);
    expect(new Set(digests).size).toBe(200);
    expect(digests).toEqual([...digests].sort());
    expect(digests).toContain(new Bun.CryptoHasher("md5").update('(1,"row 1")').digest("hex"));
  } finally {
    await postgres.close();
  }
});
