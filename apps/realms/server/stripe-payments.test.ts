import { afterEach, expect, it, vi } from "vitest";

import type { IdentityAuth } from "./auth";
import type { FragmentCredit } from "./fragment-credit";
import { handleShopRefunded, handleShopRefunds } from "./fragment-payments";
import {
  handleStripeIntent,
  handleStripePayment,
  handleStripeWebhook,
  STRIPE_WEBHOOK_TOLERANCE_SECONDS,
  verifyStripeSignature,
  type StripePaymentWorld,
} from "./stripe-payments";
import { createTestD1, seedSettledFragments } from "./test-d1";
import { migrationStatements } from "./workerd-harness";

const OWNER = "0xa1";
const NOW = 1_700_000_000;
const deliveredFragments = (fragments: number) => ({
  state: "delivered",
  fragments,
  stages: { confirmedAt: expect.any(Number), creditedAt: expect.any(Number) },
});
const CREDS = {
  secretKey: "sk_test_secret",
  webhookSecret: "whsec_test_secret",
  publishableKey: "pk_test_publishable",
};

const databases: { close(): Promise<void> }[] = [];
afterEach(async () => {
  for (const database of databases.splice(0)) await database.close();
});

const signedIn = (realmsId: string) =>
  ({ api: { getSession: async () => ({ user: { realmsId } }) } }) as unknown as IdentityAuth;

async function signWebhook(payload: string, secret: string, timestamp: number): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  const digest = await crypto.subtle.sign("HMAC", key, encoder.encode(`${timestamp}.${payload}`));
  const hex = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `t=${timestamp},v1=${hex}`;
}

const setup = async (enabled = true) => {
  const database = createTestD1();
  databases.push(database);
  const { db } = database;
  await db.batch(migrationStatements().map((sql) => db.prepare(sql)));
  await db
    .prepare(
      `INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt", "realmsId")
       VALUES (?1, ?1, ?1 || '@realms.test', 1, 1, 1, ?1)`,
    )
    .bind(OWNER)
    .run();
  const credits: FragmentCredit[] = [];
  const fetchMock = vi.fn<typeof fetch>(async (_input, init) => {
    expect(init?.redirect).toBe("manual");
    expect(String(init?.body)).toContain("automatic_payment_methods%5Benabled%5D=true");
    return Response.json({ id: "pi_test_1", client_secret: "pi_test_1_secret_xyz" });
  });
  const world: StripePaymentWorld = {
    db,
    access: async () => true,
    readEntitlements: async () => ({ sealHeld: false, claimedPacks: new Set() }),
    credentials: enabled ? CREDS : null,
    allowsIntent: async () => true,
    creditFragments: async (credit) => {
      credits.push(credit);
      return Response.json({ id: "0x1" });
    },
    fetchImpl: fetchMock,
    now: () => NOW,
  };
  return { world, credits, fetchMock };
};

it("returns 503 stripe_disabled when Stripe env vars are not configured", async () => {
  const { world } = await setup(false);
  const intent = await handleStripeIntent(
    new Request("https://realms.test/api/shop/stripe/intent", {
      method: "POST",
      body: JSON.stringify({ chain: "0x1", game: 7, fragments: 500 }),
    }),
    signedIn(OWNER),
    world,
  );
  expect(intent.status).toBe(503);
  expect(await intent.json()).toEqual({ error: "stripe_disabled" });

  const webhook = await handleStripeWebhook(
    new Request("https://realms.test/api/shop/stripe/webhook", { method: "POST", body: "{}" }),
    world,
  );
  expect(webhook.status).toBe(503);
  expect(await webhook.json()).toEqual({ error: "stripe_disabled" });
});

it("verifies HMAC-SHA256 stripe-signature and rejects bad or replayed signatures", async () => {
  const payload = JSON.stringify({ id: "evt_1", type: "payment_intent.succeeded", data: { object: { id: "pi_1" } } });
  const valid = await signWebhook(payload, CREDS.webhookSecret, NOW);
  expect(await verifyStripeSignature(payload, valid, CREDS.webhookSecret, NOW)).toBe(true);
  expect(await verifyStripeSignature(payload, valid, "wrong-secret", NOW)).toBe(false);
  expect(await verifyStripeSignature(payload + " ", valid, CREDS.webhookSecret, NOW)).toBe(false);
  const expired = await signWebhook(payload, CREDS.webhookSecret, NOW - STRIPE_WEBHOOK_TOLERANCE_SECONDS - 1);
  expect(await verifyStripeSignature(payload, expired, CREDS.webhookSecret, NOW)).toBe(false);
});

it("creates PaymentIntents with automatic_payment_methods and idempotently credits via VALUE_RELAY on webhook", async () => {
  const { world, credits, fetchMock } = await setup(true);
  const created = await handleStripeIntent(
    new Request("https://realms.test/api/shop/stripe/intent", {
      method: "POST",
      body: JSON.stringify({ chain: "0x1", game: 7, fragments: 1_000 }),
    }),
    signedIn(OWNER),
    world,
  );
  expect(created.status).toBe(200);
  expect(await created.json()).toEqual({
    intentId: "pi_test_1",
    clientSecret: "pi_test_1_secret_xyz",
    fragments: 1_000,
    cents: 1_000,
  });
  expect(fetchMock).toHaveBeenCalledOnce();

  const eventPayload = JSON.stringify({
    type: "payment_intent.succeeded",
    data: { object: { id: "pi_test_1", amount_received: 1_000, currency: "usd" } },
  });
  const sig = await signWebhook(eventPayload, CREDS.webhookSecret, NOW);

  const badSig = await handleStripeWebhook(
    new Request("https://realms.test/api/shop/stripe/webhook", {
      method: "POST",
      headers: { "stripe-signature": "t=1,v1=" + "0".repeat(64) },
      body: eventPayload,
    }),
    world,
  );
  expect(badSig.status).toBe(400);

  for (let delivery = 0; delivery < 2; delivery++) {
    const response = await handleStripeWebhook(
      new Request("https://realms.test/api/shop/stripe/webhook", {
        method: "POST",
        headers: { "stripe-signature": sig },
        body: eventPayload,
      }),
      world,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ received: true });
  }
  expect(credits).toEqual([{ chainId: "0x1", gameId: 7, realmsId: OWNER, id: "stripe:pi_test_1", amount: 1_000 }]);
});

it("rejects custom Fragment amounts outside the catalog bundles", async () => {
  const { world } = await setup(true);
  const response = await handleStripeIntent(
    new Request("https://realms.test/api/shop/stripe/intent", {
      method: "POST",
      body: JSON.stringify({ chain: "0x1", game: 7, fragments: 340 }),
    }),
    signedIn(OWNER),
    world,
  );
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: "invalid_fragments" });
});

it("reserves daily cap while an intent is pending, ignores redeliveries on settled unfulfilled intents, and records refunds", async () => {
  const { world, credits } = await setup(true);
  await seedSettledFragments(world.db, OWNER, 9_000, NOW);
  const first = await handleStripeIntent(
    new Request("https://realms.test/api/shop/stripe/intent", {
      method: "POST",
      body: JSON.stringify({ chain: "0x1", game: 7, fragments: 1_000 }),
    }),
    signedIn(OWNER),
    world,
  );
  expect(first.status).toBe(200);
  const second = await handleStripeIntent(
    new Request("https://realms.test/api/shop/stripe/intent", {
      method: "POST",
      body: JSON.stringify({ chain: "0x1", game: 7, fragments: 100 }),
    }),
    signedIn(OWNER),
    world,
  );
  expect(second.status).toBe(429);
  expect(await second.json()).toEqual({ error: "daily_cap", remaining: 0 });

  const firstPayload = JSON.stringify({
    type: "payment_intent.succeeded",
    data: { object: { id: "pi_test_1", amount_received: 1_000, currency: "usd" } },
  });
  expect(
    (
      await handleStripeWebhook(
        new Request("https://realms.test/api/shop/stripe/webhook", {
          method: "POST",
          headers: { "stripe-signature": await signWebhook(firstPayload, CREDS.webhookSecret, NOW) },
          body: firstPayload,
        }),
        world,
      )
    ).status,
  ).toBe(200);

  await world.db
    .prepare(
      `INSERT INTO "stripe_payment_intents" ("intent_id", "owner", "chain_id", "game_id", "fragments", "cents", "status", "created_at")
       VALUES ('pi_cap_over', ?1, '0x1', 7, 100, 100, 'created', ?2)`,
    )
    .bind(OWNER, NOW)
    .run();
  const payload = JSON.stringify({
    type: "payment_intent.succeeded",
    data: { object: { id: "pi_cap_over", amount_received: 100, currency: "usd" } },
  });
  const sig = await signWebhook(payload, CREDS.webhookSecret, NOW);
  for (let delivery = 0; delivery < 2; delivery++) {
    const webhook = await handleStripeWebhook(
      new Request("https://realms.test/api/shop/stripe/webhook", {
        method: "POST",
        headers: { "stripe-signature": sig },
        body: payload,
      }),
      world,
    );
    expect(webhook.status).toBe(200);
  }
  expect(credits).toHaveLength(1);
  const storedStatus = await world.db
    .prepare(`SELECT "status" FROM "stripe_payment_intents" WHERE "intent_id" = 'pi_cap_over'`)
    .first<string>("status");
  expect(storedStatus).toBe("unfulfilled_daily_cap");

  const refunds = (await (await handleShopRefunds(world.db)).json()) as {
    refunds: { rail: string; transactionHash: string; reason: string; wei: string }[];
  };
  expect(refunds.refunds).toEqual([
    expect.objectContaining({
      rail: "stripe",
      transactionHash: "pi_cap_over",
      reason: "unfulfilled_daily_cap",
      wei: "100",
    }),
  ]);
  const refunded = await handleShopRefunded(
    new Request("https://realms.test/api/operator/shop/refunds", {
      method: "POST",
      body: JSON.stringify({ transactionHash: "pi_cap_over", refundTransaction: "re_test_1" }),
    }),
    world.db,
  );
  expect(refunded.status).toBe(200);
  expect(((await (await handleShopRefunds(world.db)).json()) as { refunds: unknown[] }).refunds).toEqual([]);
});

it("records unfulfilled_deleted and queues an operator refund when the account is deleted before webhook arrival", async () => {
  const { world, credits } = await setup(true);
  const created = await handleStripeIntent(
    new Request("https://realms.test/api/shop/stripe/intent", {
      method: "POST",
      body: JSON.stringify({ chain: "0x1", game: 7, fragments: 500 }),
    }),
    signedIn(OWNER),
    world,
  );
  expect(created.status).toBe(200);
  await world.db.prepare(`DELETE FROM "user" WHERE "realmsId" = ?`).bind(OWNER).run();

  const payload = JSON.stringify({
    type: "payment_intent.succeeded",
    data: { object: { id: "pi_test_1", amount_received: 500, currency: "usd" } },
  });
  const sig = await signWebhook(payload, CREDS.webhookSecret, NOW);
  const webhook = await handleStripeWebhook(
    new Request("https://realms.test/api/shop/stripe/webhook", {
      method: "POST",
      headers: { "stripe-signature": sig },
      body: payload,
    }),
    world,
  );
  expect(webhook.status).toBe(200);
  expect(credits).toEqual([]);
  const refunds = (await (await handleShopRefunds(world.db)).json()) as {
    refunds: { rail: string; transactionHash: string; reason: string; owner: string | null; wei: string }[];
  };
  expect(refunds.refunds).toEqual([
    expect.objectContaining({
      rail: "stripe",
      transactionHash: "pi_test_1",
      reason: "unfulfilled_deleted",
      owner: null,
      wei: "500",
    }),
  ]);
});

it("settles a PaymentIntent that succeeds on a retry after payment_intent.payment_failed", async () => {
  const { world, credits } = await setup(true);
  const created = await handleStripeIntent(
    new Request("https://realms.test/api/shop/stripe/intent", {
      method: "POST",
      body: JSON.stringify({ chain: "0x1", game: 7, fragments: 500 }),
    }),
    signedIn(OWNER),
    world,
  );
  expect(created.status).toBe(200);

  const failedPayload = JSON.stringify({
    type: "payment_intent.payment_failed",
    data: { object: { id: "pi_test_1" } },
  });
  expect(
    (
      await handleStripeWebhook(
        new Request("https://realms.test/api/shop/stripe/webhook", {
          method: "POST",
          headers: { "stripe-signature": await signWebhook(failedPayload, CREDS.webhookSecret, NOW) },
          body: failedPayload,
        }),
        world,
      )
    ).status,
  ).toBe(200);

  const succeededPayload = JSON.stringify({
    type: "payment_intent.succeeded",
    data: { object: { id: "pi_test_1", amount_received: 500, currency: "usd" } },
  });
  expect(
    (
      await handleStripeWebhook(
        new Request("https://realms.test/api/shop/stripe/webhook", {
          method: "POST",
          headers: { "stripe-signature": await signWebhook(succeededPayload, CREDS.webhookSecret, NOW + 10) },
          body: succeededPayload,
        }),
        world,
      )
    ).status,
  ).toBe(200);
  expect(credits).toEqual([{ chainId: "0x1", gameId: 7, realmsId: OWNER, id: "stripe:pi_test_1", amount: 500 }]);
});

it("polls Stripe credit delivery status across unauthorized, unknown, delivering, delivered, failed, and refund_due states", async () => {
  const { world } = await setup(true);
  let relayUp = false;
  world.creditFragments = async () => (relayUp ? Response.json({ id: "0x1" }) : new Response(null, { status: 503 }));

  const poll = (id: string, auth: IdentityAuth = signedIn(OWNER)) =>
    handleStripePayment(new Request(`https://realms.test/api/shop/stripe/intent/${id}`), auth, world);
  const signedOut = { api: { getSession: async () => null } } as unknown as IdentityAuth;

  expect((await poll("pi_test_1", signedOut)).status).toBe(401);
  expect((await poll("not-a-pi")).status).toBe(404);
  expect((await poll("pi_missing")).status).toBe(404);

  const created = await handleStripeIntent(
    new Request("https://realms.test/api/shop/stripe/intent", {
      method: "POST",
      body: JSON.stringify({ chain: "0x1", game: 7, fragments: 500 }),
    }),
    signedIn(OWNER),
    world,
  );
  expect(created.status).toBe(200);
  expect((await poll("pi_test_1", signedIn("0xb2"))).status).toBe(404);

  const beforeWebhook = await poll("pi_test_1");
  expect([beforeWebhook.status, await beforeWebhook.json()]).toEqual([202, { state: "delivering" }]);

  const failedPayload = JSON.stringify({
    type: "payment_intent.payment_failed",
    data: { object: { id: "pi_test_1" } },
  });
  await handleStripeWebhook(
    new Request("https://realms.test/api/shop/stripe/webhook", {
      method: "POST",
      headers: { "stripe-signature": await signWebhook(failedPayload, CREDS.webhookSecret, NOW) },
      body: failedPayload,
    }),
    world,
  );
  const failed = await poll("pi_test_1");
  expect([failed.status, await failed.json()]).toEqual([409, { error: "payment_refused" }]);

  await world.db
    .prepare(
      `INSERT INTO "stripe_payment_intents" ("intent_id", "owner", "chain_id", "game_id", "fragments", "cents", "status", "created_at")
       VALUES ('pi_canceled', ?1, '0x1', 7, 500, 500, 'created', ?2)`,
    )
    .bind(OWNER, NOW)
    .run();
  const canceledPayload = JSON.stringify({
    type: "payment_intent.canceled",
    data: { object: { id: "pi_canceled" } },
  });
  await handleStripeWebhook(
    new Request("https://realms.test/api/shop/stripe/webhook", {
      method: "POST",
      headers: { "stripe-signature": await signWebhook(canceledPayload, CREDS.webhookSecret, NOW + 5) },
      body: canceledPayload,
    }),
    world,
  );
  const canceled = await poll("pi_canceled");
  expect([canceled.status, await canceled.json()]).toEqual([409, { error: "payment_refused" }]);

  const succeededPayload = JSON.stringify({
    type: "payment_intent.succeeded",
    data: { object: { id: "pi_test_1", amount_received: 500, currency: "usd" } },
  });
  await handleStripeWebhook(
    new Request("https://realms.test/api/shop/stripe/webhook", {
      method: "POST",
      headers: { "stripe-signature": await signWebhook(succeededPayload, CREDS.webhookSecret, NOW + 10) },
      body: succeededPayload,
    }),
    world,
  );
  const queued = await poll("pi_test_1");
  expect([queued.status, await queued.json()]).toEqual([202, { state: "delivering", fragments: 500 }]);

  relayUp = true;
  await handleStripeWebhook(
    new Request("https://realms.test/api/shop/stripe/webhook", {
      method: "POST",
      headers: { "stripe-signature": await signWebhook(succeededPayload, CREDS.webhookSecret, NOW + 20) },
      body: succeededPayload,
    }),
    world,
  );
  const delivered = await poll("pi_test_1");
  expect([delivered.status, await delivered.json()]).toEqual([200, deliveredFragments(500)]);

  await world.db
    .prepare(
      `INSERT INTO "stripe_payment_intents" ("intent_id", "owner", "chain_id", "game_id", "fragments", "cents", "status", "created_at")
       VALUES ('pi_underpaid', ?1, '0x1', 7, 500, 500, 'created', ?2)`,
    )
    .bind(OWNER, NOW)
    .run();
  const underpaidPayload = JSON.stringify({
    type: "payment_intent.succeeded",
    data: { object: { id: "pi_underpaid", amount_received: 100, currency: "usd" } },
  });
  await handleStripeWebhook(
    new Request("https://realms.test/api/shop/stripe/webhook", {
      method: "POST",
      headers: { "stripe-signature": await signWebhook(underpaidPayload, CREDS.webhookSecret, NOW + 30) },
      body: underpaidPayload,
    }),
    world,
  );
  const refundDue = await poll("pi_underpaid");
  expect([refundDue.status, await refundDue.json()]).toEqual([
    409,
    { error: "refund_due", refund: { token: "usd", wei: "500" } },
  ]);
});

it("handles Stripe charge.refunded and charge.dispute.created webhooks cleanly without double-refunding or delivering", async () => {
  const { world } = await setup(true);
  world.creditFragments = async () => new Response(null, { status: 503 });

  const sendWebhook = async (event: unknown, offset = 0) => {
    const body = JSON.stringify(event);
    return handleStripeWebhook(
      new Request("https://realms.test/api/shop/stripe/webhook", {
        method: "POST",
        headers: { "stripe-signature": await signWebhook(body, CREDS.webhookSecret, NOW + offset) },
        body,
      }),
      world,
    );
  };

  await world.db
    .prepare(
      `INSERT INTO "stripe_payment_intents" ("intent_id", "owner", "chain_id", "game_id", "fragments", "cents", "status", "created_at")
       VALUES ('pi_refunded', ?1, '0x1', 7, 500, 500, 'created', ?2),
              ('pi_disputed', ?1, '0x1', 7, 500, 500, 'created', ?2)`,
    )
    .bind(OWNER, NOW)
    .run();

  await sendWebhook({
    type: "payment_intent.succeeded",
    data: { object: { id: "pi_refunded", amount_received: 500, currency: "usd" } },
  });
  await sendWebhook(
    {
      type: "payment_intent.succeeded",
      data: { object: { id: "pi_disputed", amount_received: 500, currency: "usd" } },
    },
    1,
  );

  const partialRefundResp = await sendWebhook(
    {
      type: "charge.refunded",
      data: {
        object: {
          id: "ch_1",
          payment_intent: "pi_refunded",
          refunded: false,
          amount_refunded: 200,
          refunds: { data: [{ id: "re_partial_1" }] },
        },
      },
    },
    2,
  );
  expect(partialRefundResp.status).toBe(200);
  expect(
    (await world.db.prepare(`SELECT "receipt" FROM "fragment_credits" WHERE "receipt" = 'stripe:pi_refunded'`).all())
      .results,
  ).toHaveLength(1);
  expect(
    (
      await world.db
        .prepare(`SELECT "refund_id" AS "refundId" FROM "stripe_payment_intents" WHERE "intent_id" = 'pi_refunded'`)
        .first<{ refundId: string | null }>()
    )?.refundId,
  ).toBeNull();

  const refundResp = await sendWebhook(
    {
      type: "charge.refunded",
      data: {
        object: {
          id: "ch_1",
          payment_intent: "pi_refunded",
          refunded: true,
          amount_refunded: 500,
          refunds: { data: [{ id: "re_wh_1" }] },
        },
      },
    },
    3,
  );
  expect(refundResp.status).toBe(200);

  const disputeResp = await sendWebhook(
    {
      type: "charge.dispute.created",
      data: { object: { id: "dp_1", payment_intent: "pi_disputed" } },
    },
    4,
  );
  expect(disputeResp.status).toBe(200);

  const pendingCredits = await world.db.prepare(`SELECT "receipt" FROM "fragment_credits"`).all();
  expect(pendingCredits.results).toEqual([]);

  const refundIntent = await world.db
    .prepare(`SELECT "refund_id" AS "refundId" FROM "stripe_payment_intents" WHERE "intent_id" = 'pi_refunded'`)
    .first<{ refundId: string | null }>();
  expect(refundIntent?.refundId).toBe("re_wh_1");

  await world.db
    .prepare(
      `INSERT INTO "stripe_payment_intents" ("intent_id", "owner", "chain_id", "game_id", "fragments", "cents", "status", "created_at")
       VALUES ('pi_owed', ?1, '0x1', 7, 500, 500, 'unfulfilled_underpaid', ?2)`,
    )
    .bind(OWNER, NOW)
    .run();
  await world.db
    .prepare(
      `INSERT INTO "store_receipts" ("receipt", "product", "received_at", "owner", "outcome")
       VALUES ('stripe:pi_owed', 'stripe', ?1, ?2, 'unfulfilled_underpaid')`,
    )
    .bind(NOW, OWNER)
    .run();

  await sendWebhook(
    {
      type: "charge.refunded",
      data: { object: { id: "ch_owed", payment_intent: "pi_owed", refunded: false, amount_refunded: 100 } },
    },
    5,
  );
  expect(((await (await handleShopRefunds(world.db)).json()) as { refunds: unknown[] }).refunds).toHaveLength(1);

  await sendWebhook(
    {
      type: "charge.refunded",
      data: { object: { id: "ch_owed", payment_intent: "pi_owed", refunded: true, amount_refunded: 500 } },
    },
    6,
  );
  expect(((await (await handleShopRefunds(world.db)).json()) as { refunds: unknown[] }).refunds).toEqual([]);
});

it("enforces the daily Fragment cap atomically when two Stripe intents race past the pre-check", async () => {
  const { world } = await setup(true);
  await seedSettledFragments(world.db, OWNER, 9_000, NOW);
  let nextIntent = 0;
  let releaseFirstFetch!: () => void;
  const firstFetchGate = new Promise<void>((resolve) => {
    releaseFirstFetch = resolve;
  });
  let cancelled: string[] = [];
  world.fetchImpl = vi.fn<typeof fetch>(async (input) => {
    const url = String(input);
    if (url.endsWith("/cancel")) {
      cancelled.push(url);
      return Response.json({ id: "canceled" });
    }
    const num = ++nextIntent;
    if (num === 1) await firstFetchGate;
    return Response.json({ id: `pi_race_${num}`, client_secret: `pi_race_${num}_secret` });
  });

  const makeReq = () =>
    handleStripeIntent(
      new Request("https://realms.test/api/shop/stripe/intent", {
        method: "POST",
        body: JSON.stringify({ chain: "0x1", game: 7, fragments: 1_000 }),
      }),
      signedIn(OWNER),
      world,
    );

  const p1 = makeReq();
  const p2 = makeReq();
  await new Promise((resolve) => setTimeout(resolve, 10));
  releaseFirstFetch();
  const [r1, r2] = await Promise.all([p1, p2]);
  expect([r1.status, r2.status].sort()).toEqual([200, 429]);
  expect(cancelled).toHaveLength(1);
});

it("refuses to settle or deliver credits when charge.refunded, charge.dispute.created, or payment_intent.canceled arrives before payment_intent.succeeded", async () => {
  const { world, credits } = await setup(true);
  const packCredits: unknown[] = [];
  world.creditPack = async (credit) => {
    packCredits.push(credit);
    return Response.json({ id: "0x2" });
  };
  const sendWebhook = async (event: unknown, offset = 0) => {
    const body = JSON.stringify(event);
    return handleStripeWebhook(
      new Request("https://realms.test/api/shop/stripe/webhook", {
        method: "POST",
        headers: { "stripe-signature": await signWebhook(body, CREDS.webhookSecret, NOW + offset) },
        body,
      }),
      world,
    );
  };
  const poll = (id: string) =>
    handleStripePayment(new Request(`https://realms.test/api/shop/stripe/intent/${id}`), signedIn(OWNER), world);

  await world.db
    .prepare(
      `INSERT INTO "stripe_payment_intents" ("intent_id", "owner", "chain_id", "game_id", "fragments", "target_kind", "pack_id", "cents", "status", "created_at")
       VALUES ('pi_ooo_refund', ?1, '0x1', 7, 500, 'fragments', NULL, 500, 'created', ?2),
              ('pi_ooo_dispute', ?1, '0x1', 7, 500, 'fragments', NULL, 500, 'created', ?2),
              ('pi_ooo_cancel', ?1, '0x1', 7, 500, 'fragments', NULL, 500, 'created', ?2),
              ('pi_ooo_pack_refund', ?1, '0x1', 7, 499, 'pack', 'Welcome', 499, 'created', ?2)`,
    )
    .bind(OWNER, NOW)
    .run();

  await sendWebhook(
    {
      type: "charge.refunded",
      data: {
        object: {
          id: "ch_ooo_1",
          payment_intent: "pi_ooo_refund",
          refunded: true,
          amount_refunded: 500,
          refunds: { data: [{ id: "re_ooo_1" }] },
        },
      },
    },
    1,
  );
  await sendWebhook(
    {
      type: "charge.dispute.created",
      data: { object: { id: "dp_ooo_1", payment_intent: "pi_ooo_dispute" } },
    },
    2,
  );
  await sendWebhook(
    {
      type: "payment_intent.canceled",
      data: { object: { id: "pi_ooo_cancel" } },
    },
    3,
  );
  await sendWebhook(
    {
      type: "charge.refunded",
      data: {
        object: {
          id: "ch_ooo_pack",
          payment_intent: "pi_ooo_pack_refund",
          refunded: true,
          amount_refunded: 499,
          refunds: { data: [{ id: "re_ooo_pack" }] },
        },
      },
    },
    4,
  );

  for (const [id, cents] of [
    ["pi_ooo_refund", 500],
    ["pi_ooo_dispute", 500],
    ["pi_ooo_cancel", 500],
    ["pi_ooo_pack_refund", 499],
  ] as const) {
    const resp = await sendWebhook(
      {
        type: "payment_intent.succeeded",
        data: { object: { id, amount_received: cents, currency: "usd" } },
      },
      10,
    );
    expect(resp.status).toBe(200);
    const statusResp = await poll(id);
    expect([statusResp.status, await statusResp.json()]).toEqual([409, { error: "payment_refused" }]);
  }

  expect(credits).toEqual([]);
  expect(packCredits).toEqual([]);
  expect((await world.db.prepare(`SELECT "receipt" FROM "store_receipts"`).all()).results).toEqual([]);
  expect((await world.db.prepare(`SELECT "receipt" FROM "fragment_credits"`).all()).results).toEqual([]);
  expect((await world.db.prepare(`SELECT "receipt" FROM "direct_shop_fulfillments"`).all()).results).toEqual([]);
});

const intentRequest = (fragments: number) =>
  new Request("https://realms.test/api/shop/stripe/intent", {
    method: "POST",
    body: JSON.stringify({ chain: "0x1", game: 7, fragments }),
  });

const stripeIntents = (stripeStatus: () => string) => {
  const created: string[] = [];
  const read: string[] = [];
  const fetchImpl = vi.fn<typeof fetch>(async (input, init) => {
    expect(init?.redirect).toBe("manual");
    if (init?.method === "POST") {
      const id = `pi_open_${created.length + 1}`;
      created.push(id);
      return Response.json({ id, client_secret: `${id}_secret` });
    }
    const id = String(input).split("/").pop()!;
    read.push(id);
    return Response.json({ id, client_secret: `${id}_secret`, status: stripeStatus(), amount: 1_000 });
  });
  return { created, read, fetchImpl };
};

it("hands back the account's open PaymentIntent for the same purchase instead of minting another", async () => {
  const { world } = await setup(true);
  const stripe = stripeIntents(() => "requires_payment_method");
  world.fetchImpl = stripe.fetchImpl;
  const ask = async (fragments: number) =>
    (await handleStripeIntent(intentRequest(fragments), signedIn(OWNER), world)).json();

  expect(await ask(1_000)).toMatchObject({ intentId: "pi_open_1", clientSecret: "pi_open_1_secret" });
  expect(await ask(1_000)).toMatchObject({ intentId: "pi_open_1", clientSecret: "pi_open_1_secret" });
  expect(await ask(500)).toMatchObject({ intentId: "pi_open_2" });
  expect(stripe.created).toEqual(["pi_open_1", "pi_open_2"]);
  expect(stripe.read).toEqual(["pi_open_1"]);
  const rows = await world.db.prepare('SELECT COUNT(*) AS "n" FROM "stripe_payment_intents"').first<{ n: number }>();
  expect(Number(rows?.n)).toBe(2);
});

it.each(["processing", "succeeded", "canceled"])(
  "mints a new PaymentIntent when Stripe reports the open one as %s",
  async (status) => {
    const { world } = await setup(true);
    const stripe = stripeIntents(() => status);
    world.fetchImpl = stripe.fetchImpl;
    await handleStripeIntent(intentRequest(1_000), signedIn(OWNER), world);
    const again = await handleStripeIntent(intentRequest(1_000), signedIn(OWNER), world);
    expect(await again.json()).toMatchObject({ intentId: "pi_open_2" });
    expect(stripe.created).toEqual(["pi_open_1", "pi_open_2"]);
  },
);

it("refuses a new PaymentIntent past the account's budget without asking Stripe, and still hands back an open one", async () => {
  const { world } = await setup(true);
  const stripe = stripeIntents(() => "requires_payment_method");
  world.fetchImpl = stripe.fetchImpl;
  expect((await handleStripeIntent(intentRequest(1_000), signedIn(OWNER), world)).status).toBe(200);
  world.allowsIntent = async () => false;
  const refused = await handleStripeIntent(intentRequest(500), signedIn(OWNER), world);
  expect([refused.status, await refused.json()]).toEqual([429, { error: "too_many_requests" }]);
  expect(await (await handleStripeIntent(intentRequest(1_000), signedIn(OWNER), world)).json()).toMatchObject({
    intentId: "pi_open_1",
  });
  expect(stripe.created).toEqual(["pi_open_1"]);
});
