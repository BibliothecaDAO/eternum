import { normalizeStarknetAddress } from "@realms-world/identity";

import { readDefaultWallet } from "./default-wallets";

/** Always read the current link, never the caller's session copy. */
export const readAccountWallets = (db: D1Database, realmsId: string) =>
  db
    .prepare('SELECT "address", "starknetWallet" FROM "user" WHERE "realmsId" = ?')
    .bind(realmsId)
    .first<{ address: string | null; starknetWallet: string | null }>();

export const payersOfAccount = async (db: D1Database, realmsId: string) => {
  const linked = await readAccountWallets(db, realmsId);
  const payers = [(await readDefaultWallet(db, realmsId))?.address, linked?.address, linked?.starknetWallet];
  return [...new Set(payers.filter((address): address is string => Boolean(address)))];
};

const ACCOUNTS_PER_READ = 90;

export const linkedWalletsOfAccounts = async (
  db: D1Database,
  accounts: readonly string[],
): Promise<Record<string, string | null>> => {
  const keys = [...new Set(accounts.map(normalizeStarknetAddress))];
  const wallets = new Map<string, string | null>();
  for (let start = 0; start < keys.length; start += ACCOUNTS_PER_READ) {
    const chunk = keys.slice(start, start + ACCOUNTS_PER_READ);
    const { results } = await db
      .prepare(
        `SELECT a."address" AS "account", u."address" AS "wallet" FROM "realms_accounts" a
         JOIN "user" u ON u."realmsId" = a."realmsId" WHERE a."address" IN (${chunk.map(() => "?").join(", ")})`,
      )
      .bind(...chunk)
      .all<{ account: string; wallet: string | null }>();
    for (const { account, wallet } of results) wallets.set(account, wallet);
  }
  return Object.fromEntries(
    accounts.map((account) => [account, wallets.get(normalizeStarknetAddress(account)) ?? null]),
  );
};
