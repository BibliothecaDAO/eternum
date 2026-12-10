import { Context, Data, Effect, Layer } from "effect";
import {
  parseNotificationChoices,
  parseNotificationPreferences,
  type NotificationChoices,
} from "@bibliothecadao/notifications";
import { inChunks, placeholders } from "./d1-lists";

const MAX_REVISION = 2147483647;

function createNotificationPreferenceStore(db: D1Database) {
  const read = (owner: string) =>
    Effect.tryPromise({
      try: async () => {
        const row = await db
          .prepare('SELECT "owner", "choices", "revision" FROM "notification_preferences" WHERE "owner" = ?')
          .bind(owner)
          .first<{ owner: string; choices: string; revision: number }>();
        return parseNotificationPreferences(row ? storedPreferences(row) : { owner, choices: {}, revision: 0 });
      },
      catch: (cause) => new NotificationPreferenceStorageError({ operation: "read", cause }),
    });

  const save = (owner: string, choices: NotificationChoices, revision: number) =>
    Effect.tryPromise({
      try: async () => {
        // Revision zero also represents an account that has never saved preferences. Concurrent first saves race on the PK.
        if (revision === 0) {
          const created = await db
            .prepare(
              'INSERT INTO "notification_preferences" ("owner", "choices", "revision") VALUES (?, ?, 1) ON CONFLICT DO NOTHING RETURNING *',
            )
            .bind(owner, JSON.stringify(choices))
            .first<{ owner: string; choices: string; revision: number }>();
          if (created) return parseNotificationPreferences(storedPreferences(created));
        }
        const updated = await db
          .prepare(
            'UPDATE "notification_preferences" SET "choices" = ?, "revision" = "revision" + 1 WHERE "owner" = ? AND "revision" = ? AND "revision" < ? RETURNING *',
          )
          .bind(JSON.stringify(choices), owner, revision, MAX_REVISION)
          .first<{ owner: string; choices: string; revision: number }>();
        return updated ? parseNotificationPreferences(storedPreferences(updated)) : null;
      },
      catch: (cause) => new NotificationPreferenceStorageError({ operation: "save", cause }),
    });
  const choices = (owners: readonly string[]) =>
    Effect.tryPromise({
      try: async () => {
        const choices = new Map<string, NotificationChoices>();
        for (const chunk of inChunks(owners)) {
          const { results } = await db
            .prepare(
              `SELECT "owner", "choices" FROM "notification_preferences" WHERE "owner" IN (${placeholders(chunk)})`,
            )
            .bind(...chunk)
            .all<{ owner: string; choices: string }>();
          for (const row of results) choices.set(row.owner, parseNotificationChoices(JSON.parse(row.choices)));
        }
        return choices;
      },
      catch: (cause) => new NotificationPreferenceStorageError({ operation: "read", cause }),
    });
  return { read, save, choices };
}

const storedPreferences = (row: { owner: string; choices: string; revision: number }) => ({
  owner: row.owner,
  choices: JSON.parse(row.choices),
  revision: row.revision,
});

class NotificationPreferenceStorageError extends Data.TaggedError("NotificationPreferenceStorageError")<{
  readonly operation: "read" | "save";
  readonly cause: unknown;
}> {}

export class NotificationPreferenceStore extends Context.Service<
  NotificationPreferenceStore,
  ReturnType<typeof createNotificationPreferenceStore>
>()("NotificationPreferenceStore") {
  static readonly layer = (db: D1Database) =>
    Layer.sync(NotificationPreferenceStore, () => createNotificationPreferenceStore(db));
}
