import { revokeGameAccess } from "./game-access";
import { SIGN_IN_CODE_LENGTH } from "@realms-world/identity";
import type { User } from "better-auth";
import { APIError } from "better-auth/api";

import { isEscapeStanding, type WalletEscape } from "@realms-world/identity/wallet";
import type { IdentityAuth } from "./auth";
import { readDefaultWallet } from "./default-wallets";
import type { IdentityEnv } from "./env";
import { json, readBody } from "./http";
import { spendSignInCode } from "./wallet-changes";
import { isSessionRefusal, signedInSession } from "./session";
import { PAYOUT_RECEIVER } from "./share-store";

/**
 * DELETE /api/account `{ otp }`: deletes the signed-in Realms account, once an emailed sign-in code (the one a wallet
 * change takes) confirms it. The code is spent first; then one transaction removes or keeps every row the account owns
 * and records the deletion (`account_deletions`). A deleted account has no session, no email, no name and no way in:
 * signing in with the same email later makes a new account with a new Realms id.
 *
 * Chat lives outside that transaction, in the account's inbox, so its end is a second step that can always finish:
 * the inbox is marked deleted and emptied and closes the account's sockets, in the inbox and in every room it joined
 * (chat-inbox.ts `forgetOwner`). The request runs it at once; if it fails or the Worker stops first, the minute cron
 * finishes it from the recorded deletion (`finishAccountDeletions`). Until then the account has no session, so it opens
 * no new socket.
 */
export const handleAccountDeletion = async (
  request: Request,
  auth: IdentityAuth,
  env: Pick<IdentityEnv, "DB" | "CHAT_INBOX">,
  readEscape: (address: string) => Promise<WalletEscape>,
): Promise<Response> => {
  const session = await signedInSession(request, auth);
  if (isSessionRefusal(session)) return json({ error: session.error }, session.status);
  const { user } = session;
  const otp = await readCode(request);
  if (!otp) return json({ error: "invalid_code" }, 400);
  if (await isRecoveryOpen(env.DB, user.realmsId, readEscape)) return json({ error: "DELETE_DURING_RECOVERY" }, 409);
  const refusal = await spendCode(auth, env.DB, user, otp);
  if (refusal) return refusal;
  await env.DB.batch(accountDeletion(env.DB, user, user.realmsId, Date.now()));
  await closeChat(env, user.realmsId);
  return json({ deleted: true });
};

const isRecoveryOpen = async (
  db: D1Database,
  realmsId: string,
  readEscape: (address: string) => Promise<WalletEscape>,
) => {
  const wallet = await readDefaultWallet(db, realmsId);
  if (!wallet) return false;
  const attempt = await db.prepare(`SELECT 1 FROM wallet_recoveries WHERE realms_id = ?`).bind(realmsId).first();
  return attempt !== null || isEscapeStanding(await readEscape(wallet.address));
};

/** The cron's step: closes chat for every deletion whose request stopped before it did (safe to run again). */
export const finishAccountDeletions = async (env: Pick<IdentityEnv, "DB" | "CHAT_INBOX">): Promise<void> => {
  const { results } = await env.DB.prepare(
    `SELECT "realms_id" FROM "account_deletions" WHERE "chat_closed_at" IS NULL LIMIT 50`,
  ).all<{ realms_id: string }>();
  for (const { realms_id } of results) await closeChat(env, realms_id);
};

/** The deleted account's chat ends (its inbox's `forgetOwner`), then the deletion records it; a failure waits for the cron. */
const closeChat = async (env: Pick<IdentityEnv, "DB" | "CHAT_INBOX">, realmsId: string) => {
  try {
    await env.CHAT_INBOX.get(env.CHAT_INBOX.idFromName(realmsId)).forgetOwner(realmsId);
    await env.DB.prepare(`UPDATE "account_deletions" SET "chat_closed_at" = ? WHERE "realms_id" = ?`)
      .bind(Date.now(), realmsId)
      .run();
  } catch (error) {
    console.error("account_deletion_chat_unfinished", realmsId, error);
  }
};

const CODE = new RegExp(`^\\d{${SIGN_IN_CODE_LENGTH}}$`);

const readCode = async (request: Request): Promise<string | null> => {
  try {
    const { otp } = JSON.parse(await readBody(request, 256)) as { otp?: unknown };
    return typeof otp === "string" && CODE.test(otp) ? otp : null;
  } catch {
    return null;
  }
};

/** Spends the account's emailed code; a wrong, expired or spent code answers as the auth service answers it. */
const spendCode = async (auth: IdentityAuth, db: D1Database, user: User, otp: string): Promise<Response | null> => {
  const checkCode = (_context: unknown, email: string, code: string) =>
    auth.api.checkVerificationOTP({ body: { email, otp: code, type: "sign-in" } });
  try {
    await spendSignInCode({ db, checkCode }, await auth.$context, user, otp);
    return null;
  } catch (error) {
    if (error instanceof APIError) return json(error.body ?? {}, error.statusCode);
    throw error;
  }
};

export const DELETED_BY_REALMS_ID = [
  ["game_credentials", "realms_id"],
  ["game_registrations", "realms_id"],
  ["notification_preferences", "owner"],
  ["notification_push_subscriptions", "owner"],
  ["realms_accounts", "realmsId"],
  ["device_sessions", "realmsId"],
  ["revoked_devices", "realmsId"],
  ["account_browsers", "realmsId"],
  ["account_first_touch", "realmsId"],
  ["opening_progress", "owner"],
  ["order_intents", "owner"],
  ["seal_grants", "owner"],
  ["fragment_credits", "owner"],
  ["direct_shop_fulfillments", "owner"],
  ["first_purchase_gifts", "owner"],
  ["news_email_sends", "realmsId"],
  ["wallet_recoveries", "realms_id"],
  ["sponsored_executions", "realms_id"],
  ["wallet_cancels", "realms_id"],
  ["wallet_recovery_pushes", "realms_id"],
  ["wallet_backup_watches", "realms_id"],
  ["operator_credits", "realms_id"],
  ["season_zero_players", "realmsId"],
  ["season_one_players", "realmsId"],
  ["referral_leaders", "realms_id"],
  ["referral_friends", "leader"],
  ["referral_bank", "leader"],
] as const;

/**
 * One transaction: the account's rows removed, its wallet link closed, its `user` row left anonymous, and the deletion
 * recorded with its chat still to close.
 */
export const accountDeletion = (db: D1Database, user: User, realmsId: string, now: number): D1PreparedStatement[] => [
  ...revokeGameAccess(db, realmsId),
  ...DELETED_BY_REALMS_ID.map(([table, column]) =>
    db.prepare(`DELETE FROM "${table}" WHERE "${column}" = ?`).bind(realmsId),
  ),
  db.prepare(`DELETE FROM "share_payouts" WHERE ${PAYOUT_RECEIVER} = ?`).bind(realmsId),
  db
    .prepare(`UPDATE "referral_friends" SET "friend" = NULL, "freed_at" = ? WHERE "friend" = ?`)
    .bind(Math.floor(now / 1000), realmsId),
  db.prepare(`UPDATE "referral_bank" SET "friend" = NULL WHERE "friend" = ?`).bind(realmsId),
  db.prepare(`UPDATE "store_receipts" SET "owner" = NULL WHERE "owner" = ?`).bind(realmsId),
  db.prepare(`DELETE FROM "fragment_quotes" WHERE "owner" = ? AND "transaction_hash" IS NULL`).bind(realmsId),
  db.prepare(`UPDATE "fragment_quotes" SET "owner" = NULL WHERE "owner" = ?`).bind(realmsId),
  db.prepare(`DELETE FROM "external_payment_quotes" WHERE "owner" = ? AND "tx_hash" IS NULL`).bind(realmsId),
  db.prepare(`UPDATE "external_payment_quotes" SET "owner" = NULL WHERE "owner" = ?`).bind(realmsId),
  db.prepare(`UPDATE "refused_payments" SET "owner" = NULL WHERE "owner" = ?`).bind(realmsId),
  db.prepare(`UPDATE "stripe_payment_intents" SET "owner" = NULL WHERE "owner" = ?`).bind(realmsId),
  db.prepare(`DELETE FROM "session" WHERE "userId" = ?`).bind(user.id),
  db.prepare(`DELETE FROM "account" WHERE "userId" = ?`).bind(user.id),
  db.prepare(`DELETE FROM "verification" WHERE "identifier" = ?`).bind(`sign-in-otp-${user.email.toLowerCase()}`),
  db.prepare(`DELETE FROM "wallet_change_notices" WHERE "email" = ?`).bind(user.email),
  db
    .prepare(`UPDATE "wallet_link_history" SET "replaced_at" = ? WHERE "account" = ? AND "replaced_at" IS NULL`)
    .bind(now, realmsId),
  anonymiseUser(db, user.id, now),
  db.prepare(`INSERT INTO "account_deletions" ("realms_id", "deleted_at") VALUES (?, ?)`).bind(realmsId, now),
];

/**
 * The tombstone: its email becomes `deleted:<id>`, which no email sign-in accepts and no mail reaches, and its name its
 * id, which reads as no name chosen.
 */
const anonymiseUser = (db: D1Database, userId: string, now: number) =>
  db
    .prepare(
      `UPDATE "user" SET "email" = 'deleted:' || "id", "emailVerified" = 0, "name" = "id", "image" = NULL,
       "suggestedName" = NULL, "address" = NULL, "walletLinkedAt" = NULL,
       "newsEmailOptOutAt" = ?1, "updatedAt" = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE "id" = ?2`,
    )
    .bind(now, userId);
