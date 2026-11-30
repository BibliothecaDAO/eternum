import { Data, Effect } from "effect";
import type { SealCodeRefusal } from "@realms-world/identity";

import type { IdentityAuth } from "./auth";
import { directoryShardOf } from "./directory";
import {
  deriveGiftSealCode,
  deriveSealCodes,
  formatSealCode,
  readSealCode,
  SEAL_CODE_LABEL_PATTERN,
  sealCodeHash,
} from "./public-codes";
import { isPermanentRelayRefusal } from "./fragment-credit";
import { json, readBody } from "./http";
import type { IdentityEnv } from "./env";
import { accountKey, playerAccounts } from "./player-accounts";
import {
  enteredGamesOf,
  namedGame,
  openSeasonGames,
  shopEntitlementsOf,
  type EnteredGames,
  type NamedGame,
  type ReadShopEntitlements,
} from "./shop-game";

const BODY_BYTES = 256;
const OPERATOR_BODY_BYTES = 1024;
const MAX_SEAL_CODE_MINT_COUNT = 200;
const ROWS_PER_INSERT = 25;
const GIFT_ROWS_PER_INSERT = 15;
const GIFT_SEAL_LABEL = "gift-seal";
const GIFT_EVENT_PATTERN = /^gift:(0x[0-9a-f]+):(\d+):(\d+)$/;
const HERALD_TIMEOUT_MS = 5_000;

export interface SealCodeWorld {
  db: D1Database;
  enteredGames: EnteredGames;
  readEntitlements?: ReadShopEntitlements | undefined;
  grantSeal: (game: NamedGame, realmsId: string) => Promise<Response>;
}

export const sealCodeWorldOf = (
  env: Pick<IdentityEnv, "DB" | "GUARDIAN" | "VALUE_RELAY" | "OPERATOR_TOKEN">,
  fetchShard: typeof fetch,
): SealCodeWorld => {
  const now = () => Math.floor(Date.now() / 1000);
  return {
    db: env.DB,
    enteredGames: enteredGamesOf(env, fetchShard, now),
    readEntitlements: shopEntitlementsOf(env, now),
    grantSeal: (game, realmsId) =>
      env.VALUE_RELAY.fetch("https://value-relay/api/value/operator/seal", {
        method: "POST",
        redirect: "manual",
        headers: { authorization: `Bearer ${env.OPERATOR_TOKEN}`, "content-type": "application/json" },
        body: JSON.stringify({ ...game, realmsId }),
      }),
  };
};

export async function deliverQueuedSealGrants(world: SealCodeWorld): Promise<void> {
  const queued = await world.db
    .prepare('SELECT "owner" FROM "seal_grants" ORDER BY "queued_at"')
    .all<{ owner: string }>();
  for (const { owner } of queued.results) await deliverSealGrant(world, owner);
}

export function handleSealCode(request: Request, auth: IdentityAuth, world: SealCodeWorld): Promise<Response> {
  return Effect.runPromise(
    serveSealCode(request, auth, world).pipe(
      Effect.catchTag("SealCodeError", (error) => Effect.succeed(json({ error: error.code }, error.status))),
    ),
  );
}

function serveSealCode(request: Request, auth: IdentityAuth, world: SealCodeWorld) {
  return Effect.gen(function* () {
    const { db } = world;
    const session = yield* Effect.tryPromise({
      try: () => auth.api.getSession({ headers: request.headers }),
      catch: () => new SealCodeError({ code: "authentication_unavailable", status: 503 }),
    });
    if (!session?.user.realmsId) return json({ error: "unauthorized" }, 401);
    const owner = session.user.realmsId;
    if (request.method === "GET") return json({ held: yield* holdsCode(db, owner) });
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json")
      return json({ error: "json_required" }, 415);
    const code = yield* Effect.tryPromise({
      try: async () => readSealCode((JSON.parse(await readBody(request, BODY_BYTES)) as { code?: unknown }).code),
      catch: () => new SealCodeError({ code: "invalid_code", status: 400 }),
    });
    if (code === null) return refuse("invalid_code", 400);
    const alreadyCode = yield* holdsCode(db, owner);
    const precheck = alreadyCode
      ? ({ kind: "skip" } as const)
      : yield* Effect.promise(() => checkExistingSeals(world, owner));
    if (precheck.kind === "already_held") return json({ error: "seal_already_held" }, 409);
    yield* holdCode(db, owner, code);
    if (!(yield* holdsCode(db, owner))) return refuse("code_unavailable", 410);
    yield* sealStorage(() =>
      db
        .prepare('INSERT OR IGNORE INTO "seal_grants" ("owner", "queued_at") VALUES (?, ?)')
        .bind(owner, Math.floor(Date.now() / 1000))
        .run(),
    );
    if (precheck.kind !== "unavailable") {
      yield* Effect.promise(() =>
        deliverSealGrant(world, owner, precheck.kind === "games" ? precheck.games : undefined),
      );
    }
    return json({ held: true });
  });
}

type SealPrecheck =
  | { readonly kind: "skip" }
  | { readonly kind: "already_held" }
  | { readonly kind: "games"; readonly games: readonly NamedGame[] }
  | { readonly kind: "unavailable" };

const checkExistingSeals = async (world: SealCodeWorld, owner: string): Promise<SealPrecheck> => {
  if (!world.readEntitlements) return { kind: "skip" };
  let games: NamedGame[];
  try {
    games = await world.enteredGames(owner);
  } catch (error) {
    console.warn("[seal-code] a held code's Seal waits for the next cron", owner, error);
    return { kind: "unavailable" };
  }
  if (games.length === 0) return { kind: "games", games };
  try {
    const entitlements = await Promise.all(games.map((game) => world.readEntitlements!(owner, game)));
    if (entitlements.every((entry) => entry.sealHeld)) return { kind: "already_held" };
  } catch (error) {
    console.warn("[seal-code] on-chain Seal check unavailable during code redeem", owner, error);
  }
  return { kind: "games", games };
};

const refuse = (refusal: SealCodeRefusal, status: 400 | 410) => json({ error: refusal }, status);

export const holdsSeal = async (db: D1Database, owner: string) =>
  (await db.prepare('SELECT 1 FROM "seal_codes" WHERE "owner" = ?').bind(owner).first()) !== null;

const deliverSealGrant = async (world: SealCodeWorld, owner: string, prefetched?: readonly NamedGame[]) => {
  try {
    const games = prefetched ?? (await world.enteredGames(owner));
    let waiting = false;
    for (const game of games) {
      const sent = await world.grantSeal(game, owner).catch((error) => {
        console.warn("[seal-code] a held code's Seal waits for the next cron", owner, game.gameId, error);
        return null;
      });
      if (!sent) {
        waiting = true;
        continue;
      }
      if (sent.ok || (await isPermanentRelayRefusal(sent))) continue;
      waiting = true;
      console.warn("[seal-code] a held code's Seal waits for the next cron", owner, game.gameId, sent.status);
    }
    if (!waiting) await world.db.prepare('DELETE FROM "seal_grants" WHERE "owner" = ?').bind(owner).run();
  } catch (error) {
    console.warn("[seal-code] a held code's Seal waits for the next cron", owner, error);
  }
};

const holdsCode = (db: D1Database, owner: string) => sealStorage(() => holdsSeal(db, owner));

const holdCode = (db: D1Database, owner: string, code: string) =>
  sealStorage(async () => {
    const now = Math.floor(Date.now() / 1000);
    return db
      .prepare(
        `UPDATE "seal_codes" SET "owner" = ?1, "redeemed_at" = ?2
         WHERE "code_hash" = ?3 AND "owner" IS NULL AND ("expires_at" IS NULL OR "expires_at" > ?2)
         AND NOT EXISTS (SELECT 1 FROM "seal_codes" WHERE "owner" = ?1)`,
      )
      .bind(owner, now, await sealCodeHash(code))
      .run();
  });

const sealStorage = <T>(read: () => Promise<T>) =>
  Effect.tryPromise({ try: read, catch: () => new SealCodeError({ code: "seal_codes_unavailable", status: 503 }) });

class SealCodeError extends Data.TaggedError("SealCodeError")<{
  readonly code: string;
  readonly status: 400 | 503;
}> {}

interface SealCodeLabelSummaryRow {
  label: string;
  issued: number;
  redeemed: number;
  remaining: number;
  expired: number;
}

export async function handleOperatorSealCodes(
  request: Request,
  db: D1Database,
  secret: string,
  now: () => number = () => Math.floor(Date.now() / 1000),
): Promise<Response> {
  if (request.method === "GET") return summarizeSealCodes(db, now());
  if (request.method === "POST") return mintOperatorSealCodes(request, db, secret, now());
  return json({ error: "method_not_allowed" }, 405);
}

const summarizeSealCodes = async (db: D1Database, now: number): Promise<Response> => {
  try {
    const rows = await db
      .prepare(
        `SELECT
           "label",
           COUNT(*) AS "issued",
           SUM(CASE WHEN "owner" IS NOT NULL THEN 1 ELSE 0 END) AS "redeemed",
           SUM(CASE WHEN "owner" IS NULL AND ("expires_at" IS NULL OR "expires_at" > ?1) THEN 1 ELSE 0 END) AS "remaining",
           SUM(CASE WHEN "owner" IS NULL AND "expires_at" IS NOT NULL AND "expires_at" <= ?1 THEN 1 ELSE 0 END) AS "expired"
         FROM "seal_codes"
         GROUP BY "label"
         ORDER BY "label" ASC`,
      )
      .bind(now)
      .all<SealCodeLabelSummaryRow>();
    return json({
      labels: rows.results.map((row) => ({
        label: row.label,
        issued: Number(row.issued),
        redeemed: Number(row.redeemed),
        remaining: Number(row.remaining),
        expired: Number(row.expired),
      })),
    });
  } catch {
    return json({ error: "seal_codes_unavailable" }, 503);
  }
};

const mintOperatorSealCodes = async (
  request: Request,
  db: D1Database,
  secret: string,
  now: number,
): Promise<Response> => {
  if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json")
    return json({ error: "json_required" }, 415);
  const parsed = await readMintOrder(request, now);
  if ("error" in parsed) return json({ error: parsed.error }, 400);
  try {
    const existing = (
      await db
        .prepare('SELECT "code_hash" AS "codeHash", "expires_at" AS "expiresAt" FROM "seal_codes" WHERE "label" = ?1')
        .bind(parsed.label)
        .all<{ codeHash: string; expiresAt: number | null }>()
    ).results;
    if (existing.length > 0 && existing.some((row) => row.expiresAt !== parsed.expiresAt))
      return json({ error: "label_expiry_mismatch" }, 409);
    const derivedCount = Math.max(parsed.count, existing.length);
    const allRawCodes = await deriveSealCodes(parsed.label, derivedCount, secret);
    const allHashes = await Promise.all(allRawCodes.map((code) => sealCodeHash(code)));
    if (existing.length > 0) {
      const derivedHashes = new Set(allHashes);
      if (existing.some((row) => !derivedHashes.has(row.codeHash))) return json({ error: "label_key_mismatch" }, 409);
    }
    const rawCodes = allRawCodes.slice(0, parsed.count);
    const hashes = allHashes.slice(0, parsed.count);
    await db.batch(buildInsertStatements(db, hashes, parsed.label, parsed.expiresAt));
    return json({ label: parsed.label, expiresAt: parsed.expiresAt, codes: rawCodes.map(formatSealCode) }, 201);
  } catch {
    return json({ error: "seal_codes_unavailable" }, 503);
  }
};

const readMintOrder = async (
  request: Request,
  now: number,
): Promise<{ label: string; count: number; expiresAt: number | null } | { error: string }> => {
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(await readBody(request, OPERATOR_BODY_BYTES));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { error: "invalid_body" };
    body = parsed as Record<string, unknown>;
  } catch {
    return { error: "invalid_body" };
  }
  if (typeof body.label !== "string" || !SEAL_CODE_LABEL_PATTERN.test(body.label)) return { error: "invalid_label" };
  if (
    typeof body.count !== "number" ||
    !Number.isInteger(body.count) ||
    body.count < 1 ||
    body.count > MAX_SEAL_CODE_MINT_COUNT
  )
    return { error: "invalid_count" };
  if (body.expiresAt !== undefined && body.expiresAt !== null) {
    if (typeof body.expiresAt !== "number" || !Number.isSafeInteger(body.expiresAt) || body.expiresAt <= now)
      return { error: "invalid_expiry" };
    return { label: body.label, count: body.count, expiresAt: body.expiresAt };
  }
  return { label: body.label, count: body.count, expiresAt: null };
};

const buildInsertStatements = (
  db: D1Database,
  hashes: string[],
  label: string,
  expiresAt: number | null,
): D1PreparedStatement[] => {
  const statements: D1PreparedStatement[] = [];
  for (let start = 0; start < hashes.length; start += ROWS_PER_INSERT) {
    const chunk = hashes.slice(start, start + ROWS_PER_INSERT);
    const placeholders = chunk.map(() => "(?, ?, ?)").join(", ");
    const params: (string | number | null)[] = [];
    for (const codeHash of chunk) params.push(codeHash, label, expiresAt);
    statements.push(
      db
        .prepare(
          `INSERT INTO "seal_codes" ("code_hash", "label", "expires_at") VALUES ${placeholders} ON CONFLICT DO NOTHING`,
        )
        .bind(...params),
    );
  }
  return statements;
};

interface GiftSealTarget extends NamedGame {
  shardUrl: string;
}

export interface GiftSealWorld {
  db: D1Database;
  secret: string;
  buyerAccount: (realmsId: string) => Promise<string>;
  targetsFor: (game: NamedGame | null) => Promise<GiftSealTarget[]>;
  fetchShard: typeof fetch;
}

export const giftSealWorldOf = (
  env: Pick<IdentityEnv, "DB" | "GUARDIAN" | "OPERATOR_TOKEN">,
  fetchShard: typeof fetch,
  now: () => number = () => Math.floor(Date.now() / 1000),
): GiftSealWorld => {
  const accountOf = playerAccounts(env);
  return {
    db: env.DB,
    secret: env.OPERATOR_TOKEN,
    buyerAccount: accountOf,
    targetsFor: async (game) => {
      if (game) {
        const shard = await directoryShardOf(env.DB, game.chainId);
        return shard ? [{ ...game, shardUrl: shard.url }] : [];
      }
      return openSeasonGames(env, fetchShard, now());
    },
    fetchShard,
  };
};

interface HeraldGiftSealPurchase {
  id: string;
  buyer: string;
}

interface StoredGiftSealRow {
  codeHash: string;
  giftEventId: string;
  redeemedAt: number | null;
}

export async function handleGiftedSealCodes(
  request: Request,
  auth: IdentityAuth,
  world: GiftSealWorld,
): Promise<Response> {
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  let session: Awaited<ReturnType<IdentityAuth["api"]["getSession"]>>;
  try {
    session = await auth.api.getSession({ headers: request.headers });
  } catch {
    return json({ error: "authentication_unavailable" }, 503);
  }
  const owner = session?.user.realmsId;
  if (!owner) return json({ error: "unauthorized" }, 401);
  const requested = readRequestedGiftGame(new URL(request.url));
  if (requested === "invalid") return json({ error: "invalid_game" }, 400);
  try {
    await syncBuyerGiftSeals(world, owner, requested);
    const gifts = await readBuyerGiftSeals(world, owner, requested);
    return json({ gifts });
  } catch {
    return json({ error: "gift_seals_unavailable" }, 503);
  }
}

const readRequestedGiftGame = (url: URL): NamedGame | null | "invalid" => {
  const chain = url.searchParams.get("chain");
  const game = url.searchParams.get("game");
  if (chain === null && game === null) return null;
  return namedGame(chain, game) ?? "invalid";
};

const giftEventIdOf = (chainId: string, gameId: number, purchaseId: string) =>
  `gift:${chainId}:${gameId}:${purchaseId}`;

const syncBuyerGiftSeals = async (world: GiftSealWorld, owner: string, requested: NamedGame | null): Promise<void> => {
  const targets = await world.targetsFor(requested);
  if (targets.length === 0) return;
  const buyerAccount = await world.buyerAccount(owner);
  const canonicalBuyer = accountKey(buyerAccount);
  const pending: { codeHash: string; eventId: string }[] = [];
  for (const target of targets) {
    const purchases = await fetchConfirmedGiftSeals(world.fetchShard, target, buyerAccount, canonicalBuyer);
    for (const purchase of purchases) {
      const eventId = giftEventIdOf(target.chainId, target.gameId, purchase.id);
      const code = await deriveGiftSealCode(world.secret, eventId);
      pending.push({ codeHash: await sealCodeHash(readSealCode(code)!), eventId });
    }
  }
  if (pending.length > 0) await world.db.batch(buildGiftInsertStatements(world.db, pending, owner));
};

const fetchConfirmedGiftSeals = async (
  fetchShard: typeof fetch,
  target: GiftSealTarget,
  buyerAccount: string,
  canonicalBuyer: string,
): Promise<HeraldGiftSealPurchase[]> => {
  const url = new URL(`/games/${target.gameId}/gift-seals`, target.shardUrl);
  url.searchParams.set("buyer", buyerAccount);
  const response = await fetchShard(url, { redirect: "manual", signal: AbortSignal.timeout(HERALD_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`gift_seals_http_${response.status}`);
  const payload = (await response.json()) as {
    confirmed_block?: unknown;
    game_id?: unknown;
    purchases?: unknown;
  };
  if (
    typeof payload.confirmed_block !== "number" ||
    !Number.isInteger(payload.confirmed_block) ||
    payload.confirmed_block < 0
  )
    throw new Error("gift_seals_missing_confirmed_block");
  if (BigInt(String(payload.game_id ?? "")) !== BigInt(target.gameId)) throw new Error("gift_seals_wrong_game");
  if (!Array.isArray(payload.purchases)) throw new Error("gift_seals_invalid_purchases");
  const verified: HeraldGiftSealPurchase[] = [];
  for (const entry of payload.purchases) {
    if (!entry || typeof entry !== "object") throw new Error("gift_seals_invalid_entry");
    const { id, buyer } = entry as { id?: unknown; buyer?: unknown };
    if (typeof id !== "string" || !/^\d+$/.test(id) || typeof buyer !== "string")
      throw new Error("gift_seals_invalid_entry");
    if (accountKey(buyer) !== canonicalBuyer) throw new Error("gift_seals_buyer_mismatch");
    verified.push({ id, buyer });
  }
  return verified;
};

const buildGiftInsertStatements = (
  db: D1Database,
  rows: { codeHash: string; eventId: string }[],
  giftedBy: string,
): D1PreparedStatement[] => {
  const statements: D1PreparedStatement[] = [];
  for (let start = 0; start < rows.length; start += GIFT_ROWS_PER_INSERT) {
    const chunk = rows.slice(start, start + GIFT_ROWS_PER_INSERT);
    const placeholders = chunk.map(() => "(?, ?, NULL, ?, ?)").join(", ");
    const params: string[] = [];
    for (const row of chunk) params.push(row.codeHash, GIFT_SEAL_LABEL, row.eventId, giftedBy);
    statements.push(
      db
        .prepare(
          `INSERT INTO "seal_codes" ("code_hash", "label", "expires_at", "gift_event_id", "gifted_by") VALUES ${placeholders} ON CONFLICT("gift_event_id") DO NOTHING`,
        )
        .bind(...params),
    );
  }
  return statements;
};

const readBuyerGiftSeals = async (world: GiftSealWorld, owner: string, requested: NamedGame | null) => {
  const rows = (
    await world.db
      .prepare(
        `SELECT "code_hash" AS "codeHash", "gift_event_id" AS "giftEventId", "redeemed_at" AS "redeemedAt"
         FROM "seal_codes"
         WHERE "gifted_by" = ?1 AND "gift_event_id" IS NOT NULL`,
      )
      .bind(owner)
      .all<StoredGiftSealRow>()
  ).results;
  const parsed = rows
    .map((row) => ({ row, event: parseGiftEventId(row.giftEventId) }))
    .filter((item): item is { row: StoredGiftSealRow; event: ParsedGiftEvent } => item.event !== null)
    .filter(
      ({ event }) => requested === null || (event.chainId === requested.chainId && event.gameId === requested.gameId),
    )
    .sort((left, right) => compareGiftEvents(left.event, right.event));
  return Promise.all(
    parsed.map(async ({ row, event }) => {
      if (row.redeemedAt !== null) {
        return {
          eventId: event.eventId,
          chainId: event.chainId,
          gameId: event.gameId,
          purchaseId: event.purchaseId,
          redeemed: true,
          redeemedAt: row.redeemedAt,
          code: null,
        };
      }
      const derived = await deriveGiftSealCode(world.secret, event.eventId);
      const derivedHash = await sealCodeHash(readSealCode(derived)!);
      if (derivedHash !== row.codeHash) {
        const refreshed = await refreshUnredeemedGiftHash(world.db, event.eventId, derivedHash);
        if (refreshed !== null) {
          return {
            eventId: event.eventId,
            chainId: event.chainId,
            gameId: event.gameId,
            purchaseId: event.purchaseId,
            redeemed: true,
            redeemedAt: refreshed,
            code: null,
          };
        }
      }
      return {
        eventId: event.eventId,
        chainId: event.chainId,
        gameId: event.gameId,
        purchaseId: event.purchaseId,
        redeemed: false,
        redeemedAt: null,
        code: derived,
      };
    }),
  );
};

const refreshUnredeemedGiftHash = async (db: D1Database, eventId: string, codeHash: string): Promise<number | null> => {
  const result = await db
    .prepare('UPDATE "seal_codes" SET "code_hash" = ?1 WHERE "gift_event_id" = ?2 AND "owner" IS NULL')
    .bind(codeHash, eventId)
    .run();
  if ((result.meta?.changes ?? 0) > 0) return null;
  const current = await db
    .prepare('SELECT "redeemed_at" AS "redeemedAt" FROM "seal_codes" WHERE "gift_event_id" = ?1')
    .bind(eventId)
    .first<{ redeemedAt: number | null }>();
  if (current?.redeemedAt !== null && current?.redeemedAt !== undefined) return current.redeemedAt;
  throw new Error("gift_seal_refresh_failed");
};

interface ParsedGiftEvent {
  eventId: string;
  chainId: string;
  gameId: number;
  purchaseId: string;
}

const parseGiftEventId = (eventId: string): ParsedGiftEvent | null => {
  const match = GIFT_EVENT_PATTERN.exec(eventId);
  if (!match) return null;
  const gameId = Number(match[2]);
  if (!Number.isSafeInteger(gameId)) return null;
  return { eventId, chainId: match[1]!, gameId, purchaseId: match[3]! };
};

const compareGiftEvents = (left: ParsedGiftEvent, right: ParsedGiftEvent): number => {
  if (left.chainId !== right.chainId) return left.chainId.localeCompare(right.chainId);
  if (left.gameId !== right.gameId) return left.gameId - right.gameId;
  const a = BigInt(left.purchaseId);
  const b = BigInt(right.purchaseId);
  return a < b ? -1 : a > b ? 1 : 0;
};
