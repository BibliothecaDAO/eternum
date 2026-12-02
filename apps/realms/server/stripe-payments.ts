import { FRAGMENTS_A_DAY } from "@bibliothecadao/types";
import { isCardPayable } from "@bibliothecadao/eternum/game-client";

import type { IdentityAuth } from "./auth";
import { stripeCredentialsOf, type IdentityEnv, type StripeCredentials } from "./env";
import {
  creditFragmentsOf,
  creditPackOf,
  grantDirectSealOf,
  type DirectSealGrant,
  type FragmentCredit,
  type PackCredit,
} from "./fragment-credit";
import {
  atomicFragmentReceiptStatements,
  DAY_SECONDS,
  deliverFragmentCredits,
  fragmentsReservedOn,
  PAYMENT_BODY_BYTES,
  paymentStatusResponse,
  reservedFragmentsOnDaySql,
  settlePurchaseOutcome,
  stripeIntentSpelling,
} from "./fragment-payments";
import { json, readBody } from "./http";
import {
  authorizeShop,
  namedGame,
  shopEntitlementsOf,
  type NamedGame,
  type ReadShopEntitlements,
  type ShopAccess,
} from "./shop-game";
import {
  deliverDirectShopFulfillments,
  directTargetConflict,
  isOnceOnlyDirectTarget,
  parseDirectTargetBody,
  queueDirectFulfillmentStatement,
  STRIPE_RESERVATION_SECONDS,
  targetOfRow,
  type DirectShopTargetKind,
  type ResolvedDirectPurchase,
} from "./shop-targets";

const STRIPE_INTENTS_URL = "https://api.stripe.com/v1/payment_intents";
const WEBHOOK_BODY_BYTES = 262_144;
export const STRIPE_WEBHOOK_TOLERANCE_SECONDS = 300;
const REUSABLE_STRIPE_STATUSES = new Set(["requires_payment_method", "requires_confirmation", "requires_action"]);
const TERMINAL_REFUSED_STRIPE_STATUSES = new Set(["canceled", "disputed", "refunded"]);
const POLL_REFUSED_STRIPE_STATUSES = new Set(["canceled", "failed", "disputed", "refunded"]);
const STRIPE_SETTLEABLE_SQL = `"status" NOT IN ('succeeded', 'canceled', 'disputed', 'refunded') AND "status" NOT LIKE 'unfulfilled_%' AND "refund_id" IS NULL`;

export interface StripePaymentWorld {
  db: D1Database;
  access?: ShopAccess | undefined;
  readEntitlements?: ReadShopEntitlements | undefined;
  credentials: StripeCredentials | null;
  allowsIntent: (owner: string) => Promise<boolean>;
  creditFragments: (credit: FragmentCredit) => Promise<Response>;
  creditPack?: ((credit: PackCredit) => Promise<Response>) | undefined;
  grantDirectSeal?: ((grant: DirectSealGrant) => Promise<Response>) | undefined;
  fetchImpl?: typeof fetch | undefined;
  now: () => number;
}

interface StoredIntent {
  intentId: string;
  owner: string | null;
  chainId: string;
  gameId: number;
  fragments: number;
  targetKind: DirectShopTargetKind;
  packId: string | null;
  cents: number;
  status: string;
  refundId: string | null;
}

export const stripePaymentWorldOf = (
  env: Pick<
    IdentityEnv,
    | "DB"
    | "ENVIRONMENT"
    | "GUARDIAN"
    | "STRIPE_SECRET_KEY"
    | "STRIPE_WEBHOOK_SECRET"
    | "STRIPE_PUBLISHABLE_KEY"
    | "VALUE_RELAY"
    | "OPERATOR_TOKEN"
    | "PUBLIC_RATE_LIMIT"
  >,
  access?: ShopAccess,
): StripePaymentWorld => {
  const now = () => Math.floor(Date.now() / 1000);
  return {
    db: env.DB,
    access,
    readEntitlements: shopEntitlementsOf(env, now),
    credentials: stripeCredentialsOf(env),
    allowsIntent: async (owner) => (await env.PUBLIC_RATE_LIMIT.limit({ key: `stripe-intent:${owner}` })).success,
    creditFragments: creditFragmentsOf(env),
    creditPack: creditPackOf(env),
    grantDirectSeal: grantDirectSealOf(env),
    now,
  };
};

export async function handleStripeIntent(
  request: Request,
  auth: IdentityAuth,
  world: StripePaymentWorld,
): Promise<Response> {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!world.credentials) return json({ error: "stripe_disabled" }, 503);
  if (!world.access) return json({ error: "shop_unavailable" }, 503);
  const body = await readIntentRequest(request);
  if (!body) return json({ error: "invalid_intent_request" }, 400);
  const game = namedGame(body.chain, body.game);
  const seat = await authorizeShop(request, auth, world.access, game);
  if (seat instanceof Response) return seat;
  const parsed = parseDirectTargetBody(body.raw);
  if ("error" in parsed || !isCardPayable(parsed))
    return json({ error: "error" in parsed ? parsed.error : "invalid_target" }, 400);
  if (parsed.targetKind !== "fragments") {
    try {
      const conflict = await directTargetConflict(world.db, {
        owner: seat.owner,
        game: game!,
        targetKind: parsed.targetKind,
        packId: parsed.packId,
        gift: false,
        now: world.now(),
        includeInFlight: true,
        readEntitlements: world.readEntitlements,
      });
      if (conflict) return json({ error: conflict }, 409);
    } catch (error) {
      console.error("[shop] entitlements check failed", error);
      return json({ error: "shop_unavailable" }, 503);
    }
  }
  const open = await reusableIntent(world.credentials.secretKey, world, { owner: seat.owner, game: game!, ...parsed });
  if (open) return intentResponse(open, parsed);
  if (parsed.targetKind === "fragments") {
    const remaining = FRAGMENTS_A_DAY - (await fragmentsReservedOn(world.db, seat.owner, world.now()));
    if (parsed.fragments > remaining) return json({ error: "daily_cap", remaining: Math.max(remaining, 0) }, 429);
  }
  if (!(await world.allowsIntent(seat.owner))) return json({ error: "too_many_requests" }, 429);
  let created: { id: string; client_secret: string };
  try {
    created = await createStripePaymentIntent(world.credentials.secretKey, {
      cents: parsed.cents,
      owner: seat.owner,
      chainId: game!.chainId,
      gameId: game!.gameId,
      fragments: parsed.responseFragments,
      targetKind: parsed.targetKind,
      packId: parsed.packId,
      fetchImpl: world.fetchImpl,
    });
  } catch (error) {
    console.error("[shop] stripe payment intent creation failed", error);
    return json({ error: "stripe_unavailable" }, 503);
  }
  const now = world.now();
  if (parsed.targetKind === "fragments") {
    const dayStart = now - (now % DAY_SECONDS);
    const reserved = reservedFragmentsOnDaySql("?2", "?10", "?11", "?12");
    const inserted = await world.db
      .prepare(
        `INSERT INTO "stripe_payment_intents" ("intent_id", "owner", "chain_id", "game_id", "fragments", "target_kind", "pack_id", "cents", "status", "created_at")
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'created', ?9
         WHERE (${reserved}) + ?5 <= ?13`,
      )
      .bind(
        created.id,
        seat.owner,
        game!.chainId,
        game!.gameId,
        parsed.fragments,
        parsed.targetKind,
        parsed.packId,
        parsed.cents,
        now,
        dayStart,
        dayStart + DAY_SECONDS,
        now - STRIPE_RESERVATION_SECONDS,
        FRAGMENTS_A_DAY,
      )
      .run();
    if (inserted.meta.changes === 0) {
      await cancelStripePaymentIntent(world.credentials.secretKey, created.id, world.fetchImpl).catch(() => {});
      const remaining = Math.max(FRAGMENTS_A_DAY - (await fragmentsReservedOn(world.db, seat.owner, now)), 0);
      return json({ error: "daily_cap", remaining }, 429);
    }
  } else {
    if (isOnceOnlyDirectTarget(parsed.targetKind, parsed.packId)) {
      await cancelUnpaidDirectIntents(world, {
        owner: seat.owner,
        chainId: game!.chainId,
        gameId: game!.gameId,
        targetKind: parsed.targetKind,
        packId: parsed.packId,
      });
    }
    await world.db
      .prepare(
        `INSERT INTO "stripe_payment_intents" ("intent_id", "owner", "chain_id", "game_id", "fragments", "target_kind", "pack_id", "cents", "status", "created_at")
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'created', ?)`,
      )
      .bind(
        created.id,
        seat.owner,
        game!.chainId,
        game!.gameId,
        parsed.fragments,
        parsed.targetKind,
        parsed.packId,
        parsed.cents,
        now,
      )
      .run();
  }
  return intentResponse(created, parsed);
}

const intentResponse = (intent: { id: string; client_secret: string }, parsed: ResolvedDirectPurchase) =>
  json({
    intentId: intent.id,
    clientSecret: intent.client_secret,
    fragments: parsed.responseFragments,
    cents: parsed.cents,
    ...(parsed.targetKind !== "fragments" ? { target: parsed.target } : {}),
  });

async function reusableIntent(
  secretKey: string,
  world: StripePaymentWorld,
  wanted: ResolvedDirectPurchase & { owner: string; game: NamedGame },
) {
  const row = await world.db
    .prepare(
      `SELECT "intent_id" AS "intentId" FROM "stripe_payment_intents"
       WHERE "owner" = ?1 AND "chain_id" = ?2 AND "game_id" = ?3 AND "target_kind" = ?4
       AND (("pack_id" IS NULL AND ?5 IS NULL) OR "pack_id" = ?5) AND "fragments" = ?6 AND "cents" = ?7
       AND "status" = 'created' AND "created_at" >= ?8
       ORDER BY "created_at" DESC LIMIT 1`,
    )
    .bind(
      wanted.owner,
      wanted.game.chainId,
      wanted.game.gameId,
      wanted.targetKind,
      wanted.packId,
      wanted.fragments,
      wanted.cents,
      world.now() - STRIPE_RESERVATION_SECONDS,
    )
    .first<{ intentId: string }>();
  if (!row) return null;
  const intent = await readStripePaymentIntent(secretKey, row.intentId, world.fetchImpl).catch((error) => {
    console.warn("[shop] stripe payment intent read failed", row.intentId, error);
    return null;
  });
  return intent && REUSABLE_STRIPE_STATUSES.has(intent.status) && intent.amount === wanted.cents ? intent : null;
}

async function readStripePaymentIntent(secretKey: string, intentId: string, fetchImpl: typeof fetch = fetch) {
  const response = await fetchImpl(`${STRIPE_INTENTS_URL}/${encodeURIComponent(intentId)}`, {
    redirect: "manual",
    headers: { authorization: `Bearer ${secretKey}` },
  });
  if (response.status >= 300 && response.status < 400) throw new Error("stripe_redirect_refused");
  if (!response.ok) throw new Error(`stripe_http_${response.status}`);
  const body = (await response.json()) as { id?: unknown; client_secret?: unknown; status?: unknown; amount?: unknown };
  if (
    body.id !== intentId ||
    typeof body.client_secret !== "string" ||
    typeof body.status !== "string" ||
    typeof body.amount !== "number"
  )
    throw new Error("stripe_invalid_intent_response");
  return { id: body.id, client_secret: body.client_secret, status: body.status, amount: body.amount };
}

export async function handleStripePayment(
  request: Request,
  auth: IdentityAuth,
  world: StripePaymentWorld,
): Promise<Response> {
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  const owner = (await auth.api.getSession({ headers: request.headers }))?.user.realmsId ?? null;
  if (!owner) return json({ error: "unauthorized" }, 401);
  const raw = decodeURIComponent(new URL(request.url).pathname.slice("/api/shop/stripe/intent/".length));
  const intentId = stripeIntentSpelling(raw);
  const stored = intentId
    ? await world.db
        .prepare(
          `SELECT "intent_id" AS "intentId", "owner", "chain_id" AS "chainId", "game_id" AS "gameId", "fragments",
           "target_kind" AS "targetKind", "pack_id" AS "packId", "cents", "status", "refund_id" AS "refundId"
           FROM "stripe_payment_intents" WHERE "intent_id" = ?`,
        )
        .bind(intentId)
        .first<StoredIntent>()
    : null;
  if (!stored || stored.owner !== owner) return json({ error: "unknown_payment" }, 404);
  return paymentStatusResponse(world.db, {
    receipt: `stripe:${stored.intentId}`,
    refused: Boolean(stored.refundId) || POLL_REFUSED_STRIPE_STATUSES.has(stored.status),
    fragments: stored.fragments,
    target: stored.targetKind !== "fragments" ? targetOfRow(stored) : undefined,
    refund: { token: "usd", wei: String(stored.cents) },
  });
}

export async function handleStripeWebhook(request: Request, world: StripePaymentWorld): Promise<Response> {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!world.credentials) return json({ error: "stripe_disabled" }, 503);
  const signatureHeader = request.headers.get("stripe-signature");
  if (!signatureHeader) return json({ error: "invalid_signature" }, 400);
  let payload: string;
  try {
    payload = await readBody(request, WEBHOOK_BODY_BYTES);
  } catch {
    return json({ error: "invalid_payload" }, 400);
  }
  const valid = await verifyStripeSignature(payload, signatureHeader, world.credentials.webhookSecret, world.now());
  if (!valid) return json({ error: "invalid_signature" }, 400);
  const event = parseStripeEvent(payload);
  if (!event) return json({ error: "invalid_payload" }, 400);
  if (event.type === "payment_intent.succeeded") {
    await settleSucceededIntent(world, event.object);
  } else if (event.type === "payment_intent.payment_failed" || event.type === "payment_intent.canceled") {
    const status = event.type === "payment_intent.payment_failed" ? "failed" : "canceled";
    if (event.object.id) {
      await world.db
        .prepare(`UPDATE "stripe_payment_intents" SET "status" = ? WHERE "intent_id" = ? AND "status" = 'created'`)
        .bind(status, event.object.id)
        .run();
    }
  } else if (event.type === "charge.refunded") {
    await recordChargeRefunded(world, event.object);
  } else if (event.type === "charge.dispute.created") {
    await recordChargeDisputed(world, event.object);
  }
  return json({ received: true });
}

export async function verifyStripeSignature(
  payload: string,
  header: string,
  secret: string,
  nowSeconds: number,
): Promise<boolean> {
  const parts = parseSignatureHeader(header);
  if (!parts) return false;
  if (Math.abs(nowSeconds - parts.timestamp) > STRIPE_WEBHOOK_TOLERANCE_SECONDS) return false;
  const expected = await hmacSha256Hex(secret, `${parts.timestamp}.${payload}`);
  return parts.signatures.some((candidate) => constantTimeEqual(expected, candidate));
}

async function createStripePaymentIntent(
  secretKey: string,
  input: {
    cents: number;
    owner: string;
    chainId: string;
    gameId: number;
    fragments: number;
    targetKind: DirectShopTargetKind;
    packId: string | null;
    fetchImpl?: typeof fetch | undefined;
  },
): Promise<{ id: string; client_secret: string }> {
  const form = new URLSearchParams({
    amount: String(input.cents),
    currency: "usd",
    "automatic_payment_methods[enabled]": "true",
    "metadata[owner]": input.owner,
    "metadata[chain_id]": input.chainId,
    "metadata[game_id]": String(input.gameId),
    "metadata[fragments]": String(input.fragments),
    "metadata[target_kind]": input.targetKind,
    ...(input.packId ? { "metadata[pack_id]": input.packId } : {}),
    "metadata[cents]": String(input.cents),
  });
  const fetchImpl = input.fetchImpl ?? fetch;
  const response = await fetchImpl(STRIPE_INTENTS_URL, {
    method: "POST",
    redirect: "manual",
    headers: {
      authorization: `Bearer ${secretKey}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: form.toString(),
  });
  if (response.status >= 300 && response.status < 400) throw new Error("stripe_redirect_refused");
  if (!response.ok) throw new Error(`stripe_http_${response.status}`);
  const body = (await response.json()) as { id?: unknown; client_secret?: unknown };
  if (typeof body.id !== "string" || typeof body.client_secret !== "string") {
    throw new Error("stripe_invalid_intent_response");
  }
  return { id: body.id, client_secret: body.client_secret };
}

async function settleSucceededIntent(
  world: StripePaymentWorld,
  intentObj: { id?: string | undefined; amount_received?: number | undefined; currency?: string | undefined },
) {
  if (!intentObj.id) return;
  const stored = await world.db
    .prepare(
      `SELECT "intent_id" AS "intentId", "owner", "chain_id" AS "chainId", "game_id" AS "gameId", "fragments",
       "target_kind" AS "targetKind", "pack_id" AS "packId", "cents", "status", "refund_id" AS "refundId",
       "created_at" AS "createdAt"
       FROM "stripe_payment_intents" WHERE "intent_id" = ?`,
    )
    .bind(intentObj.id)
    .first<StoredIntent & { createdAt: number }>();
  if (!stored) return;
  if (stored.refundId || TERMINAL_REFUSED_STRIPE_STATUSES.has(stored.status)) return;
  const receipt = `stripe:${stored.intentId}`;
  const existingReceipt = await world.db
    .prepare(`SELECT "outcome" FROM "store_receipts" WHERE "receipt" = ?`)
    .bind(receipt)
    .first<string>("outcome");
  if (existingReceipt) {
    if (existingReceipt === "fragments") await deliverFragmentCredits(world, receipt);
    if (existingReceipt === "pack" || existingReceipt === "seal") await deliverDirectShopFulfillments(world, receipt);
    return;
  }
  if (stored.status === "succeeded") {
    if (stored.targetKind === "fragments") await deliverFragmentCredits(world, receipt);
    else await deliverDirectShopFulfillments(world, receipt);
    return;
  }
  if (stored.status.startsWith("unfulfilled_")) return;
  const paidEnough =
    typeof intentObj.amount_received === "number" &&
    intentObj.amount_received >= stored.cents &&
    intentObj.currency?.toLowerCase() === "usd";
  const outcome = await settlePurchaseOutcome(world.db, {
    owner: stored.owner,
    createdAt: stored.createdAt,
    expired: false,
    paidEnough,
    targetKind: stored.targetKind,
    packId: stored.packId,
    chainId: stored.chainId,
    gameId: stored.gameId,
    receipt,
    readEntitlements: world.readEntitlements,
  });
  const fulfilled = outcome === "fragments" || outcome === "pack" || outcome === "seal";
  const now = world.now();
  if (outcome === "fragments" && stored.owner) {
    await world.db.batch([
      ...atomicFragmentReceiptStatements(world.db, {
        receipt,
        product: "stripe",
        owner: stored.owner,
        fragments: stored.fragments,
        chainId: stored.chainId,
        gameId: stored.gameId,
        createdAt: stored.createdAt,
        now,
        guard: {
          sql: `EXISTS (SELECT 1 FROM "stripe_payment_intents" WHERE "intent_id" = ?9 AND ${STRIPE_SETTLEABLE_SQL})`,
          params: [stored.intentId],
        },
      }),
      world.db
        .prepare(
          `UPDATE "stripe_payment_intents"
           SET "status" = CASE
             WHEN EXISTS (SELECT 1 FROM "store_receipts" WHERE "receipt" = ?1 AND "outcome" = 'fragments') THEN 'succeeded'
             ELSE COALESCE((SELECT "outcome" FROM "store_receipts" WHERE "receipt" = ?1), 'unfulfilled_daily_cap')
           END
           WHERE "intent_id" = ?2 AND ${STRIPE_SETTLEABLE_SQL}`,
        )
        .bind(receipt, stored.intentId),
    ]);
    await deliverFragmentCredits(world, receipt);
    return;
  }
  const nextStatus = fulfilled ? "succeeded" : outcome;
  await world.db.batch([
    world.db
      .prepare(`UPDATE "stripe_payment_intents" SET "status" = ?1 WHERE "intent_id" = ?2 AND ${STRIPE_SETTLEABLE_SQL}`)
      .bind(nextStatus, stored.intentId),
    world.db
      .prepare(
        `INSERT INTO "store_receipts" ("receipt", "product", "received_at", "owner", "outcome")
         SELECT ?1, 'stripe', ?2, ?3, ?4
         WHERE EXISTS (SELECT 1 FROM "stripe_payment_intents" WHERE "intent_id" = ?5 AND "status" = ?6 AND "refund_id" IS NULL)
         ON CONFLICT ("receipt") DO NOTHING`,
      )
      .bind(receipt, now, stored.owner, outcome, stored.intentId, nextStatus),
    ...((outcome === "pack" || outcome === "seal") && stored.owner
      ? [
          queueDirectFulfillmentStatement(world.db, {
            receipt,
            owner: stored.owner,
            chainId: stored.chainId,
            gameId: stored.gameId,
            targetKind: outcome,
            packId: stored.packId,
            gift: false,
            now,
          }),
        ]
      : []),
  ]);
  if (outcome === "pack" || outcome === "seal") await deliverDirectShopFulfillments(world, receipt);
}

async function cancelUnpaidDirectIntents(
  world: StripePaymentWorld,
  input: {
    owner: string;
    chainId: string;
    gameId: number;
    targetKind: DirectShopTargetKind;
    packId: string | null;
  },
) {
  if (!world.credentials) return;
  const existing = await world.db
    .prepare(
      `SELECT "intent_id" AS "intentId" FROM "stripe_payment_intents"
       WHERE "owner" = ?1 AND "chain_id" = ?2 AND "game_id" = ?3 AND "target_kind" = ?4
       AND (("pack_id" IS NULL AND ?5 IS NULL) OR "pack_id" = ?5) AND "status" = 'created'`,
    )
    .bind(input.owner, input.chainId, input.gameId, input.targetKind, input.packId)
    .all<{ intentId: string }>();
  for (const row of existing.results) {
    const canceled = await cancelStripePaymentIntent(world.credentials.secretKey, row.intentId, world.fetchImpl)
      .then(() => true)
      .catch(() => false);
    if (!canceled) continue;
    await world.db
      .prepare(
        `UPDATE "stripe_payment_intents" SET "status" = 'canceled' WHERE "intent_id" = ? AND "status" = 'created'`,
      )
      .bind(row.intentId)
      .run();
  }
}

async function cancelStripePaymentIntent(
  secretKey: string,
  intentId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const response = await fetchImpl(`${STRIPE_INTENTS_URL}/${encodeURIComponent(intentId)}/cancel`, {
    method: "POST",
    redirect: "manual",
    headers: { authorization: `Bearer ${secretKey}` },
  });
  if (response.status >= 300 && response.status < 400) throw new Error("stripe_redirect_refused");
  if (!response.ok) throw new Error(`stripe_http_${response.status}`);
}

async function recordChargeRefunded(
  world: StripePaymentWorld,
  obj: {
    id?: string | undefined;
    payment_intent?: string | undefined;
    refund_id?: string | undefined;
    refunded?: boolean | undefined;
    amount_refunded?: number | undefined;
  },
) {
  const intentId = obj.payment_intent;
  if (!intentId) return;
  const stored = await world.db
    .prepare(`SELECT "cents" FROM "stripe_payment_intents" WHERE "intent_id" = ?`)
    .bind(intentId)
    .first<{ cents: number }>();
  if (!stored) return;
  const fullyRefunded =
    obj.refunded === true && typeof obj.amount_refunded === "number" && obj.amount_refunded >= stored.cents;
  if (!fullyRefunded) {
    console.warn("[shop] stripe partial charge refund", {
      intentId,
      chargeId: obj.id ?? null,
      amountRefunded: obj.amount_refunded ?? null,
      cents: stored.cents,
    });
    return;
  }
  const refundId = obj.refund_id ?? obj.id ?? "re_webhook";
  const receipt = `stripe:${intentId}`;
  console.warn("[shop] stripe charge refunded", { intentId, refundId });
  await world.db.batch([
    world.db
      .prepare(
        `UPDATE "stripe_payment_intents"
         SET "refund_id" = COALESCE("refund_id", ?1),
             "status" = CASE WHEN "status" IN ('created', 'failed') THEN 'refunded' ELSE "status" END
         WHERE "intent_id" = ?2`,
      )
      .bind(refundId, intentId),
    world.db
      .prepare(
        `UPDATE "store_receipts" SET "outcome" = 'refunded'
         WHERE "receipt" = ?1 AND (
           EXISTS (SELECT 1 FROM "fragment_credits" WHERE "receipt" = ?1 AND "status" = 'pending')
           OR EXISTS (SELECT 1 FROM "direct_shop_fulfillments" WHERE "receipt" = ?1 AND "status" = 'pending')
         )`,
      )
      .bind(receipt),
    world.db.prepare(`DELETE FROM "fragment_credits" WHERE "receipt" = ? AND "status" = 'pending'`).bind(receipt),
    world.db
      .prepare(
        `UPDATE "direct_shop_fulfillments" SET "status" = 'refused' WHERE "receipt" = ? AND "status" = 'pending'`,
      )
      .bind(receipt),
  ]);
}

async function recordChargeDisputed(
  world: StripePaymentWorld,
  obj: { id?: string | undefined; payment_intent?: string | undefined },
) {
  const intentId = obj.payment_intent;
  if (!intentId) return;
  const receipt = `stripe:${intentId}`;
  console.warn("[shop] stripe dispute created", { intentId, disputeId: obj.id ?? null });
  await world.db.batch([
    world.db
      .prepare(
        `UPDATE "stripe_payment_intents"
         SET "status" = CASE WHEN "status" IN ('created', 'failed') THEN 'disputed' ELSE "status" END
         WHERE "intent_id" = ?`,
      )
      .bind(intentId),
    world.db
      .prepare(
        `UPDATE "store_receipts" SET "outcome" = 'disputed'
         WHERE "receipt" = ?1 AND (
           EXISTS (SELECT 1 FROM "fragment_credits" WHERE "receipt" = ?1 AND "status" = 'pending')
           OR EXISTS (SELECT 1 FROM "direct_shop_fulfillments" WHERE "receipt" = ?1 AND "status" = 'pending')
         )`,
      )
      .bind(receipt),
    world.db.prepare(`DELETE FROM "fragment_credits" WHERE "receipt" = ? AND "status" = 'pending'`).bind(receipt),
    world.db
      .prepare(
        `UPDATE "direct_shop_fulfillments" SET "status" = 'refused' WHERE "receipt" = ? AND "status" = 'pending'`,
      )
      .bind(receipt),
  ]);
}

function parseSignatureHeader(header: string): { timestamp: number; signatures: string[] } | null {
  let timestamp: number | null = null;
  const signatures: string[] = [];
  for (const part of header.split(",")) {
    const [rawKey, rawValue] = part.trim().split("=");
    if (!rawKey || !rawValue) continue;
    if (rawKey === "t" && /^\d+$/.test(rawValue)) timestamp = Number(rawValue);
    if (rawKey === "v1" && /^[0-9a-fA-F]{64}$/.test(rawValue)) signatures.push(rawValue.toLowerCase());
  }
  return timestamp !== null && signatures.length > 0 ? { timestamp, signatures } : null;
}

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index++) {
    diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }
  return diff === 0;
}

async function readIntentRequest(
  request: Request,
): Promise<{ chain: unknown; game: unknown; raw: Record<string, unknown> } | null> {
  try {
    const body = JSON.parse(await readBody(request, PAYMENT_BODY_BYTES)) as Record<string, unknown>;
    return { chain: body.chain, game: body.game, raw: body };
  } catch {
    return null;
  }
}

function parseStripeEvent(payload: string): {
  type: string;
  object: {
    id?: string | undefined;
    amount_received?: number | undefined;
    currency?: string | undefined;
    payment_intent?: string | undefined;
    refund_id?: string | undefined;
    refunded?: boolean | undefined;
    amount_refunded?: number | undefined;
  };
} | null {
  try {
    const parsed = JSON.parse(payload) as {
      type?: unknown;
      data?: {
        object?: {
          id?: unknown;
          amount_received?: unknown;
          currency?: unknown;
          payment_intent?: unknown;
          refunded?: unknown;
          amount_refunded?: unknown;
          refunds?: { data?: { id?: unknown }[] };
        };
      };
    };
    if (typeof parsed.type !== "string" || !parsed.data?.object) return null;
    const obj = parsed.data.object;
    const rawIntent = obj.payment_intent;
    const paymentIntent =
      typeof rawIntent === "string"
        ? rawIntent
        : rawIntent && typeof rawIntent === "object" && typeof (rawIntent as { id?: unknown }).id === "string"
          ? (rawIntent as { id: string }).id
          : undefined;
    const firstRefundId = obj.refunds?.data?.[0]?.id;
    return {
      type: parsed.type,
      object: {
        id: typeof obj.id === "string" ? obj.id : undefined,
        amount_received: typeof obj.amount_received === "number" ? obj.amount_received : undefined,
        currency: typeof obj.currency === "string" ? obj.currency : undefined,
        payment_intent: paymentIntent,
        refund_id: typeof firstRefundId === "string" ? firstRefundId : undefined,
        refunded: typeof obj.refunded === "boolean" ? obj.refunded : undefined,
        amount_refunded: typeof obj.amount_refunded === "number" ? obj.amount_refunded : undefined,
      },
    };
  } catch {
    return null;
  }
}
