import * as Schema from "effect/Schema";
import { decodeNotification } from "./validation";
import { isOnByDefault, NOTIFICATION_KINDS, type NotificationKind } from "./notification-kinds";

export type NotificationChoices = Partial<Record<NotificationKind, boolean>>;

export interface NotificationPreferences {
  owner: string;
  choices: NotificationChoices;
  revision: number;
}

const choicesSchema = Schema.Struct(
  Object.fromEntries(NOTIFICATION_KINDS.map((kind) => [kind, Schema.optional(Schema.Boolean)])) as Record<
    NotificationKind,
    Schema.optional<Schema.Boolean>
  >,
);
const preferenceChangeSchema = Schema.Struct({
  choices: choicesSchema,
  revision: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 2147483647 })),
});
const preferencesSchema = Schema.Struct({
  owner: Schema.String.check(Schema.isMinLength(1)),
  ...preferenceChangeSchema.fields,
});

export const pushesKind = (choices: NotificationChoices, kind: NotificationKind): boolean =>
  choices[kind] ?? isOnByDefault(kind);

export const EVERY_KIND_OFF: NotificationChoices = Object.fromEntries(NOTIFICATION_KINDS.map((kind) => [kind, false]));

export function parseNotificationChoices(value: unknown): NotificationChoices {
  return decodeNotification(choicesSchema, value, "invalid_preferences");
}

export function parseNotificationPreferenceChange(value: unknown): { choices: NotificationChoices; revision: number } {
  return decodeNotification(preferenceChangeSchema, value, "invalid_preferences");
}

export function parseNotificationPreferences(value: unknown): NotificationPreferences {
  return decodeNotification(preferencesSchema, value, "invalid_preferences");
}
