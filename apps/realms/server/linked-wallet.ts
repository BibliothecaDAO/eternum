import { normalizeStarknetAddress } from "@realms-world/identity";
import { inChunks, placeholders } from "./d1-lists";

/** Always read the current link, never the caller's session copy. */
export const readLinkedWallet = (db: D1Database, realmsId: string) =>
  db.prepare('SELECT "address" FROM "user" WHERE "realmsId" = ?').bind(realmsId).first<{ address: string | null }>();

export const linkedWalletsOfAccounts = async (
  db: D1Database,
  accounts: readonly string[],
): Promise<Record<string, string | null>> => {
  const keys = [...new Set(accounts.map(normalizeStarknetAddress))];
  const wallets = new Map<string, string | null>();
  for (const chunk of inChunks(keys)) {
    const { results } = await db
      .prepare(
        `SELECT a."address" AS "account", u."address" AS "wallet" FROM "realms_accounts" a
         JOIN "user" u ON u."realmsId" = a."realmsId" WHERE a."address" IN (${placeholders(chunk)})`,
      )
      .bind(...chunk)
      .all<{ account: string; wallet: string | null }>();
    for (const { account, wallet } of results) wallets.set(account, wallet);
  }
  return Object.fromEntries(
    accounts.map((account) => [account, wallets.get(normalizeStarknetAddress(account)) ?? null]),
  );
};
