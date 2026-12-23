import { expect, it, vi } from "vitest";
import { SHOP_PACKS, type ShopPackId } from "@bibliothecadao/eternum/game-client";

import { handleAccountHistory } from "./account-history";
import type { IdentityAuth } from "./auth";
import type { IdentityEnv } from "./env";
import { deliverFirstPurchaseGifts } from "./first-purchase-gift";
import { handleGloryCarry, handleOperatorCredit, handleSkinGrant } from "./fragment-credit";
import { handleOperatorAward } from "./operator-credits";
import { awardCodeMinterOf } from "./seal-codes";
import { createTestD1 } from "../../../packages/value-ledger/test-support/d1";
import { migrationStatements } from "./workerd-harness";

const QUOTED_CENTS = SHOP_PACKS.Expedition.cents + 50;

const PLAYER = "0xa1";
const GAME = { chainId: "0x1", gameId: 7 };
const NOW = 1_800_000_000;

const setup = async (held: { seal: boolean; welcome: boolean }) => {
  const db = createTestD1();
  await db.batch(migrationStatements().map((sql) => db.prepare(sql)));
  await db
    .prepare(
      `INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt", "realmsId")
       VALUES (?1, ?1, ?1 || '@realms.test', 1, 1, 1, ?1)`,
    )
    .bind(PLAYER)
    .run();
  const relay = {
    creditFragments: vi.fn(async (_credit: unknown) => ({ entry: { id: "0x1" } })),
    creditPack: vi.fn(async (_credit: unknown) => ({ entry: { id: "0x1" } })),
    grantDirectSeal: vi.fn(async (_grant: unknown) => ({ entry: { id: "0x1", granted: true } })),
    carryGlory: vi.fn(async (_carry: unknown) => ({ entry: { glory: "629250000000" } })),
    grantSkin: vi.fn(async (_grant: unknown) => ({ entry: { skin: 4 } })),
  };
  const env = { DB: db, OPERATOR_TOKEN: "operator-secret", BETTER_AUTH_SECRET: "hash-secret", VALUE_RELAY: relay };
  const world = {
    db,
    relay,
    readEntitlements: async () => ({
      sealHeld: held.seal,
      claimedPacks: new Set<ShopPackId>(held.welcome ? ["Welcome"] : []),
    }),
    mintAwardCode: awardCodeMinterOf(env),
    now: () => NOW,
  };
  const award = async (id: string, kind: "seal" | "welcome-pack", gameId = GAME.gameId) => {
    const response = await handleOperatorAward(
      new Request("https://realms.test/api/operator/awards", {
        method: "POST",
        body: JSON.stringify({ ...GAME, gameId, realmsId: PLAYER, id, kind, label: "Giveaway" }),
      }),
      world,
    );
    return [response.status, await response.json()];
  };
  const codes = async () =>
    (
      await db
        .prepare(`SELECT "kind", "gifted_by" AS "giftedBy" FROM "seal_codes" WHERE "gift_event_id" LIKE 'award:%'`)
        .all<{ kind: string; giftedBy: string }>()
    ).results;
  const history = async () => {
    const auth = { api: { getSession: async () => ({ user: { realmsId: PLAYER } }) } } as unknown as IdentityAuth;
    const response = await handleAccountHistory(new Request("https://realms.test/api/account/history"), auth, db);
    return (await response.json()) as {
      purchases: unknown[];
      credits: { id: string; kind: string; codeKind: string | null; label: string; gameId: number }[];
      redeemed: unknown[];
    };
  };
  return { db, relay, env, award, codes, history };
};

it("gives a player who lacks the Seal the Seal itself, and one who holds it a gift code per award id; a resent id writes nothing", async () => {
  const lacking = await setup({ seal: false, welcome: false });
  expect(await lacking.award("giveaway-1:ana", "seal")).toEqual([
    200,
    { id: "giveaway-1:ana", given: "credit", kind: "seal" },
  ]);
  expect(lacking.relay.grantDirectSeal).toHaveBeenCalledWith({ ...GAME, realmsId: PLAYER, id: "giveaway-1:ana" });
  expect(await lacking.codes()).toEqual([]);

  const holder = await setup({ seal: true, welcome: true });
  expect(await holder.award("s1-playtest:seal:ana", "seal")).toEqual([
    200,
    { id: "s1-playtest:seal:ana", given: "code", kind: "seal" },
  ]);
  expect(await holder.award("s1-playtest:seal:ana", "seal")).toEqual([
    200,
    { id: "s1-playtest:seal:ana", given: "code", kind: "seal" },
  ]);
  expect(await holder.codes()).toEqual([{ kind: "seal", giftedBy: PLAYER }]);
  await holder.award("giveaway-2:ana", "seal");
  await holder.award("giveaway-3:ana", "welcome-pack");
  expect((await holder.codes()).map(({ kind }) => kind).sort()).toEqual(["seal", "seal", "welcome-pack"]);
  expect(holder.relay.grantDirectSeal).not.toHaveBeenCalled();
  expect(await holder.award("giveaway-2:ana", "welcome-pack")).toEqual([409, { error: "award_id_taken" }]);
  expect(await holder.award("giveaway-2:ana", "seal", 8)).toEqual([409, { error: "award_id_taken" }]);
  expect((await holder.codes()).length).toBe(3);
  expect((await holder.history()).credits.map(({ id, kind, codeKind, label }) => [id, kind, codeKind, label])).toEqual(
    expect.arrayContaining([
      ["s1-playtest:seal:ana", "code", "seal", "Giveaway"],
      ["giveaway-2:ana", "code", "seal", "Giveaway"],
      ["giveaway-3:ana", "code", "welcome-pack", "Giveaway"],
    ]),
  );
});

it("records each labelled operator credit to the player's game account and lists it beside their purchases and redeemed codes", async () => {
  const { db, relay, env, history } = await setup({ seal: false, welcome: false });
  const credit = async (route: string, body: Record<string, unknown>) =>
    handleOperatorCredit(
      new Request(`https://realms.test/api/operator/credits/${route}`, { method: "POST", body: JSON.stringify(body) }),
      env as unknown as IdentityEnv,
      route,
      () => NOW,
    );
  const base = { ...GAME, realmsId: PLAYER, label: "S1 playtest" };
  expect((await credit("fragments", { ...base, id: "s1-playtest:fragments:ana", amount: 420 })).status).toBe(200);
  expect((await credit("pack", { ...base, id: "s1-playtest:welcome:ana", packId: "Welcome" })).status).toBe(200);
  expect(relay.creditFragments).toHaveBeenCalledWith({
    ...GAME,
    realmsId: PLAYER,
    id: "s1-playtest:fragments:ana",
    amount: 420,
  });
  expect((await credit("fragments", { ...GAME, realmsId: PLAYER, id: "unlabelled", amount: 1 })).status).toBe(400);
  expect((await credit("pack", { ...base, gameId: 8, id: "s1-playtest:welcome:ana", packId: "Welcome" })).status).toBe(
    200,
  );

  await db
    .prepare(
      `INSERT INTO "fragment_quotes" ("id", "owner", "chain_id", "game_id", "fragments", "lords_wei", "token", "treasury",
         "expires_at", "created_at", "transaction_hash", "target_kind", "pack_id", "cents")
       VALUES ('quoted', ?1, '0x1', 7, 1, '1', '0x1', '0x1', 1, 1700000050, '0xtx2', 'pack', 'Expedition', ?2),
              ('before-cents', ?1, '0x1', 7, 1, '1', '0x1', '0x1', 1, 1700000000, '0xtx', 'pack', 'Expedition', NULL)`,
    )
    .bind(PLAYER, QUOTED_CENTS)
    .run();
  await db
    .prepare(
      `INSERT INTO "seal_codes" ("code_hash", "label", "kind", "owner", "redeemed_at") VALUES ('h', 'x', 'welcome-pack', ?1, 1700000100)`,
    )
    .bind(PLAYER)
    .run();
  const listed = await history();
  expect(listed.credits.map(({ id, kind, label, gameId }) => [id, kind, label, gameId]).sort()).toEqual([
    ["s1-playtest:fragments:ana", "fragments", "S1 playtest", 7],
    ["s1-playtest:welcome:ana", "pack", "S1 playtest", 7],
    ["s1-playtest:welcome:ana", "pack", "S1 playtest", 8],
  ]);
  expect(listed.purchases).toEqual([
    {
      id: "quoted",
      rail: "starknet",
      target: { kind: "pack", packId: "Expedition", gift: false },
      cents: QUOTED_CENTS,
      paidAt: 1700000050,
      refunded: false,
    },
    {
      id: "before-cents",
      rail: "starknet",
      target: { kind: "pack", packId: "Expedition", gift: false },
      cents: SHOP_PACKS.Expedition.cents,
      paidAt: 1700000000,
      refunded: false,
    },
  ]);
  expect(listed.redeemed).toEqual([{ kind: "welcome-pack", redeemedAt: 1700000100 }]);
});

it("brings no first purchase gift with an award or a credit of ours", async () => {
  const { db, env, award } = await setup({ seal: false, welcome: false });
  expect(await award("giveaway-1:ana", "seal")).toEqual([200, { id: "giveaway-1:ana", given: "credit", kind: "seal" }]);
  const credited = await handleOperatorCredit(
    new Request("https://realms.test/api/operator/credits/pack", {
      method: "POST",
      body: JSON.stringify({ ...GAME, realmsId: PLAYER, id: "thanks:ana", packId: "Expedition", label: "Thanks" }),
    }),
    env as unknown as IdentityEnv,
    "pack",
    () => NOW,
  );
  expect(credited.status).toBe(200);
  const creditFirstPurchaseGift = vi.fn(async () => Response.json({ id: "0x1" }));
  await deliverFirstPurchaseGifts({ db, creditFirstPurchaseGift });
  expect(creditFirstPurchaseGift.mock.calls).toEqual([]);
});

it("sends a Season 1 Glory carry to the relay as given and keeps no credit record of it, its receipt being on the chain", async () => {
  const { relay, env, history } = await setup({ seal: false, welcome: false });
  const carry = { chainId: "0x1", realmsId: PLAYER, glory: "629250000000" };
  const response = await handleGloryCarry(
    new Request("https://realms.test/api/operator/glory-carry", { method: "POST", body: JSON.stringify(carry) }),
    env as unknown as IdentityEnv,
  );
  expect([response.status, await response.json()]).toEqual([200, { glory: "629250000000" }]);
  expect(relay.carryGlory).toHaveBeenCalledWith(carry);
  expect((await history()).credits).toEqual([]);
  const refused = await handleGloryCarry(
    new Request("https://realms.test/api/operator/glory-carry", { method: "GET" }),
    env as unknown as IdentityEnv,
  );
  expect(refused.status).toBe(404);
});

it("sends an account's skin to the relay as given and keeps no credit record of it, its receipt being on the chain", async () => {
  const { relay, env, history } = await setup({ seal: false, welcome: false });
  const grant = { chainId: "0x1", realmsId: PLAYER, skin: 4 };
  const response = await handleSkinGrant(
    new Request("https://realms.test/api/operator/skin-grant", { method: "POST", body: JSON.stringify(grant) }),
    env as unknown as IdentityEnv,
  );
  expect([response.status, await response.json()]).toEqual([200, { skin: 4 }]);
  expect(relay.grantSkin).toHaveBeenCalledWith(grant);
  expect((await history()).credits).toEqual([]);
});

it("answers that an account is deleted for every carry, and sends nothing to the relay", async () => {
  const { relay, db, env } = await setup({ seal: false, welcome: false });
  await db.prepare(`INSERT INTO "account_deletions" ("realms_id", "deleted_at") VALUES (?, ?)`).bind(PLAYER, NOW).run();
  const post = (body: object) =>
    new Request("https://realms.test/api/operator", { method: "POST", body: JSON.stringify(body) });
  const identity = env as unknown as IdentityEnv;
  const credit = { ...GAME, realmsId: PLAYER, id: "carry:1", amount: 5, label: "Carry" };
  const answers = [
    await handleGloryCarry(post({ chainId: "0x1", realmsId: PLAYER, glory: "1" }), identity),
    await handleSkinGrant(post({ chainId: "0x1", realmsId: PLAYER, skin: 4 }), identity),
    await handleOperatorCredit(post(credit), identity, "fragments", () => NOW),
  ];
  for (const answer of answers)
    expect([answer.status, await answer.json()]).toEqual([410, { error: "account_deleted" }]);
  expect(relay.carryGlory).not.toHaveBeenCalled();
  expect(relay.grantSkin).not.toHaveBeenCalled();
  expect(relay.creditFragments).not.toHaveBeenCalled();
});
