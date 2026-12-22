import { sendEmail } from "@bibliothecadao/notifications/email";
import { isRecoveryStanding, passkeySignerGuid, type WalletEscape } from "@realms-world/identity/wallet";

import { inChunks, placeholders } from "./d1-lists";
import type { IdentityEnv } from "./env";
import { messageOf } from "./error-message";
import { batchedL2Provider } from "./l2";
import { readWalletEscape } from "./wallet-recovery";

const CHECK_EVERY_MS = 6 * 3_600_000;
const RETRY_EVERY_MS = 5 * 60_000;
const FAILING_ALERT_MS = 10 * 60_000;
const READS_PER_REQUEST = 50;
const EMAILS_PER_DAY = 4;
const DAY_MS = 24 * 3_600_000;

export interface RecoveryCheckWorld {
  db: D1Database;
  environment: string;
  readEscape(address: string): Promise<WalletEscape>;
  mailer: { apiKey: string; to: string } | null;
  fetch: typeof fetch;
  now(): number;
}

export const recoveryCheckWorldOf = (env: IdentityEnv): RecoveryCheckWorld => {
  const provider = batchedL2Provider(env);
  return {
    db: env.DB,
    environment: env.ENVIRONMENT,
    readEscape: (address) => readWalletEscape(provider, address),
    mailer: env.ALERT_EMAIL ? { apiKey: env.RESEND_API_KEY, to: env.ALERT_EMAIL } : null,
    fetch,
    now: () => Date.now(),
  };
};

interface WatchedWallet {
  wallet_row: number;
  realms_id: string;
  address: string;
  origin: string;
  rp_id: string;
  recovering_key_x: string | null;
}

interface StandingRecovery {
  wallet: WatchedWallet;
  escape: WalletEscape;
}

export const checkRecoveriesWhenDue = async (world: RecoveryCheckWorld): Promise<void> => {
  try {
    if (await isCheckDue(world)) await checkRecoveries(world);
  } finally {
    await sendRecoveryAlerts(world);
  }
};

const isCheckDue = async ({ db, now }: RecoveryCheckWorld) => {
  const last = await readCheck(db);
  if (!last) return true;
  return now() - last.tried_at >= (last.failing_since === null ? CHECK_EVERY_MS : RETRY_EVERY_MS);
};

const checkRecoveries = async (world: RecoveryCheckWorld) => {
  let wallets: WatchedWallet[];
  let standing: StandingRecovery[];
  try {
    wallets = await watchedWallets(world.db);
    standing = await standingRecoveries(world, wallets);
  } catch (error) {
    await noteFailure(world);
    throw error;
  }
  const notOurs = await withoutOurStart(world.db, standing);
  const totals = `${wallets.length} wallets read, ${standing.length} in recovery, ${notOurs.length} not started here.`;
  await world.db.batch([
    ...notOurs.map(({ wallet, escape }) =>
      queueAlert(
        world.db,
        `recovery:${wallet.address}:${escape.readyAt}`,
        `A wallet is in recovery that we did not start: default_wallets row ${wallet.wallet_row}. ` +
          `Ready ${new Date(escape.readyAt! * 1000).toISOString()}. ${totals}`,
      ),
    ),
    writeCheck(world.db, world.now(), null),
  ]);
};

const standingRecoveries = async (world: RecoveryCheckWorld, wallets: WatchedWallet[]) => {
  const standing: StandingRecovery[] = [];
  for (const chunk of inChunks(wallets, READS_PER_REQUEST)) {
    const escapes = await Promise.all(chunk.map(({ address }) => world.readEscape(address)));
    escapes.forEach((escape, index) => {
      if (isRecoveryStanding(escape)) standing.push({ wallet: chunk[index]!, escape });
    });
  }
  return standing;
};

const withoutOurStart = async (db: D1Database, standing: StandingRecovery[]) => {
  const unmatched = standing.filter((recovery) => !isOurStart(recovery));
  if (unmatched.length === 0) return [];
  const fresh = new Map(
    (
      await watchedWallets(
        db,
        unmatched.map(({ wallet }) => wallet.realms_id),
      )
    ).map((wallet) => [wallet.realms_id, wallet]),
  );
  return unmatched.filter(({ wallet, escape }) => {
    const now = fresh.get(wallet.realms_id);
    return now !== undefined && !isOurStart({ wallet: now, escape });
  });
};

const isOurStart = ({ wallet, escape }: StandingRecovery) =>
  wallet.recovering_key_x !== null &&
  escape.newOwner ===
    passkeySignerGuid({ origin: wallet.origin, rpId: wallet.rp_id, publicKeyX: wallet.recovering_key_x });

const WATCHED = `SELECT d.rowid AS wallet_row, d.realms_id, d.address, d.origin, d.rp_id, r.public_key_x AS recovering_key_x
  FROM default_wallets d LEFT JOIN wallet_recoveries r ON r.realms_id = d.realms_id`;

const watchedWallets = async (db: D1Database, only?: readonly string[]) => {
  if (!only) return (await db.prepare(`${WATCHED} ORDER BY d.rowid`).all<WatchedWallet>()).results;
  const found: WatchedWallet[] = [];
  for (const chunk of inChunks(only)) {
    const { results } = await db
      .prepare(`${WATCHED} WHERE d.realms_id IN (${placeholders(chunk)})`)
      .bind(...chunk)
      .all<WatchedWallet>();
    found.push(...results);
  }
  return found;
};

const noteFailure = async (world: RecoveryCheckWorld) => {
  const now = world.now();
  const since = (await readCheck(world.db))?.failing_since ?? now;
  await world.db.batch([
    writeCheck(world.db, now, since),
    ...(now - since >= FAILING_ALERT_MS
      ? [
          queueAlert(
            world.db,
            `read:${since}`,
            `The wallet recovery check cannot read the wallets since ${new Date(since).toISOString()}.`,
          ),
        ]
      : []),
  ]);
};

const readCheck = (db: D1Database) =>
  db
    .prepare(`SELECT tried_at, failing_since FROM wallet_recovery_check WHERE id = 1`)
    .first<{ tried_at: number; failing_since: number | null }>();

const writeCheck = (db: D1Database, triedAt: number, failingSince: number | null) =>
  db
    .prepare(
      `INSERT INTO wallet_recovery_check (id, tried_at, failing_since) VALUES (1, ?1, ?2)
       ON CONFLICT (id) DO UPDATE SET tried_at = ?1, failing_since = ?2`,
    )
    .bind(triedAt, failingSince);

const queueAlert = (db: D1Database, id: string, line: string) =>
  db.prepare(`INSERT OR IGNORE INTO wallet_recovery_alerts (id, line) VALUES (?, ?)`).bind(id, line);

const sendRecoveryAlerts = async (world: RecoveryCheckWorld) => {
  const { results } = await world.db
    .prepare(
      `SELECT rowid AS number, id, line FROM wallet_recovery_alerts WHERE sent_at IS NULL ORDER BY rowid
       LIMIT max(0, ?1 - (SELECT count(*) FROM wallet_recovery_alerts WHERE sent_at > ?2))`,
    )
    .bind(EMAILS_PER_DAY, world.now() - DAY_MS)
    .all<{ number: number; id: string; line: string }>();
  if (results.length === 0) return;
  if (!world.mailer) return console.error("wallet_recovery_alerts_unconfigured", { waiting: results.length });
  for (const alert of results) {
    try {
      const response = await sendEmail(
        world.mailer.apiKey,
        {
          sender: "Realms status",
          to: world.mailer.to,
          subject: `[${world.environment}] Wallet recovery check`,
          text: `${alert.line}\nWhat it means and the first commands: deploy/first/ON-CALL.md, under Wallet recovery check.`,
          idempotencyKey: `${world.environment}:wallet-recovery:${alert.number}`,
        },
        world.fetch,
      );
      if (!response.ok) throw new Error(`status_${response.status}`);
      await world.db
        .prepare(`UPDATE wallet_recovery_alerts SET sent_at = ? WHERE id = ?`)
        .bind(world.now(), alert.id)
        .run();
    } catch (error) {
      console.error("wallet_recovery_alert_unsent", { alert: alert.number, error: messageOf(error) });
    }
  }
};
