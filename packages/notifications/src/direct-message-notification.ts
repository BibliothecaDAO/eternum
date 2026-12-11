import { parseNotificationPayload, type LocalNotificationPayload } from "./delivery";
import { lifetimeOf } from "./notification-kinds";
import * as Schema from "effect/Schema";
import { sharedWords } from "@bibliothecadao/types";
import { decodeNotification, notificationText, pushOwnerSchema } from "./validation";

export interface DirectMessageNotificationInput {
  messageId: string;
  threadId: string;
  recipientOwner: string;
  senderDisplayName?: string;
  createdAt: number;
}

/** Builds a privacy-safe DM alert: sender context is visible, private message text is not. */
export function buildDirectMessageNotification(value: unknown, now: number): LocalNotificationPayload {
  const input = parseDirectMessageNotificationInput(value);
  const copy = sharedWords.alerts.pushes.directMessage(input.senderDisplayName);
  return parseNotificationPayload(
    {
      version: 1,
      id: `direct-message:${input.messageId}`,
      tag: `direct-thread:${input.threadId}`,
      owner: input.recipientOwner,
      title: copy.title,
      body: copy.line,
      target: "/",
      createdAt: input.createdAt,
      expiresAt: input.createdAt + lifetimeOf("direct-message"),
      kind: "direct-message",
    },
    now,
  );
}

const directMessageInputSchema = Schema.Struct({
  messageId: notificationText(100),
  threadId: notificationText(200),
  recipientOwner: pushOwnerSchema,
  senderDisplayName: Schema.optional(notificationText(64)),
  createdAt: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
});

export function parseDirectMessageNotificationInput(value: unknown): DirectMessageNotificationInput {
  return decodeNotification(directMessageInputSchema, value, "invalid_direct_message_notification");
}
