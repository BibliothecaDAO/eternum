import { CHAT_RETENTION_MS } from "../../realms/server/chat/chat-objects";
import type { Environment } from "./env";

/** One operator action as the Audit screen lists it. */
export interface AuditRow {
  id: number;
  at: number;
  email: string;
  environment: Environment;
  action: string;
  request: string;
  state: "sent" | "done" | "failed";
  status: number | null;
  response: string | null;
}

const RESPONSE_LIMIT = 1_500_000;
const FORGET_EVERY_MS = 24 * 60 * 60 * 1000;

/**
 * Records each action before it is sent and completes it after, so a call that crashed half-way still shows, as sent.
 */
export class AuditLog {
  constructor(private readonly db: D1Database) {}

  async sent(entry: Pick<AuditRow, "email" | "environment" | "action" | "request">, at: number): Promise<number> {
    const row = await this.db
      .prepare(
        "INSERT INTO actions (at, email, environment, action, request, state) VALUES (?, ?, ?, ?, ?, 'sent') RETURNING id",
      )
      .bind(at, entry.email, entry.environment, entry.action, entry.request)
      .first<{ id: number }>();
    if (!row) throw new Error("Audit row was not written");
    return row.id;
  }

  async answered(id: number, status: number, response: string): Promise<void> {
    await this.db
      .prepare("UPDATE actions SET state = 'done', status = ?, response = ? WHERE id = ?")
      .bind(status, response.slice(0, RESPONSE_LIMIT), id)
      .run();
  }

  async failed(id: number, message: string): Promise<void> {
    await this.db
      .prepare("UPDATE actions SET state = 'failed', response = ? WHERE id = ?")
      .bind(message.slice(0, RESPONSE_LIMIT), id)
      .run();
  }

  async forgetChatText(now: number): Promise<void> {
    await this.db
      .prepare(
        `WITH chat AS (
           SELECT id, response FROM actions
             WHERE state = 'done' AND json_valid(response) AND json_extract(request, '$.room') IS NOT NULL
         )
         UPDATE actions SET response = json_set(chat.response, '$.removed', json((
             SELECT json_group_array(json(value)) FROM json_each(chat.response, '$.removed')
               WHERE json_extract(value, '$.at') > ?1
           )))
           FROM chat WHERE chat.id = actions.id AND EXISTS (
             SELECT 1 FROM json_each(chat.response, '$.removed') WHERE json_extract(value, '$.at') <= ?1
           )`,
      )
      .bind(now - CHAT_RETENTION_MS + FORGET_EVERY_MS)
      .run();
  }

  async latest(limit: number): Promise<AuditRow[]> {
    const { results } = await this.db
      .prepare("SELECT * FROM actions ORDER BY id DESC LIMIT ?")
      .bind(limit)
      .all<AuditRow>();
    return results;
  }
}
