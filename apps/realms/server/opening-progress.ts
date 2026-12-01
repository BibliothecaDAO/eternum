import {
  ACCOUNT_OPENING_MOMENTS,
  OPENING_KINDS,
  OPENING_SEASON_PATTERN,
  readOpeningAdditions,
} from "@realms-world/identity";
import { Data, Effect } from "effect";

import type { IdentityAuth } from "./auth";
import { json, readBody } from "./http";

const BODY_BYTES = 4 * 1024;

type OpeningProgress = Record<(typeof OPENING_KINDS)[number], string[]>;

/**
 * GET and POST /api/opening: the signed-in account's opening progress, the moments its interface has opened to and the
 * lines it has been told. A POST adds moments to the account's sets (never removes), so repeating it or sending it
 * from two devices at once ends in the same state.
 */
export function handleOpeningProgress(request: Request, auth: IdentityAuth, db: D1Database): Promise<Response> {
  return Effect.runPromise(
    serveOpeningProgress(request, auth, db).pipe(
      Effect.catchTag("OpeningRequestError", (error) => Effect.succeed(json({ error: error.code }, error.status))),
    ),
  );
}

function serveOpeningProgress(request: Request, auth: IdentityAuth, db: D1Database) {
  return Effect.gen(function* () {
    const session = yield* Effect.tryPromise({
      try: () => auth.api.getSession({ headers: request.headers }),
      catch: () => new OpeningRequestError({ code: "authentication_unavailable", status: 503 }),
    });
    if (!session?.user.realmsId) return json({ error: "unauthorized" }, 401);
    const owner = session.user.realmsId;
    const season = new URL(request.url).searchParams.get("season");
    if (season !== null && !OPENING_SEASON_PATTERN.test(season)) return json({ error: "invalid_season" }, 400);
    if (request.method === "GET") return json(yield* readProgress(db, owner, season));
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json")
      return json({ error: "json_required" }, 415);
    const additions = yield* Effect.tryPromise({
      try: async () => readOpeningAdditions(JSON.parse(await readBody(request, BODY_BYTES))),
      catch: () => new OpeningRequestError({ code: "invalid_opening_progress", status: 400 }),
    });
    if (!additions) return json({ error: "invalid_opening_progress" }, 400);
    if (season === null && OPENING_KINDS.some((kind) => additions[kind].some((moment) => !isAccountMoment(moment))))
      return json({ error: "season_required" }, 400);
    yield* addMoments(db, owner, season, additions);
    return json(yield* readProgress(db, owner, season));
  });
}

const ACCOUNT_SEASON = "";

const isAccountMoment = (moment: string): boolean => (ACCOUNT_OPENING_MOMENTS as readonly string[]).includes(moment);

const readProgress = (db: D1Database, owner: string, season: string | null) =>
  Effect.tryPromise({
    try: async (): Promise<OpeningProgress> => {
      const { results } = await db
        .prepare(
          `SELECT "moment", "kind" FROM "opening_progress"
           WHERE "owner" = ?1 AND ("season" = ?2 OR ("season" = ?3 AND "moment" IN (SELECT "value" FROM json_each(?4))))
           ORDER BY "moment"`,
        )
        .bind(owner, season, ACCOUNT_SEASON, JSON.stringify(ACCOUNT_OPENING_MOMENTS))
        .all<{ moment: string; kind: (typeof OPENING_KINDS)[number] }>();
      const progress: OpeningProgress = { reached: [], seen: [] };
      for (const { moment, kind } of results) progress[kind].push(moment);
      return progress;
    },
    catch: () => new OpeningRequestError({ code: "opening_progress_unavailable", status: 503 }),
  });

const addMoments = (db: D1Database, owner: string, season: string | null, additions: OpeningProgress) =>
  Effect.tryPromise({
    try: async () => {
      const insert = db.prepare(
        'INSERT INTO "opening_progress" ("owner", "season", "moment", "kind") VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING',
      );
      const rows = OPENING_KINDS.flatMap((kind) =>
        additions[kind].map((moment) =>
          insert.bind(owner, isAccountMoment(moment) ? ACCOUNT_SEASON : season, moment, kind),
        ),
      );
      if (rows.length > 0) await db.batch(rows);
    },
    catch: () => new OpeningRequestError({ code: "opening_progress_unavailable", status: 503 }),
  });

class OpeningRequestError extends Data.TaggedError("OpeningRequestError")<{
  readonly code: string;
  readonly status: 400 | 503;
}> {}
