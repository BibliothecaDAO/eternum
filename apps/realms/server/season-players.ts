import {
  normalizeStarknetAddress,
  profileOfIdentityUser,
  type SeasonOnePlayers,
  type SeasonZeroPlayer,
} from "@realms-world/identity";

import type { IdentityAuth } from "./auth";
import { json, readBody } from "./http";

const BODY_LIMIT = 200_000;
const HEX_FELT = /^0x[0-9a-fA-F]{1,64}$/;

type PlayerRow = [row: number, realmsId: string];
type PlayersTable = "season_zero_players" | "season_one_players";

const ownRowIn = async (table: PlayersTable, request: Request, auth: IdentityAuth, db: D1Database) => {
  const session = await auth.api.getSession({ headers: request.headers });
  return db
    .prepare(`SELECT "row" FROM "${table}" WHERE "realmsId" = ?`)
    .bind(session?.user.realmsId ?? null)
    .first<number>("row");
};

export const handleSeasonZeroPlayer = async (request: Request, auth: IdentityAuth, db: D1Database): Promise<Response> =>
  json({ own: await ownRowIn("season_zero_players", request, auth, db) } satisfies SeasonZeroPlayer);

export const handleSeasonOnePlayers = async (
  request: Request,
  auth: IdentityAuth,
  db: D1Database,
): Promise<Response> => {
  const [named, own] = await Promise.all([
    db
      .prepare(
        `SELECT p."row", u."id", u."name", u."image" FROM "season_one_players" p
         JOIN "user" u ON u."realmsId" = p."realmsId"`,
      )
      .all<{ row: number; id: string; name: string; image: string | null }>(),
    ownRowIn("season_one_players", request, auth, db),
  ]);
  const profiles = named.results.flatMap((user) => {
    const profile = profileOfIdentityUser(user);
    return profile.name === null && profile.portrait === null ? [] : [[user.row, profile] as const];
  });
  return json({ profiles: Object.fromEntries(profiles), own } satisfies SeasonOnePlayers);
};

export const handleKeepSeasonPlayers = async (
  table: PlayersTable,
  request: Request,
  db: D1Database,
): Promise<Response> => {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const players = await readPlayers(request);
  if (!players) return json({ error: "invalid_players" }, 400);
  const [, held] = await db.batch<{ held: number }>([
    db
      .prepare(
        `INSERT INTO "${table}" ("row", "realmsId")
         SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]') FROM json_each(?)
         WHERE json_extract(value, '$[1]') NOT IN (SELECT "realms_id" FROM "account_deletions")
         ON CONFLICT DO NOTHING`,
      )
      .bind(JSON.stringify(players)),
    db.prepare(`SELECT COUNT(*) AS held FROM "${table}"`),
  ]);
  return json({ held: held!.results[0]!.held });
};

const readPlayers = async (request: Request): Promise<PlayerRow[] | null> => {
  try {
    const { players } = JSON.parse(await readBody(request, BODY_LIMIT)) as { players?: unknown };
    return Array.isArray(players) && players.length > 0 && players.every(isPlayerRow)
      ? players.map(([row, realmsId]) => [row, normalizeStarknetAddress(realmsId)])
      : null;
  } catch {
    return null;
  }
};

const isPlayerRow = (entry: unknown): entry is PlayerRow =>
  Array.isArray(entry) &&
  entry.length === 2 &&
  Number.isSafeInteger(entry[0]) &&
  entry[0] > 0 &&
  typeof entry[1] === "string" &&
  HEX_FELT.test(entry[1]);
