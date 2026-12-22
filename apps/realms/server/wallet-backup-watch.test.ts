import { NO_ESCAPE, type WalletEscape } from "@realms-world/identity/wallet";
import { beforeEach, expect, it } from "vitest";

import { createTestD1 } from "../../../packages/value-ledger/test-support/d1";
import { tellBackupStarts, watchBackup } from "./wallet-backup-watch";
import { migrationStatements } from "./workerd-harness";

const OWNER = "0xa1";
const WALLET = "0x5";
const BACKUP = "0x71c7656ec7ab88b098defb751b7401b5f6d8976f";
const READY_AT = 1_900_000_000;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const started: WalletEscape = { status: "waiting", kind: "backup", readyAt: READY_AT, newOwner: null };

let db: D1Database;
let time: number;
let chain: { backup: string | null; escape: WalletEscape; down: boolean; reads: number };

beforeEach(async () => {
  db = createTestD1();
  await db.batch(migrationStatements().map((sql) => db.prepare(sql)));
  await db.batch([
    db
      .prepare(
        `INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt", "realmsId")
         VALUES (?1, ?1, 'owner@realms.test', 1, 1, 1, ?1)`,
      )
      .bind(OWNER),
    db
      .prepare(
        `INSERT INTO default_wallets (realms_id, address, deploy_key_x, credential_id, public_key_x, origin, rp_id, created_at)
         VALUES (?, ?, '0x1', 'credential', '0x1', 'https://realms.test', 'realms.test', 1)`,
      )
      .bind(OWNER, WALLET),
    db
      .prepare(
        `INSERT INTO "notification_push_subscriptions" ("id", "owner", "kind", "apnsToken", "revocationHash", "createdAt")
         VALUES ('device', ?, 'apns', 'aa', 'aa', 1)`,
      )
      .bind(OWNER),
  ]);
  time = 10 * DAY;
  chain = { backup: BACKUP, escape: NO_ESCAPE, down: false, reads: 0 };
  await watchBackup(db, OWNER, time).run();
});

const passAfter = (ms: number) => {
  time += ms;
  return tellBackupStarts({
    db,
    now: () => time,
    readBackup: async () => {
      chain.reads += 1;
      if (chain.down) throw new TypeError("fetch failed");
      return chain.backup;
    },
    readEscape: async () => chain.escape,
  });
};
const told = async () => {
  const [emails, pushes] = await db.batch<Record<string, unknown>>([
    db.prepare("SELECT id, email, address, kind, ready_at FROM wallet_change_notices ORDER BY ready_at"),
    db.prepare("SELECT attempt, subscription_id, kind FROM wallet_recovery_pushes ORDER BY attempt"),
  ]);
  return { emails: emails!.results, pushes: pushes!.results };
};
const watched = async () =>
  (await db.prepare("SELECT count(*) AS n FROM wallet_backup_watches").first<{ n: number }>())!.n;
const tellingOf = (readyAt: number) => ({
  email: {
    id: `${WALLET}:${readyAt}`,
    email: "owner@realms.test",
    address: BACKUP,
    kind: "backup-started",
    ready_at: readyAt,
  },
  push: { attempt: `${WALLET}:${readyAt}`, subscription_id: "device", kind: "backup-started" },
});

it("reads a watched wallet once an hour and tells nothing while its backup rests", async () => {
  await passAfter(HOUR - 1);
  expect(chain.reads).toBe(0);
  await passAfter(1);
  await passAfter(HOUR - 1);
  expect(chain.reads).toBe(1);
  await passAfter(1);
  expect(chain.reads).toBe(2);
  expect(await told()).toEqual({ emails: [], pushes: [] });
});

it("tells each start by one email and one push, and a later start again", async () => {
  chain.escape = started;
  await passAfter(HOUR);
  await passAfter(HOUR);
  const first = tellingOf(READY_AT);
  expect(await told()).toEqual({ emails: [first.email], pushes: [first.push] });
  chain.escape = { ...started, readyAt: READY_AT + 1 };
  await passAfter(HOUR);
  const second = tellingOf(READY_AT + 1);
  expect(await told()).toEqual({ emails: [first.email, second.email], pushes: [first.push, second.push] });
});

it("leaves an email recovery to its own notices", async () => {
  chain.escape = { ...started, kind: "recovery" };
  await passAfter(HOUR);
  expect(await told()).toEqual({ emails: [], pushes: [] });
});

it("keeps watching a backup not on chain yet for a day, then forgets a wallet without one", async () => {
  chain.backup = null;
  await passAfter(HOUR);
  await passAfter(HOUR - 1);
  expect([await watched(), chain.reads]).toEqual([1, 1]);
  await passAfter(DAY);
  expect(await watched()).toBe(0);
});

it("starts the day over for a backup added again", async () => {
  await passAfter(2 * DAY);
  chain.backup = null;
  await watchBackup(db, OWNER, time).run();
  await passAfter(HOUR);
  expect(await watched()).toBe(1);
});

it("says when a wallet could not be read, and reads it again an hour later", async () => {
  chain.escape = started;
  chain.down = true;
  await expect(passAfter(HOUR)).rejects.toThrow("backup_watches_unread: 1");
  expect(await told()).toEqual({ emails: [], pushes: [] });
  chain.down = false;
  await passAfter(HOUR - 1);
  expect(chain.reads).toBe(1);
  await passAfter(1);
  expect((await told()).emails).toEqual([tellingOf(READY_AT).email]);
});
