import type { RedeemCodeKind } from "@realms-world/identity";

import type { ValueOperatorPort } from "./fragment-credit";
import { json, readBody } from "./http";
import type { NamedGame, ReadShopEntitlements } from "./shop-game";

export type OperatorCreditKind = "fragments" | "pack" | "seal" | "code";

export interface OperatorCreditRecord {
  id: string;
  realmsId: string;
  chainId: string;
  gameId: number;
  kind: OperatorCreditKind;
  amount: number | null;
  packId: string | null;
  codeKind: RedeemCodeKind | null;
  label: string;
  createdAt: number;
}

export interface AwardCode {
  id: string;
  realmsId: string;
  chainId: string;
  gameId: number;
  kind: RedeemCodeKind;
}

export interface OperatorAwardWorld {
  db: D1Database;
  relay: Pick<ValueOperatorPort, "creditPack" | "grantDirectSeal">;
  readEntitlements: ReadShopEntitlements;
  mintAwardCode: (award: AwardCode) => Promise<void>;
  now: () => number;
}

const HEX_ID = /^0x[0-9a-f]{1,64}$/i;
const CREDIT_ID = /^[!-~]{1,200}$/;
const LABEL = /^[^\u0000-\u001f]{1,80}$/;
const BODY_BYTES = 1024;

interface CreditTarget {
  chainId: string;
  gameId: number;
  realmsId: string;
}

interface CreditBody extends CreditTarget {
  id: string;
  label: string;
}

export const readCreditTarget = (raw: unknown): CreditTarget | null => {
  if (!raw || typeof raw !== "object") return null;
  const { chainId, gameId, realmsId } = raw as Record<string, unknown>;
  if (typeof chainId !== "string" || !HEX_ID.test(chainId)) return null;
  if (typeof gameId !== "number" || !Number.isSafeInteger(gameId) || gameId < 1) return null;
  if (typeof realmsId !== "string" || !HEX_ID.test(realmsId)) return null;
  return { chainId, gameId, realmsId };
};

export const readCreditBody = (raw: unknown): CreditBody | null => {
  const target = readCreditTarget(raw);
  if (!target) return null;
  const { id, label } = raw as Record<string, unknown>;
  if (typeof id !== "string" || !CREDIT_ID.test(id)) return null;
  if (typeof label !== "string" || !LABEL.test(label)) return null;
  return { ...target, id, label };
};

export const readJsonBody = (request: Request): Promise<unknown> =>
  readBody(request, BODY_BYTES)
    .then((text) => JSON.parse(text) as unknown)
    .catch(() => null);

export const relayBodyOf = (raw: unknown): unknown => {
  if (!raw || typeof raw !== "object") return raw;
  const { label: _label, ...rest } = raw as Record<string, unknown>;
  return rest;
};

export const recordOperatorCredit = (
  db: D1Database,
  record: Omit<OperatorCreditRecord, "createdAt">,
  now: number,
  status: "pending" | "done",
) =>
  db
    .prepare(
      `INSERT INTO "operator_credits"
         ("id", "realms_id", "chain_id", "game_id", "kind", "amount", "pack_id", "code_kind", "label", "status", "created_at")
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
       ON CONFLICT("id", "kind", "chain_id", "game_id") DO UPDATE SET "status" = CASE WHEN ?10 = 'done' THEN 'done' ELSE "status" END`,
    )
    .bind(
      record.id,
      record.realmsId,
      record.chainId.toLowerCase(),
      record.gameId,
      record.kind,
      record.amount,
      record.packId,
      record.codeKind,
      record.label,
      status,
      now,
    )
    .run();

export const isOperatorCreditDone = async (
  db: D1Database,
  credit: { id: string; kind: OperatorCreditKind; chainId: string; gameId: number },
): Promise<boolean> =>
  (await db
    .prepare(
      `SELECT 1 FROM "operator_credits"
       WHERE "id" = ?1 AND "kind" = ?2 AND "chain_id" = ?3 AND "game_id" = ?4 AND "status" = 'done'`,
    )
    .bind(credit.id, credit.kind, credit.chainId.toLowerCase(), credit.gameId)
    .first()) !== null;

const markCreditDone = (db: D1Database, award: AwardCode, kind: OperatorCreditKind) =>
  db
    .prepare(
      `UPDATE "operator_credits" SET "status" = 'done'
       WHERE "id" = ?1 AND "kind" = ?2 AND "chain_id" = ?3 AND "game_id" = ?4`,
    )
    .bind(award.id, kind, award.chainId.toLowerCase(), award.gameId)
    .run();

interface CreditRow {
  id: string;
  realmsId: string;
  chainId: string;
  gameId: number;
  kind: OperatorCreditKind;
  amount: number | null;
  packId: string | null;
  codeKind: RedeemCodeKind | null;
  label: string;
  createdAt: number;
}

const CREDIT_COLUMNS = `"id", "realms_id" AS "realmsId", "chain_id" AS "chainId", "game_id" AS "gameId", "kind", "amount",
  "pack_id" AS "packId", "code_kind" AS "codeKind", "label", "created_at" AS "createdAt"`;

const readCreditsWithId = async (db: D1Database, id: string) =>
  (await db.prepare(`SELECT ${CREDIT_COLUMNS} FROM "operator_credits" WHERE "id" = ?`).bind(id).all<CreditRow>())
    .results;

export const readOperatorCredits = async (db: D1Database, realmsId: string): Promise<OperatorCreditRecord[]> =>
  (
    await db
      .prepare(
        `SELECT ${CREDIT_COLUMNS} FROM "operator_credits"
         WHERE "realms_id" = ? AND "status" = 'done' ORDER BY "created_at" DESC, "id"`,
      )
      .bind(realmsId)
      .all<CreditRow>()
  ).results;

const isHeld = async (world: OperatorAwardWorld, award: AwardCode): Promise<boolean> => {
  const game: NamedGame = { chainId: award.chainId, gameId: award.gameId };
  const entitlements = await world.readEntitlements(award.realmsId, game);
  return award.kind === "seal" ? entitlements.sealHeld : entitlements.claimedPacks.has("Welcome");
};

const awardKindOf = (raw: unknown): RedeemCodeKind | null => {
  const kind = (raw as { kind?: unknown } | null)?.kind;
  return kind === "seal" || kind === "welcome-pack" ? kind : null;
};

const kindOfCredit = (record: CreditRow): RedeemCodeKind | null =>
  record.kind === "seal" ? "seal" : record.kind === "pack" ? "welcome-pack" : null;

const isSameAward = (recorded: CreditRow, award: AwardCode): boolean =>
  recorded.realmsId === award.realmsId &&
  recorded.chainId === award.chainId.toLowerCase() &&
  recorded.gameId === award.gameId &&
  (recorded.codeKind ?? kindOfCredit(recorded)) === award.kind;

const decideAward = async (world: OperatorAwardWorld, award: AwardCode): Promise<OperatorCreditKind> =>
  (await isHeld(world, award)) ? "code" : award.kind === "seal" ? "seal" : "pack";

const carryOutAward = async (world: OperatorAwardWorld, award: AwardCode, decision: OperatorCreditKind) => {
  if (decision === "code") {
    await world.mintAwardCode(award);
    return null;
  }
  const credit = { chainId: award.chainId, gameId: award.gameId, realmsId: award.realmsId, id: award.id };
  const answer =
    decision === "seal"
      ? await world.relay.grantDirectSeal(credit)
      : await world.relay.creditPack({ ...credit, packId: "Welcome" });
  return "error" in answer ? answer.error : null;
};

export async function handleOperatorAward(request: Request, world: OperatorAwardWorld): Promise<Response> {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const raw = await readJsonBody(request);
  const body = readCreditBody(raw);
  const kind = awardKindOf(raw);
  if (!body || !kind) return json({ error: "invalid_award" }, 400);
  const award: AwardCode = { id: body.id, realmsId: body.realmsId, chainId: body.chainId, gameId: body.gameId, kind };
  const withId = await readCreditsWithId(world.db, award.id);
  const recorded = withId.find((row) => isSameAward(row, award));
  if (withId.length > 0 && !recorded) return json({ error: "award_id_taken" }, 409);
  const decision = recorded ? recorded.kind : await decideAward(world, award);
  if (!recorded)
    await recordOperatorCredit(
      world.db,
      {
        ...award,
        kind: decision,
        amount: null,
        packId: decision === "pack" ? "Welcome" : null,
        codeKind: decision === "code" ? kind : null,
        label: body.label,
      },
      world.now(),
      "pending",
    );
  const refused = await carryOutAward(world, award, decision);
  if (refused) return json({ error: refused.code }, refused.status);
  await markCreditDone(world.db, award, decision);
  return json({ id: award.id, given: decision === "code" ? "code" : "credit", kind });
}
