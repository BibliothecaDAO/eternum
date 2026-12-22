import {
  buildWalletRecoveryNotification,
  WALLET_RECOVERY_NOTICE_MS,
  type WalletRecoveryNoticeKind,
} from "@bibliothecadao/notifications";
import { Effect } from "effect";

import type { IdentityEnv } from "./env";
import { messageOf } from "./error-message";
import { sendToDevice } from "./push-notifications";
import { PushSubscriptionStore, type PushSubscriptionRow } from "./push-subscription-store";

const PUSHES_PER_PASS = 50;

type QueuedPush = PushSubscriptionRow & {
  attempt: string;
  notice: WalletRecoveryNoticeKind;
  queued_at: number;
};

type AttemptNoticeKind = Exclude<WalletRecoveryNoticeKind, "backup-started">;

export const recoveryNoticeId = (attempt: string, kind: AttemptNoticeKind) =>
  kind === "recovery" ? attempt : `${attempt}-finished`;

export const queueRecoveryPushes = (db: D1Database, realmsId: string, attempt: string, kind: AttemptNoticeKind) =>
  db
    .prepare(
      `INSERT OR IGNORE INTO wallet_recovery_pushes (attempt, subscription_id, realms_id, created_at, kind)
       SELECT ?1, "id", "owner", ?3, ?4 FROM "notification_push_subscriptions" WHERE "owner" = ?2
         AND EXISTS (SELECT 1 FROM wallet_recoveries WHERE realms_id = ?2 AND attempt = ?5)`,
    )
    .bind(recoveryNoticeId(attempt, kind), realmsId, Date.now(), kind, attempt);

export const queueBackupPushes = (db: D1Database, realmsId: string, id: string) =>
  db
    .prepare(
      `INSERT OR IGNORE INTO wallet_recovery_pushes (attempt, subscription_id, realms_id, created_at, kind)
       SELECT ?1, "id", "owner", ?3, 'backup-started' FROM "notification_push_subscriptions" WHERE "owner" = ?2`,
    )
    .bind(id, realmsId, Date.now());

export const deliverRecoveryPushes = async (env: IdentityEnv, now = Date.now()): Promise<void> => {
  await env.DB.prepare(
    `DELETE FROM wallet_recovery_pushes WHERE created_at <= ?1
       OR NOT EXISTS (SELECT 1 FROM "notification_push_subscriptions" s WHERE s."id" = subscription_id AND s."owner" = realms_id)`,
  )
    .bind(now - WALLET_RECOVERY_NOTICE_MS)
    .run();
  const { results } = await env.DB.prepare(
    `SELECT s.*, p.attempt, p.kind AS notice, p.created_at AS queued_at FROM wallet_recovery_pushes p
       JOIN "notification_push_subscriptions" s ON s."id" = p.subscription_id AND s."owner" = p.realms_id
       ORDER BY p.created_at DESC LIMIT ?`,
  )
    .bind(PUSHES_PER_PASS)
    .all<QueuedPush>();
  for (const push of results) await deliver(env, push, now);
};

const deliver = async (env: IdentityEnv, push: QueuedPush, now: number) => {
  try {
    const outcome = await sendToDevice(env, push, {
      version: 1,
      kind: "wallet-recovery",
      subscriptionId: push.id,
      notification: buildWalletRecoveryNotification(
        { kind: push.notice, attempt: push.attempt, owner: push.owner, createdAt: push.queued_at },
        now,
      ),
    });
    if (outcome === "retry") return;
    if (outcome === "expired") await expire(env.DB, push);
    if (outcome === "rejected") console.error("wallet_recovery_push_rejected", { subscriptionId: push.id });
    await env.DB.prepare(`DELETE FROM wallet_recovery_pushes WHERE attempt = ? AND subscription_id = ?`)
      .bind(push.attempt, push.id)
      .run();
  } catch (error) {
    console.error("wallet_recovery_push_failed", { subscriptionId: push.id, error: messageOf(error) });
  }
};

const expire = (db: D1Database, { owner, id }: QueuedPush) =>
  Effect.runPromise(
    Effect.gen(function* () {
      yield* (yield* PushSubscriptionStore).expire(owner, id);
    }).pipe(Effect.provide(PushSubscriptionStore.layer(db))),
  );
