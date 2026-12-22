import * as Schema from "effect/Schema";
import { sharedWords } from "@bibliothecadao/types";

import { parseNotificationPayload, type LocalNotificationPayload } from "./delivery";
import { lifetimeOf, WALLET_RECOVERY_KIND } from "./notification-kinds";
import { decodeNotification, notificationText, pushOwnerSchema } from "./validation";

const NOTICES = {
  recovery: sharedWords.alerts.pushes.walletRecovery,
  recovered: sharedWords.alerts.pushes.walletRecovered,
  "backup-started": sharedWords.alerts.pushes.walletBackupStarted,
};

export type WalletRecoveryNoticeKind = keyof typeof NOTICES;

export interface WalletRecoveryNotificationInput {
  kind: WalletRecoveryNoticeKind;
  attempt: string;
  owner: string;
  createdAt: number;
}

export function buildWalletRecoveryNotification(value: unknown, now: number): LocalNotificationPayload {
  const input = decodeNotification(recoveryInputSchema, value, "invalid_wallet_recovery_notification");
  const { title, line } = NOTICES[input.kind];
  return parseNotificationPayload(
    {
      version: 1,
      id: `${WALLET_RECOVERY_KIND}:${input.attempt}`,
      owner: input.owner,
      title,
      body: line,
      target: "/",
      createdAt: input.createdAt,
      expiresAt: input.createdAt + lifetimeOf(WALLET_RECOVERY_KIND),
      kind: WALLET_RECOVERY_KIND,
    },
    now,
  );
}

const recoveryInputSchema = Schema.Struct({
  kind: Schema.Literals(["recovery", "recovered", "backup-started"]),
  attempt: notificationText(100),
  owner: pushOwnerSchema,
  createdAt: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
});
