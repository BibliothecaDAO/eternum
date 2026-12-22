import { LEADER_SEAL_CODES } from "@bibliothecadao/types";
import { REFERRAL_LABELS } from "@realms-world/identity";

import { json } from "./http";
import { readJsonBody, recordOperatorCredit, type AwardCode } from "./operator-credits";
import { awardGiftEventId } from "./seal-codes";
import type { ShareWorld } from "./shares";
import type { NamedGame } from "./shop-game";

export interface LeaderOperatorWorld extends Pick<ShareWorld, "db" | "seasonGames"> {
  mintAwardCode: (award: AwardCode) => Promise<void>;
  now: () => number;
}

const HEX_ID = /^0x[0-9a-f]{1,64}$/i;
export const createLeaderStore = (db: D1Database) => {
  const seasonOf = (leader: string) =>
    db
      .prepare(
        `SELECT "chain_id" AS "chainId", "game_id" AS "gameId" FROM "referral_leaders"
         WHERE "realms_id" = ? AND "removed_at" IS NULL ORDER BY "added_at" DESC LIMIT 1`,
      )
      .bind(leader)
      .first<NamedGame>();

  const addLeader = (realmsId: string, season: NamedGame, now: number) =>
    db
      .prepare(
        `INSERT INTO "referral_leaders" ("realms_id", "chain_id", "game_id", "added_at") VALUES (?, ?, ?, ?)
         ON CONFLICT DO UPDATE SET "removed_at" = NULL`,
      )
      .bind(realmsId, season.chainId, season.gameId, now)
      .run();

  const removeLeader = (realmsId: string, now: number) =>
    db
      .prepare('UPDATE "referral_leaders" SET "removed_at" = ? WHERE "realms_id" = ? AND "removed_at" IS NULL')
      .bind(now, realmsId)
      .run();

  const accountNamed = (name: string) =>
    db
      .prepare(
        `SELECT u."realmsId", u."name",
                EXISTS (SELECT 1 FROM "referral_leaders" l
                        WHERE l."realms_id" = u."realmsId" AND l."removed_at" IS NULL) AS "leader"
         FROM "user" u WHERE lower(u."name") = lower(?)`,
      )
      .bind(name)
      .first<{ realmsId: string; name: string; leader: number }>();

  const isAccount = async (realmsId: string) =>
    (await db.prepare('SELECT 1 AS "known" FROM "user" WHERE "realmsId" = ?').bind(realmsId).first()) !== null;

  return { seasonOf, addLeader, removeLeader, accountNamed, isAccount };
};

export async function handleOperatorLeaders(request: Request, world: LeaderOperatorWorld): Promise<Response> {
  if (request.method === "GET") return answerAccountNamed(world, new URL(request.url).searchParams.get("name"));
  const realmsId = readRealmsId(await readJsonBody(request));
  if (!realmsId) return json({ error: "invalid_leader" }, 400);
  const store = createLeaderStore(world.db);
  if (request.method === "DELETE") {
    await store.removeLeader(realmsId, world.now());
    return json({ realmsId, leader: false });
  }
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!(await store.isAccount(realmsId))) return json({ error: "unknown_account" }, 404);
  const [game] = await world.seasonGames();
  if (!game) return json({ error: "no_season_game" }, 409);
  await store.addLeader(realmsId, game, world.now());
  for (const award of leaderCodes(realmsId, game)) await grantLeaderCode(world, award);
  return json({ realmsId, leader: true, codes: LEADER_SEAL_CODES });
}

const answerAccountNamed = async (world: LeaderOperatorWorld, name: string | null) => {
  if (!name) return json({ error: "name_required" }, 400);
  const account = await createLeaderStore(world.db).accountNamed(name);
  if (!account) return json({ error: "unknown_account" }, 404);
  return json({ realmsId: account.realmsId, name: account.name, leader: account.leader === 1 });
};

export const leaderCodeEvents = (realmsId: string, season: NamedGame) =>
  Promise.all(leaderCodes(realmsId, season).map(awardGiftEventId));

const leaderCodes = (realmsId: string, game: NamedGame): AwardCode[] =>
  Array.from({ length: LEADER_SEAL_CODES }, (_, index) => ({
    id: `leader:${realmsId}:${index + 1}`,
    realmsId,
    chainId: game.chainId,
    gameId: game.gameId,
    kind: "seal",
  }));

const grantLeaderCode = async (world: LeaderOperatorWorld, award: AwardCode) => {
  await world.mintAwardCode(award);
  await recordOperatorCredit(
    world.db,
    { ...award, kind: "code", amount: null, packId: null, codeKind: "seal", label: REFERRAL_LABELS.leaderCodes },
    world.now(),
    "done",
  );
};

const readRealmsId = (raw: unknown): string | null => {
  const realmsId = (raw as { realmsId?: unknown } | null)?.realmsId;
  return typeof realmsId === "string" && HEX_ID.test(realmsId) ? realmsId : null;
};
