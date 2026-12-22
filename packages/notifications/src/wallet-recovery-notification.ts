import * as Schema from "effect/Schema";
import { sharedWords } from "@bibliothecadao/types";

import { parseNotificationPayload, type LocalNotificationPayload } from "./delivery";
import { lifetimeOf, WALLET_RECOVERY_KIND } from "./notification-kinds";
import { decodeNotification, notificationText, pushOwnerSchema } from "./validation";

export interface WalletRecoveryNotificationInput {
  attempt: string;
  owner: string;
  createdAt: number;
}

export function buildWalletRecoveryNotification(value: unknown, now: number): LocalNotificationPayload {
  const input = decodeNotification(recoveryInputSchema, value, "invalid_wallet_recovery_notification");
  const { title, line } = sharedWords.alerts.pushes.walletRecovery;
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
  attempt: notificationText(100),
  owner: pushOwnerSchema,
  createdAt: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
});
