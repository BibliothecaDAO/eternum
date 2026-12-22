import type { WalletEscape } from "@realms-world/identity/wallet";

import { messageOf } from "./error-message";
import type { BackupServices } from "./wallet-backup";
import { queueBackupPushes } from "./wallet-recovery-push";

const READ_EVERY_MS = 3_600_000;
const ADD_SETTLES_WITHIN_MS = 86_400_000;
const WALLETS_PER_PASS = 50;

type WatchWorld = Pick<BackupServices, "db" | "readBackup" | "readEscape"> & { now(): number };

interface WatchedWallet {
  realms_id: string;
  address: string;
  added_at: number;
  warned_ready_at: number | null;
}

export const watchBackup = (db: D1Database, realmsId: string, now: number) =>
  db
    .prepare(
      `INSERT INTO wallet_backup_watches (realms_id, added_at, read_at) VALUES (?1, ?2, ?2)
       ON CONFLICT (realms_id) DO UPDATE SET added_at = ?2`,
    )
    .bind(realmsId, now);

export const tellBackupStarts = async (world: WatchWorld): Promise<void> => {
  const due = await takeDueWallets(world.db, world.now());
  const failures = (await Promise.allSettled(due.map((wallet) => readWatched(world, wallet)))).filter(
    (read) => read.status === "rejected",
  );
  if (failures.length > 0)
    throw new Error(`backup_watches_unread: ${failures.length}: ${messageOf(failures[0]!.reason)}`);
};

const takeDueWallets = async (db: D1Database, now: number) =>
  (
    await db
      .prepare(
        `UPDATE wallet_backup_watches SET read_at = ?1 WHERE realms_id IN
           (SELECT realms_id FROM wallet_backup_watches WHERE read_at <= ?2 ORDER BY read_at LIMIT ?3)
         RETURNING realms_id, added_at, warned_ready_at,
           (SELECT address FROM default_wallets d WHERE d.realms_id = wallet_backup_watches.realms_id) AS address`,
      )
      .bind(now, now - READ_EVERY_MS, WALLETS_PER_PASS)
      .all<WatchedWallet>()
  ).results;

const readWatched = async ({ db, now, readBackup, readEscape }: WatchWorld, wallet: WatchedWallet) => {
  const [backup, escape] = await Promise.all([readBackup(wallet.address), readEscape(wallet.address)]);
  if (backup === null) return stopWatching(db, wallet, now());
  const readyAt = startOf(escape);
  if (readyAt !== null && readyAt !== wallet.warned_ready_at) await db.batch(tellStart(db, wallet, backup, readyAt));
};

const startOf = (escape: WalletEscape) =>
  escape.kind === "backup" && escape.status === "waiting" ? escape.readyAt : null;

const stopWatching = (db: D1Database, wallet: WatchedWallet, now: number) =>
  wallet.added_at > now - ADD_SETTLES_WITHIN_MS
    ? undefined
    : db
        .prepare(`DELETE FROM wallet_backup_watches WHERE realms_id = ? AND added_at = ?`)
        .bind(wallet.realms_id, wallet.added_at)
        .run();

const tellStart = (db: D1Database, { realms_id, address }: WatchedWallet, backup: string, readyAt: number) => {
  const id = `${address}:${readyAt}`;
  return [
    db
      .prepare(
        `INSERT OR IGNORE INTO wallet_change_notices (id, email, address, kind, ready_at)
         SELECT ?1, "email", ?2, 'backup-started', ?3 FROM "user" WHERE "realmsId" = ?4`,
      )
      .bind(id, backup, readyAt, realms_id),
    queueBackupPushes(db, realms_id, id),
    db.prepare(`UPDATE wallet_backup_watches SET warned_ready_at = ? WHERE realms_id = ?`).bind(readyAt, realms_id),
  ];
};
