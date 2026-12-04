import { decodeFirstTouch, FIRST_TOUCH_HEADER, FIRST_TOUCH_TAGS, type FirstTouch } from "@realms-world/identity";

const COLUMNS = ["realmsId", "referrer_host", ...FIRST_TOUCH_TAGS, "channel", "at"];

export const firstTouchOf = (request: Request): FirstTouch | null =>
  decodeFirstTouch(request.headers.get(FIRST_TOUCH_HEADER) ?? "");

export const noteFirstTouch = (db: D1Database, realmsId: string, touch: FirstTouch, now: number) =>
  db
    .prepare(
      `INSERT INTO "account_first_touch" (${COLUMNS.map((column) => `"${column}"`).join(", ")})
       VALUES (${COLUMNS.map(() => "?").join(", ")}) ON CONFLICT DO NOTHING`,
    )
    .bind(
      realmsId,
      touch.referrerHost,
      ...FIRST_TOUCH_TAGS.map((tag) => touch.tags[tag] ?? null),
      touch.channel,
      new Date(Math.min(touch.at, now)).toISOString(),
    );
