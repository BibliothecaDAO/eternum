import { orders, ordersOfAspect, type AspectId } from "@bibliothecadao/types";
import { Data, Effect } from "effect";

import type { IdentityAuth } from "./auth";
import { json, readBody } from "./http";
import type { CalendarSeason, ReadSeason } from "./launch-calendar";
import { signedInRealmsId } from "./session";

const BODY_BYTES = 256;

type OrderIntent = { order: number | null; members: Record<number, number> };

export function handleOrderIntent(
  request: Request,
  auth: IdentityAuth,
  db: D1Database,
  readSeason: ReadSeason,
): Promise<Response> {
  return Effect.runPromise(
    serveOrderIntent(request, auth, db, readSeason).pipe(
      Effect.catchTag("OrderIntentError", (error) => Effect.succeed(json({ error: error.code }, error.status))),
    ),
  );
}

function serveOrderIntent(request: Request, auth: IdentityAuth, db: D1Database, readSeason: ReadSeason) {
  return Effect.gen(function* () {
    const owner = yield* Effect.promise(() => signedInRealmsId(request, auth));
    const signedIn = typeof owner === "string";
    if (request.method === "GET")
      return json(yield* readIntent(db, signedIn ? owner : null, yield* calendarSeason(readSeason)));
    if (!signedIn) return owner;
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json")
      return json({ error: "json_required" }, 415);
    const order = yield* Effect.tryPromise({
      try: async () => catalogOrder(JSON.parse(await readBody(request, BODY_BYTES))),
      catch: () => new OrderIntentError({ code: "invalid_order", status: 400 }),
    });
    if (order === null) return json({ error: "invalid_order" }, 400);
    const season = yield* calendarSeason(readSeason);
    if (season === null) return json({ error: "no_season" }, 409);
    yield* chooseOrder(db, owner, order, season);
    const intent = yield* readIntent(db, owner, season);
    if (intent.order !== order) return json({ error: "aspect_chosen" }, 409);
    return json(intent);
  });
}

const calendarSeason = (readSeason: ReadSeason) =>
  Effect.tryPromise({
    try: readSeason,
    catch: () => new OrderIntentError({ code: "calendar_unavailable", status: 503 }),
  });

const catalogOrder = (value: unknown): number | null => {
  const order = (value as { order?: unknown } | null)?.order;
  return orders.some(({ orderId, aspect }) => orderId === order && aspect !== null) ? (order as number) : null;
};

const readIntent = (db: D1Database, owner: string | null, season: CalendarSeason | null) =>
  Effect.tryPromise({
    try: async (): Promise<OrderIntent> => {
      if (season === null) return { order: null, members: {} };
      const { results } = await db
        .prepare('SELECT "order", COUNT(*) AS "members" FROM "order_intents" WHERE "season" = ? GROUP BY "order"')
        .bind(season.number)
        .all<{ order: number; members: number }>();
      return {
        order: owner === null ? null : await keptOrder(db, owner, season.number),
        members: Object.fromEntries(results.map(({ order, members }) => [order, members])),
      };
    },
    catch: () => new OrderIntentError({ code: "order_intent_unavailable", status: 503 }),
  });

const chooseOrder = (db: D1Database, owner: string, order: number, season: CalendarSeason) =>
  Effect.tryPromise({
    try: () =>
      db
        .prepare(
          `INSERT INTO "order_intents" ("owner", "order", "chosen_at", "season") VALUES (?, ?, ?, ?)
           ON CONFLICT ("owner") DO UPDATE SET
             "order" = excluded."order",
             "chosen_at" = CASE WHEN "order_intents"."season" = excluded."season"
               THEN "order_intents"."chosen_at" ELSE excluded."chosen_at" END,
             "season" = excluded."season"
           WHERE "order_intents"."season" <> excluded."season"
             OR "order_intents"."order" IN (SELECT value FROM json_each(?))`,
        )
        .bind(
          owner,
          order,
          Date.now(),
          season.number,
          JSON.stringify(Date.now() < season.startsAt ? anyOrder() : sameAspectOrders(order)),
        )
        .run(),
    catch: () => new OrderIntentError({ code: "order_intent_unavailable", status: 503 }),
  });

const anyOrder = () => orders.filter(({ aspect }) => aspect !== null).map(({ orderId }) => orderId);

const aspectOf = (order: number) => {
  const aspect = orders.find(({ orderId }) => orderId === order)?.aspect;
  if (!aspect) throw new Error(`Order ${order} plays for no Aspect`);
  return aspect;
};

const sameAspectOrders = (order: number) => ordersOfAspect(aspectOf(order)).map(({ orderId }) => orderId);

const keptOrder = async (db: D1Database, owner: string, season: number): Promise<number | null> =>
  (
    await db
      .prepare('SELECT "order" FROM "order_intents" WHERE "owner" = ? AND "season" = ?')
      .bind(owner, season)
      .first<{ order: number }>()
  )?.order ?? null;

export const intendedAspect = async (db: D1Database, owner: string, season: number): Promise<AspectId | null> => {
  const kept = await keptOrder(db, owner, season);
  return orders.find(({ orderId }) => orderId === kept)?.aspect ?? null;
};

export const inviteSide = async (db: D1Database, sharer: string, aspect: AspectId, season: number) => {
  const counted = await db
    .prepare(
      'SELECT COUNT(*) AS "members" FROM "order_intents" WHERE "season" = ? AND "order" IN (SELECT value FROM json_each(?))',
    )
    .bind(season, JSON.stringify(ordersOfAspect(aspect).map(({ orderId }) => orderId)))
    .first<{ members: number }>();
  return { order: await keptOrder(db, sharer, season), members: counted?.members ?? 0 };
};

class OrderIntentError extends Data.TaggedError("OrderIntentError")<{
  readonly code: string;
  readonly status: 400 | 503;
}> {}
