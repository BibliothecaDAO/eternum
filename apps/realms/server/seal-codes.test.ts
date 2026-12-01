import { afterEach, expect, it, vi } from "vitest";

import type { IdentityAuth } from "./auth";
import { deriveGiftSealCode, readSealCode, sealCodeHashes } from "./public-codes";
import {
  deliverQueuedSealGrants,
  giftCodeMinterOf,
  handleGiftedSealCodes,
  handleOperatorSealCodes,
  handleSealCode,
  holdsSeal,
  type GiftSealWorld,
  type SealCodeWorld,
} from "./seal-codes";
import type { ShopPackId } from "@bibliothecadao/eternum/game-client";
import type { PackCredit } from "./fragment-credit";
import type { EnteredGames, NamedGame } from "./shop-game";
import { createTestD1 } from "./test-d1";
import { migrationStatements } from "./workerd-harness";

const databases: { close(): Promise<void> }[] = [];
afterEach(async () => {
  for (const database of databases.splice(0)) await database.close();
});

const PLAYER = "0xa1";
const GAME: NamedGame = { chainId: "0x1", gameId: 7 };
const SECRET = "a-test-secret-with-at-least-thirty-two-bytes";
const HASH_KEY = "a-server-only-key-that-never-reaches-the-database";
const KEYS = { secret: SECRET, hashKey: HASH_KEY };
const legacyHash = async (code: string) => (await sealCodeHashes(code, HASH_KEY)).legacy;
const keyedHash = async (code: string) => (await sealCodeHashes(code, HASH_KEY)).keyed;

const sealCodes = async (entered: NamedGame[] | EnteredGames, allowsAttempt = async (_owner: string) => true) => {
  const database = createTestD1();
  databases.push(database);
  const { db } = database;
  await db.batch(migrationStatements().map((sql) => db.prepare(sql)));
  for (const realmsId of [PLAYER, "0xb2", "0xc3"])
    await db
      .prepare(
        `INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt", "realmsId")
         VALUES (?1, ?1, ?1 || '@realms.test', 1, 1, 1, ?1)`,
      )
      .bind(realmsId)
      .run();
  for (const code of ["CHARM234", "BRAVE234"])
    await db
      .prepare('INSERT INTO "seal_codes" ("code_hash", "label") VALUES (?, ?)')
      .bind(await legacyHash(code), "playtest")
      .run();
  const grantSeal = vi.fn(async (_game: NamedGame, _realmsId: string) => Response.json({}));
  const creditPack = vi.fn(async (_credit: PackCredit) => Response.json({}));
  const readEntitlements = vi.fn(async (_realmsId: string, _game: NamedGame) => ({
    sealHeld: false,
    claimedPacks: new Set<ShopPackId>(),
  }));
  const world: SealCodeWorld = {
    db,
    hashKey: HASH_KEY,
    allowsAttempt,
    enteredGames: typeof entered === "function" ? entered : async () => entered,
    grantSeal,
    creditPack,
    readEntitlements,
  };
  const redeem = async (realmsId: string, code: string) => {
    const auth = { api: { getSession: async () => ({ user: { realmsId } }) } } as unknown as IdentityAuth;
    const request = new Request("https://realms.test/api/seal-code", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code }),
    });
    const response = await handleSealCode(request, auth, world);
    return [response.status, await response.json()];
  };
  const queued = async () => (await db.prepare('SELECT "owner" FROM "seal_grants"').all()).results;
  const mint = async (body: unknown) =>
    handleOperatorSealCodes(
      new Request("https://realms.test/api/operator/seal-codes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
      db,
      KEYS,
    );
  return { db, grantSeal, creditPack, readEntitlements, redeem, world, queued, mint };
};

it("grants a code redeemed in a running game at once, and a grant the relay refused on the next cron, once", async () => {
  const { grantSeal, redeem, world, queued } = await sealCodes([GAME]);
  grantSeal.mockResolvedValueOnce(Response.json({ error: "seal_grant_unavailable" }, { status: 503 }));
  expect(await redeem(PLAYER, "CHARM234")).toEqual([200, { held: true, granted: "seal" }]);
  expect(await queued()).toEqual([{ owner: PLAYER }]);
  await deliverQueuedSealGrants(world);
  await deliverQueuedSealGrants(world);
  expect(grantSeal.mock.calls).toEqual([
    [GAME, PLAYER],
    [GAME, PLAYER],
  ]);
  expect(await queued()).toEqual([]);
});

it("mints Welcome Pack codes, credits one redeemed code's pack once in the player's game, and refuses a second without spending it", async () => {
  const { db, creditPack, redeem, queued, mint } = await sealCodes([GAME]);
  const minted = await mint({ label: "welcome-giveaway", count: 2, kind: "welcome-pack" });
  expect(minted.status).toBe(201);
  const { kind, codes } = (await minted.json()) as { kind: string; codes: string[] };
  expect(kind).toBe("welcome-pack");

  expect(await redeem(PLAYER, codes[0]!)).toEqual([200, { held: false, granted: "welcome-pack" }]);
  expect(creditPack.mock.calls).toEqual([
    [
      {
        ...GAME,
        realmsId: PLAYER,
        id: `welcome-pack-code:${await keyedHash(readSealCode(codes[0]!)!)}`,
        packId: "Welcome",
      },
    ],
  ]);
  expect(await queued()).toEqual([]);
  expect(await holdsSeal(db, PLAYER)).toBe(false);

  expect(await redeem(PLAYER, codes[1]!)).toEqual([409, { error: "welcome_pack_held" }]);
  expect(creditPack).toHaveBeenCalledTimes(1);
  expect(await redeem("0xb2", codes[1]!)).toEqual([200, { held: false, granted: "welcome-pack" }]);
  expect(await redeem(PLAYER, "CHARM234")).toEqual([200, { held: true, granted: "seal" }]);
  expect(await holdsSeal(db, PLAYER)).toBe(true);

  expect((await mint({ label: "welcome-giveaway", count: 2, kind: "seal" })).status).toBe(409);
  expect((await mint({ label: "other", count: 1, kind: "skin" })).status).toBe(400);
});

it("keeps a Welcome Pack queued until the player enters a game, then credits it once", async () => {
  let games: NamedGame[] = [];
  const { creditPack, redeem, world, queued, mint } = await sealCodes(async () => games);
  const { codes } = (await (await mint({ label: "welcome-later", count: 1, kind: "welcome-pack" })).json()) as {
    codes: string[];
  };

  expect(await redeem(PLAYER, codes[0]!)).toEqual([200, { held: false, granted: "welcome-pack" }]);
  expect(creditPack).not.toHaveBeenCalled();
  expect(await queued()).toEqual([{ owner: PLAYER }]);

  games = [GAME];
  creditPack.mockResolvedValueOnce(Response.json({ error: "value_service_unavailable" }, { status: 503 }));
  await deliverQueuedSealGrants(world);
  expect(await queued()).toEqual([{ owner: PLAYER }]);
  creditPack.mockResolvedValueOnce(Response.json({ error: "already_credited" }, { status: 409 }));
  await deliverQueuedSealGrants(world);
  expect(await queued()).toEqual([]);
  await deliverQueuedSealGrants(world);
  expect(creditPack).toHaveBeenCalledTimes(2);
});

it("refuses a Welcome Pack code, unspent, to a player whose game already holds the pack, and keeps a pack every game refuses queued for one that can take it", async () => {
  const { db, creditPack, readEntitlements, redeem, world, queued, mint } = await sealCodes([GAME]);
  const { codes } = (await (await mint({ label: "welcome-owned", count: 2, kind: "welcome-pack" })).json()) as {
    codes: string[];
  };
  readEntitlements.mockResolvedValueOnce({ sealHeld: false, claimedPacks: new Set<ShopPackId>(["Welcome"]) });
  expect(await redeem(PLAYER, codes[0]!)).toEqual([409, { error: "welcome_pack_held" }]);
  expect(creditPack).not.toHaveBeenCalled();
  expect(
    await db
      .prepare('SELECT "owner" FROM "seal_codes" WHERE "code_hash" = ?')
      .bind(await keyedHash(readSealCode(codes[0]!)!))
      .first(),
  ).toEqual({ owner: null });

  creditPack.mockResolvedValueOnce(Response.json({ error: "pack_already_claimed" }, { status: 409 }));
  expect(await redeem("0xb2", codes[1]!)).toEqual([200, { held: false, granted: "welcome-pack" }]);
  expect(await queued()).toEqual([{ owner: "0xb2" }]);
  readEntitlements.mockResolvedValue({ sealHeld: false, claimedPacks: new Set<ShopPackId>(["Welcome"]) });
  await deliverQueuedSealGrants(world);
  expect(creditPack).toHaveBeenCalledTimes(1);
  expect(await queued()).toEqual([{ owner: "0xb2" }]);
  expect(
    await db
      .prepare('SELECT "owner" FROM "seal_codes" WHERE "code_hash" = ?')
      .bind(await keyedHash(readSealCode(codes[1]!)!))
      .first(),
  ).toEqual({ owner: "0xb2" });

  const NEXT: NamedGame = { chainId: "0x1", gameId: 9 };
  readEntitlements.mockImplementation(async (_realmsId, game) => ({
    sealHeld: false,
    claimedPacks: new Set<ShopPackId>(game.gameId === NEXT.gameId ? [] : ["Welcome"]),
  }));
  world.enteredGames = async () => [GAME, NEXT];
  await deliverQueuedSealGrants(world);
  expect(creditPack.mock.lastCall![0]).toMatchObject({ ...NEXT, realmsId: "0xb2" });
  expect(await queued()).toEqual([]);
});

it("moves a Welcome Pack code past a game that refuses it for good to the next game the player entered, and never back", async () => {
  const LATER: NamedGame = { chainId: "0x1", gameId: 8 };
  const { creditPack, redeem, world, queued, mint } = await sealCodes([GAME, LATER]);
  const { codes } = (await (await mint({ label: "welcome-refused", count: 1, kind: "welcome-pack" })).json()) as {
    codes: string[];
  };
  creditPack.mockResolvedValueOnce(Response.json({ error: "game_not_found" }, { status: 409 }));
  expect(await redeem(PLAYER, codes[0]!)).toEqual([200, { held: false, granted: "welcome-pack" }]);
  expect(await queued()).toEqual([{ owner: PLAYER }]);
  await deliverQueuedSealGrants(world);
  expect(creditPack.mock.calls.map(([credit]) => credit.gameId)).toEqual([GAME.gameId, LATER.gameId]);
  expect(await queued()).toEqual([]);
  await deliverQueuedSealGrants(world);
  expect(creditPack).toHaveBeenCalledTimes(2);
});

it("sends a Welcome Pack code's credit to the one game it was bound to, even when the player's games change before a retry", async () => {
  let games: NamedGame[] = [GAME];
  const { creditPack, redeem, world, queued, mint } = await sealCodes(async () => games);
  const { codes } = (await (await mint({ label: "welcome-bound", count: 1, kind: "welcome-pack" })).json()) as {
    codes: string[];
  };
  creditPack.mockResolvedValueOnce(Response.json({ error: "value_service_unavailable" }, { status: 503 }));
  expect(await redeem(PLAYER, codes[0]!)).toEqual([200, { held: false, granted: "welcome-pack" }]);
  expect(await queued()).toEqual([{ owner: PLAYER }]);

  games = [{ chainId: "0x1", gameId: 8 }, GAME];
  await deliverQueuedSealGrants(world);
  expect(creditPack.mock.calls.map(([credit]) => credit.gameId)).toEqual([GAME.gameId, GAME.gameId]);
  expect(await queued()).toEqual([]);
});

it("credits a redeemed Welcome Pack code once and grants nothing on a second entry, even after a new season game opens", async () => {
  let games: NamedGame[] = [GAME];
  const { creditPack, redeem, queued, mint } = await sealCodes(async () => games);
  const { codes } = (await (await mint({ label: "welcome-again", count: 1, kind: "welcome-pack" })).json()) as {
    codes: string[];
  };
  expect(await redeem(PLAYER, codes[0]!)).toEqual([200, { held: false, granted: "welcome-pack" }]);
  games = [{ chainId: "0x1", gameId: 8 }];
  expect(await redeem(PLAYER, codes[0]!)).toEqual([
    200,
    { held: false, redeemed: { kind: "welcome-pack", queued: false } },
  ]);
  expect(creditPack).toHaveBeenCalledTimes(1);
  expect(await queued()).toEqual([]);
});

it("refuses a Welcome Pack code, unspent, while the player's games cannot say whether they hold the pack", async () => {
  const { db, readEntitlements, creditPack, redeem, mint } = await sealCodes([GAME]);
  const { codes } = (await (await mint({ label: "welcome-unknown", count: 1, kind: "welcome-pack" })).json()) as {
    codes: string[];
  };
  readEntitlements.mockRejectedValueOnce(new Error("herald answered 503"));
  expect(await redeem(PLAYER, codes[0]!)).toEqual([503, { error: "seal_codes_unavailable" }]);
  expect(creditPack).not.toHaveBeenCalled();
  expect(
    await db
      .prepare('SELECT "owner" FROM "seal_codes" WHERE "code_hash" = ?')
      .bind(await keyedHash(readSealCode(codes[0]!)!))
      .first(),
  ).toEqual({ owner: null });
});

it("keeps a held code's grant queued while a shard cannot say which games the account entered", async () => {
  const entered = vi
    .fn<EnteredGames>()
    .mockResolvedValueOnce([])
    .mockRejectedValueOnce(new Error("games directory answered 503"))
    .mockRejectedValueOnce(new Error("games directory answered 503"))
    .mockResolvedValue([GAME]);
  const { grantSeal, redeem, world, queued } = await sealCodes(entered);
  expect(await redeem(PLAYER, "CHARM234")).toEqual([200, { held: true, granted: "seal" }]);
  await deliverQueuedSealGrants(world);
  expect(grantSeal).not.toHaveBeenCalled();
  expect(await queued()).toEqual([{ owner: PLAYER }]);
  await deliverQueuedSealGrants(world);
  expect(grantSeal.mock.calls).toEqual([[GAME, PLAYER]]);
  expect(await queued()).toEqual([]);
});

it("answers a code its own account already redeemed with what it gave, and whether it is still on its way", async () => {
  const { creditPack, grantSeal, redeem, world, mint } = await sealCodes([GAME]);
  const { codes } = (await (await mint({ label: "welcome-retry", count: 1, kind: "welcome-pack" })).json()) as {
    codes: string[];
  };
  creditPack.mockResolvedValueOnce(Response.json({ error: "relay_unavailable" }, { status: 503 }));
  expect(await redeem(PLAYER, codes[0]!)).toEqual([200, { held: false, granted: "welcome-pack" }]);
  expect(await redeem(PLAYER, codes[0]!)).toEqual([
    200,
    { held: false, redeemed: { kind: "welcome-pack", queued: true } },
  ]);
  await deliverQueuedSealGrants(world);
  expect(await redeem(PLAYER, codes[0]!)).toEqual([
    200,
    { held: false, redeemed: { kind: "welcome-pack", queued: false } },
  ]);
  expect(creditPack).toHaveBeenCalledTimes(2);

  expect(await redeem(PLAYER, "CHARM234")).toEqual([200, { held: true, granted: "seal" }]);
  expect(await redeem(PLAYER, "CHARM234")).toEqual([200, { held: true, redeemed: { kind: "seal", queued: false } }]);
  expect(grantSeal).toHaveBeenCalledTimes(1);
});

it("refuses a Seal code, unspent, to a player whose every game already holds a Seal, or whose game cannot say", async () => {
  const { db, readEntitlements, grantSeal, redeem } = await sealCodes([GAME, { chainId: "0x1", gameId: 8 }]);
  const ownerOfCharm = async () =>
    db
      .prepare('SELECT "owner" FROM "seal_codes" WHERE "code_hash" = ?')
      .bind(await legacyHash("CHARM234"))
      .first();
  const sealed = { sealHeld: true, claimedPacks: new Set<ShopPackId>() };
  readEntitlements.mockResolvedValueOnce(sealed).mockResolvedValueOnce(sealed);
  expect(await redeem(PLAYER, "CHARM234")).toEqual([409, { error: "seal_already_held" }]);
  expect(await ownerOfCharm()).toEqual({ owner: null });

  readEntitlements.mockRejectedValueOnce(new Error("herald answered 503"));
  expect(await redeem(PLAYER, "CHARM234")).toEqual([503, { error: "seal_codes_unavailable" }]);
  expect(await ownerOfCharm()).toEqual({ owner: null });
  expect(grantSeal).not.toHaveBeenCalled();
  expect(await holdsSeal(db, PLAYER)).toBe(false);
});

it("holds a code redeemed before the season without a grant: entering the game grants it", async () => {
  const { db, grantSeal, redeem } = await sealCodes([]);
  expect(await redeem(PLAYER, "CHARM234")).toEqual([200, { held: true, granted: "seal" }]);
  expect(grantSeal).not.toHaveBeenCalled();
  expect(await holdsSeal(db, PLAYER)).toBe(true);
  expect(await holdsSeal(db, "0xb2")).toBe(false);
});

it("mints idempotent operator batches of 1..200 formatted codes, stores only hashes keyed by a server key, and redeems formatted codes once", async () => {
  const { db, redeem } = await sealCodes([]);
  const baseNow = Math.floor(Date.now() / 1000);
  const now = () => baseNow;
  const postBatch = (body: unknown, contentType = "application/json") =>
    handleOperatorSealCodes(
      new Request("https://realms.test/api/operator/seal-codes", {
        method: "POST",
        headers: { "content-type": contentType },
        body: JSON.stringify(body),
      }),
      db,
      KEYS,
      now,
    );

  const created = await postBatch({ label: "airdrop-wave-1", count: 3, expiresAt: now() + 3600 });
  expect(created.status).toBe(201);
  expect(created.headers.get("cache-control")).toBe("no-store");
  const payload = (await created.json()) as {
    label: string;
    expiresAt: number | null;
    codes: string[];
  };
  expect(payload.label).toBe("airdrop-wave-1");
  expect(payload.expiresAt).toBe(now() + 3600);
  expect(payload.codes).toHaveLength(3);
  expect(new Set(payload.codes).size).toBe(3);

  const retried = await postBatch({ label: "airdrop-wave-1", count: 3, expiresAt: now() + 3600 });
  expect(retried.status).toBe(201);
  expect(await retried.json()).toEqual(payload);

  const expanded = await postBatch({ label: "airdrop-wave-1", count: 5, expiresAt: now() + 3600 });
  expect(expanded.status).toBe(201);
  const expandedPayload = (await expanded.json()) as { codes: string[] };
  expect(expandedPayload.codes.slice(0, 3)).toEqual(payload.codes);
  expect(new Set(expandedPayload.codes).size).toBe(5);

  const conflictingExpiry = await postBatch({ label: "airdrop-wave-1", count: 3, expiresAt: now() + 7200 });
  expect([conflictingExpiry.status, await conflictingExpiry.json()]).toEqual([409, { error: "label_expiry_mismatch" }]);

  const rotatedKeyRetry = await handleOperatorSealCodes(
    new Request("https://realms.test/api/operator/seal-codes", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ label: "airdrop-wave-1", count: 5, expiresAt: now() + 3600 }),
    }),
    db,
    { ...KEYS, secret: "rotated-operator-secret-after-incident" },
    now,
  );
  expect([rotatedKeyRetry.status, await rotatedKeyRetry.json()]).toEqual([409, { error: "label_key_mismatch" }]);
  const countAfterRotation = await db
    .prepare('SELECT COUNT(*) AS "n" FROM "seal_codes" WHERE "label" = ?1')
    .bind("airdrop-wave-1")
    .first<{ n: number }>();
  expect(Number(countAfterRotation?.n)).toBe(5);

  const otherLabel = await postBatch({ label: "airdrop-wave-2", count: 3, expiresAt: now() + 3600 });
  const otherCodes = ((await otherLabel.json()) as { codes: string[] }).codes;
  expect(otherCodes.some((code) => payload.codes.includes(code))).toBe(false);

  for (const formatted of expandedPayload.codes) {
    expect(formatted).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const canonical = readSealCode(formatted);
    expect(canonical).not.toBeNull();
    const stored = await db
      .prepare('SELECT "code_hash", "label", "expires_at" FROM "seal_codes" WHERE "code_hash" = ?1')
      .bind(await keyedHash(canonical!))
      .first<{ code_hash: string; label: string; expires_at: number | null }>();
    expect(stored).toEqual({
      code_hash: await keyedHash(canonical!),
      label: "airdrop-wave-1",
      expires_at: now() + 3600,
    });
  }

  const allRowsText = JSON.stringify((await db.prepare('SELECT * FROM "seal_codes"').all()).results);
  for (const formatted of expandedPayload.codes) {
    expect(allRowsText).not.toContain(formatted);
    expect(allRowsText).not.toContain(formatted.replace("-", ""));
  }

  expect(await redeem(PLAYER, payload.codes[0]!)).toEqual([200, { held: true, granted: "seal" }]);
  expect(await redeem("0xb2", payload.codes[0]!)).toEqual([410, { error: "code_unavailable" }]);
  expect(await redeem("0xb2", payload.codes[1]!.toLowerCase().replace("-", ""))).toEqual([
    200,
    { held: true, granted: "seal" },
  ]);

  const maxBatch = await postBatch({ label: "giveaway-max", count: 200 });
  expect(maxBatch.status).toBe(201);
  expect(((await maxBatch.json()) as { codes: string[] }).codes).toHaveLength(200);

  expect((await postBatch({ label: "bad", count: 0 })).status).toBe(400);
  expect((await postBatch({ label: "bad", count: 201 })).status).toBe(400);
  expect((await postBatch({ label: "bad", count: 1.5 })).status).toBe(400);
  expect((await postBatch({ label: "BAD LABEL!", count: 1 })).status).toBe(400);
  expect((await postBatch({ label: "past-exp", count: 1, expiresAt: now() })).status).toBe(400);
  expect((await postBatch({ label: "plain", count: 1 }, "text/plain")).status).toBe(415);
  expect(
    (
      await handleOperatorSealCodes(
        new Request("https://realms.test/api/operator/seal-codes", { method: "DELETE" }),
        db,
        KEYS,
      )
    ).status,
  ).toBe(405);
});

it("summarizes issued, redeemed, remaining, and expired seal codes grouped by label", async () => {
  const { db, redeem } = await sealCodes([]);
  const baseNow = Math.floor(Date.now() / 1000);
  const now = () => baseNow;
  await db
    .prepare('INSERT INTO "seal_codes" ("code_hash", "label", "expires_at") VALUES (?1, ?2, ?3)')
    .bind(await legacyHash("EXPD2345"), "playtest", now() - 10)
    .run();
  const minted = await handleOperatorSealCodes(
    new Request("https://realms.test/api/operator/seal-codes", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ label: "creators", count: 2, expiresAt: now() + 500 }),
    }),
    db,
    KEYS,
    now,
  );
  const { codes } = (await minted.json()) as { codes: string[] };
  expect(await redeem(PLAYER, codes[0]!)).toEqual([200, { held: true, granted: "seal" }]);
  expect(await redeem("0xb2", "CHARM234")).toEqual([200, { held: true, granted: "seal" }]);

  const summary = await handleOperatorSealCodes(
    new Request("https://realms.test/api/operator/seal-codes", { method: "GET" }),
    db,
    KEYS,
    now,
  );
  expect(summary.status).toBe(200);
  expect(await summary.json()).toEqual({
    labels: [
      { label: "creators", kind: "seal", issued: 2, redeemed: 1, remaining: 1, expired: 0 },
      { label: "playtest", kind: "seal", issued: 3, redeemed: 1, remaining: 1, expired: 1 },
    ],
  });
});

it("syncs confirmed Herald GiftSealPurchase rows idempotently, stores hash-only codes, hides plaintext once redeemed, and preserves redeemed seals on gifter deletion", async () => {
  const { db, redeem } = await sealCodes([]);
  const baseNow = Math.floor(Date.now() / 1000);
  const shardUrl = "https://herald.realms.test";
  const buyerAccount = "0x0000a1";
  const authFor = (realmsId: string | null) =>
    ({ api: { getSession: async () => (realmsId ? { user: { realmsId } } : null) } }) as unknown as IdentityAuth;
  const purchasesByGame = new Map<number, { id: string; buyer: string }[]>([
    [
      7,
      [
        { id: "1", buyer: "0xa1" },
        { id: "2", buyer: "0x0a1" },
      ],
    ],
    [8, [{ id: "1", buyer: "0xa1" }]],
  ]);
  const fetchShard = vi.fn<typeof fetch>(async (input, init) => {
    expect(init?.redirect).toBe("manual");
    const url = new URL(input instanceof Request ? input.url : String(input));
    const match = /^\/games\/(\d+)\/gift-seals$/.exec(url.pathname);
    expect(match).not.toBeNull();
    expect(url.searchParams.get("buyer")).toBe(buyerAccount);
    const gameId = Number(match![1]);
    return Response.json({
      confirmed_block: 42,
      game_id: String(gameId),
      purchases: purchasesByGame.get(gameId) ?? [],
    });
  });
  const world: GiftSealWorld = {
    db,
    ...KEYS,
    buyerAccount: async () => buyerAccount,
    targetsFor: async (game) =>
      game
        ? [{ ...game, shardUrl }]
        : [
            { chainId: "0x1", gameId: 7, shardUrl },
            { chainId: "0x1", gameId: 8, shardUrl },
          ],
    fetchShard,
  };

  const first = await handleGiftedSealCodes(
    new Request("https://realms.test/api/seal-code/gifted", { method: "GET" }),
    authFor(PLAYER),
    world,
  );
  expect(first.status).toBe(200);
  expect(first.headers.get("cache-control")).toBe("no-store");
  const expectedCode1 = await deriveGiftSealCode(SECRET, "gift:0x1:7:1");
  const expectedCode2 = await deriveGiftSealCode(SECRET, "gift:0x1:7:2");
  const expectedCode3 = await deriveGiftSealCode(SECRET, "gift:0x1:8:1");
  expect(await first.json()).toEqual({
    gifts: [
      {
        eventId: "gift:0x1:7:1",
        chainId: "0x1",
        gameId: 7,
        purchaseId: "1",
        kind: "seal",
        redeemed: false,
        redeemedAt: null,
        code: expectedCode1,
      },
      {
        eventId: "gift:0x1:7:2",
        chainId: "0x1",
        gameId: 7,
        purchaseId: "2",
        kind: "seal",
        redeemed: false,
        redeemedAt: null,
        code: expectedCode2,
      },
      {
        eventId: "gift:0x1:8:1",
        chainId: "0x1",
        gameId: 8,
        purchaseId: "1",
        kind: "seal",
        redeemed: false,
        redeemedAt: null,
        code: expectedCode3,
      },
    ],
  });

  const duplicate = await handleGiftedSealCodes(
    new Request("https://realms.test/api/seal-code/gifted", { method: "GET" }),
    authFor(PLAYER),
    world,
  );
  expect(duplicate.status).toBe(200);
  expect(((await duplicate.json()) as { gifts: unknown[] }).gifts).toHaveLength(3);
  const giftCount = await db
    .prepare('SELECT COUNT(*) AS "n" FROM "seal_codes" WHERE "gift_event_id" IS NOT NULL')
    .first<{ n: number }>();
  expect(Number(giftCount?.n)).toBe(3);

  const rawRows = JSON.stringify((await db.prepare('SELECT * FROM "seal_codes"').all()).results);
  for (const code of [expectedCode1, expectedCode2, expectedCode3]) {
    expect(rawRows).not.toContain(code);
    expect(rawRows).not.toContain(code.replace("-", ""));
  }

  const filtered = await handleGiftedSealCodes(
    new Request("https://realms.test/api/seal-code/gifted?chain=0x01&game=7", { method: "GET" }),
    authFor(PLAYER),
    world,
  );
  expect(filtered.status).toBe(200);
  expect(((await filtered.json()) as { gifts: { eventId: string }[] }).gifts.map((gift) => gift.eventId)).toEqual([
    "gift:0x1:7:1",
    "gift:0x1:7:2",
  ]);

  expect(await redeem("0xb2", expectedCode1)).toEqual([200, { held: true, granted: "seal" }]);
  expect(await redeem("0xc3", expectedCode1)).toEqual([410, { error: "code_unavailable" }]);

  const afterRedeem = await handleGiftedSealCodes(
    new Request("https://realms.test/api/seal-code/gifted?chain=0x1&game=7", { method: "GET" }),
    authFor(PLAYER),
    world,
  );
  expect(afterRedeem.status).toBe(200);
  const afterBody = (await afterRedeem.json()) as {
    gifts: {
      eventId: string;
      redeemed: boolean;
      redeemedAt: number | null;
      code: string | null;
    }[];
  };
  expect(afterBody.gifts[0]).toMatchObject({
    eventId: "gift:0x1:7:1",
    redeemed: true,
    code: null,
  });
  expect(typeof afterBody.gifts[0]!.redeemedAt).toBe("number");
  expect(afterBody.gifts[1]).toMatchObject({
    eventId: "gift:0x1:7:2",
    redeemed: false,
    redeemedAt: null,
    code: expectedCode2,
  });
  const afterText = JSON.stringify(afterBody);
  expect(afterText).not.toContain(expectedCode1);
  expect(afterText).not.toContain("0xb2");

  const rotatedSecret = "rotated-operator-secret-after-gift-purchase";
  const rotatedResponse = await handleGiftedSealCodes(
    new Request("https://realms.test/api/seal-code/gifted?chain=0x1&game=7", { method: "GET" }),
    authFor(PLAYER),
    { ...world, secret: rotatedSecret },
  );
  expect(rotatedResponse.status).toBe(200);
  const rotatedCode2 = await deriveGiftSealCode(rotatedSecret, "gift:0x1:7:2");
  expect(rotatedCode2).not.toBe(expectedCode2);
  const rotatedBody = (await rotatedResponse.json()) as {
    gifts: { eventId: string; redeemed: boolean; code: string | null }[];
  };
  expect(rotatedBody.gifts[0]).toMatchObject({ eventId: "gift:0x1:7:1", redeemed: true, code: null });
  expect(rotatedBody.gifts[1]).toMatchObject({ eventId: "gift:0x1:7:2", redeemed: false, code: rotatedCode2 });
  expect(await redeem("0xc3", expectedCode2)).toEqual([410, { error: "code_unavailable" }]);
  expect(await redeem("0xc3", rotatedCode2)).toEqual([200, { held: true, granted: "seal" }]);

  const summary = await handleOperatorSealCodes(
    new Request("https://realms.test/api/operator/seal-codes", { method: "GET" }),
    db,
    KEYS,
    () => baseNow,
  );
  expect(await summary.json()).toEqual({
    labels: [
      { label: "gift-seal", kind: "seal", issued: 3, redeemed: 2, remaining: 1, expired: 0 },
      { label: "playtest", kind: "seal", issued: 2, redeemed: 0, remaining: 2, expired: 0 },
    ],
  });

  await db.prepare('DELETE FROM "user" WHERE "realmsId" = ?1').bind(PLAYER).run();
  expect(await holdsSeal(db, "0xb2")).toBe(true);
});

it("refuses unauthenticated, invalid-game, non-2xx, redirect, and mismatched Herald gift-seal responses, still listing the stored codes", async () => {
  const { db } = await sealCodes([]);
  const authFor = (realmsId: string | null) =>
    ({ api: { getSession: async () => (realmsId ? { user: { realmsId } } : null) } }) as unknown as IdentityAuth;
  const makeWorld = (fetchShard: typeof fetch): GiftSealWorld => ({
    db,
    ...KEYS,
    buyerAccount: async () => "0xa1",
    targetsFor: async () => [{ chainId: "0x1", gameId: 7, shardUrl: "https://herald.realms.test" }],
    fetchShard,
  });

  expect(
    (
      await handleGiftedSealCodes(
        new Request("https://realms.test/api/seal-code/gifted", { method: "GET" }),
        authFor(null),
        makeWorld(vi.fn()),
      )
    ).status,
  ).toBe(401);

  expect(
    (
      await handleGiftedSealCodes(
        new Request("https://realms.test/api/seal-code/gifted", { method: "POST" }),
        authFor(PLAYER),
        makeWorld(vi.fn()),
      )
    ).status,
  ).toBe(405);

  expect(
    (
      await handleGiftedSealCodes(
        new Request("https://realms.test/api/seal-code/gifted?chain=bad&game=0", { method: "GET" }),
        authFor(PLAYER),
        makeWorld(vi.fn()),
      )
    ).status,
  ).toBe(400);

  await giftCodeMinterOf({ DB: db, OPERATOR_TOKEN: SECRET, BETTER_AUTH_SECRET: HASH_KEY })({
    receipt: "starknet:0xb0",
    owner: PLAYER,
    chainId: "0x1",
    gameId: 7,
    kind: "seal",
  });
  for (const response of [
    new Response(null, { status: 302, headers: { location: "https://evil.test" } }),
    Response.json({ error: "unavailable" }, { status: 503 }),
    Response.json({ game_id: "7", purchases: [{ id: "1", buyer: "0xa1" }] }),
    Response.json({ confirmed_block: 10, game_id: "8", purchases: [{ id: "1", buyer: "0xa1" }] }),
    Response.json({ confirmed_block: 10, game_id: "7", purchases: [{ id: "1", buyer: "0xb2" }] }),
  ]) {
    const fetchShard = vi.fn<typeof fetch>(async (_input, init) => {
      expect(init?.redirect).toBe("manual");
      return response;
    });
    const result = await handleGiftedSealCodes(
      new Request("https://realms.test/api/seal-code/gifted", { method: "GET" }),
      authFor(PLAYER),
      makeWorld(fetchShard),
    );
    const { gifts } = (await result.json()) as { gifts: { eventId: string; kind: string; code: string | null }[] };
    expect([
      result.status,
      gifts.map(({ eventId, kind }) => ({ bought: eventId.startsWith("bought:"), kind })),
    ]).toEqual([200, [{ bought: true, kind: "seal" }]]);
    expect(gifts[0]?.code).toEqual(expect.stringMatching(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/));
  }

  const mintedCount = await db
    .prepare('SELECT COUNT(*) AS "n" FROM "seal_codes" WHERE "gift_event_id" LIKE \'gift:%\'')
    .first<{ n: number }>();
  expect(Number(mintedCount?.n)).toBe(0);
});

it("treats permanent 409/400 Seal refusals as satisfied, delivers to remaining games, and clears seal_grants", async () => {
  const otherGame: NamedGame = { chainId: "0x1", gameId: 8 };
  const thirdGame: NamedGame = { chainId: "0x1", gameId: 9 };
  const { grantSeal, readEntitlements, redeem, world, queued } = await sealCodes([GAME, otherGame, thirdGame]);
  readEntitlements.mockImplementation(async (_realmsId, game) => ({
    sealHeld: game.gameId === GAME.gameId,
    claimedPacks: new Set<ShopPackId>(),
  }));

  grantSeal
    .mockResolvedValueOnce(Response.json({ error: "seal_already_held" }, { status: 409 }))
    .mockResolvedValueOnce(Response.json({ error: "game_ended" }, { status: 409 }))
    .mockResolvedValueOnce(Response.json({}));

  expect(await redeem(PLAYER, "CHARM234")).toEqual([200, { held: true, granted: "seal" }]);
  expect(grantSeal.mock.calls).toEqual([
    [GAME, PLAYER],
    [otherGame, PLAYER],
    [thirdGame, PLAYER],
  ]);
  expect(await queued()).toEqual([]);

  await deliverQueuedSealGrants(world);
  expect(grantSeal).toHaveBeenCalledTimes(3);

  const fourthGame: NamedGame = { chainId: "0x1", gameId: 10 };
  const second = await sealCodes([GAME, otherGame, thirdGame, fourthGame]);
  second.grantSeal
    .mockResolvedValueOnce(Response.json({ error: "game_not_found" }, { status: 409 }))
    .mockResolvedValueOnce(Response.json({ error: "settlement_closed" }, { status: 409 }))
    .mockResolvedValueOnce(Response.json({ error: "invalid_realm_entry" }, { status: 400 }))
    .mockResolvedValueOnce(Response.json({}));
  expect(await second.redeem(PLAYER, "CHARM234")).toEqual([200, { held: true, granted: "seal" }]);
  expect(second.grantSeal).toHaveBeenCalledTimes(4);
  expect(await second.queued()).toEqual([]);
});

it("delivers healthy sibling games even when another game fails transiently, and keeps seal_grants queued for retryable errors", async () => {
  const otherGame: NamedGame = { chainId: "0x1", gameId: 8 };
  for (const failure of [
    () => Promise.resolve(Response.json({ error: "seal_grant_unavailable" }, { status: 503 })),
    () => Promise.resolve(Response.json({ error: "shard_chain_differs" }, { status: 409 })),
    () => Promise.resolve(Response.json({ error: "settlement_not_open" }, { status: 409 })),
    () => Promise.resolve(Response.json({ error: "account_unavailable" }, { status: 404 })),
    () => Promise.resolve(Response.json({ error: "unauthorized" }, { status: 401 })),
    () => Promise.reject(new Error("network down")),
  ]) {
    const { grantSeal, redeem, world, queued } = await sealCodes([GAME, otherGame]);
    grantSeal.mockImplementationOnce(failure).mockResolvedValueOnce(Response.json({}));

    expect(await redeem(PLAYER, "CHARM234")).toEqual([200, { held: true, granted: "seal" }]);
    expect(grantSeal.mock.calls).toEqual([
      [GAME, PLAYER],
      [otherGame, PLAYER],
    ]);
    expect(await queued()).toEqual([{ owner: PLAYER }]);

    grantSeal.mockResolvedValue(Response.json({}));
    await deliverQueuedSealGrants(world);
    expect(await queued()).toEqual([]);
  }
});

it("keeps an account-wide Seal code held when the player already holds a Seal in their current game, without burning a second code", async () => {
  const { db, grantSeal, redeem, queued } = await sealCodes([GAME]);
  grantSeal.mockResolvedValue(Response.json({ error: "seal_already_held" }, { status: 409 }));

  expect(await redeem(PLAYER, "CHARM234")).toEqual([200, { held: true, granted: "seal" }]);
  expect(await holdsSeal(db, PLAYER)).toBe(true);
  expect(await queued()).toEqual([]);

  expect(await redeem(PLAYER, "BRAVE234")).toEqual([409, { error: "seal_already_held" }]);
  expect(
    await db
      .prepare('SELECT "owner" FROM "seal_codes" WHERE "code_hash" = ?')
      .bind(await legacyHash("BRAVE234"))
      .first<{ owner: string | null }>(),
  ).toEqual({ owner: null });
  expect(await redeem("0xb2", "BRAVE234")).toEqual([200, { held: true, granted: "seal" }]);
  expect(await holdsSeal(db, "0xb2")).toBe(true);
  expect(await queued()).toEqual([]);
});

it("refuses a Seal code try past the account's budget without spending or checking the code", async () => {
  const tries = new Map<string, number>();
  const { db, redeem } = await sealCodes([GAME], async (owner) => {
    tries.set(owner, (tries.get(owner) ?? 0) + 1);
    return tries.get(owner)! <= 3;
  });
  for (const code of ["WRNG2345", "WRNG2346", "WRNG2347"])
    expect(await redeem(PLAYER, code)).toEqual([410, { error: "code_unavailable" }]);
  expect(await redeem(PLAYER, "CHARM234")).toEqual([429, { error: "too_many_attempts" }]);
  expect(await holdsSeal(db, PLAYER)).toBe(false);
  expect(await redeem("0xb2", "CHARM234")).toEqual([200, { held: true, granted: "seal" }]);
});

it("redeems a code stored under its legacy SHA-256 hash once, finds no code hashed under another key, and re-mints a legacy label without a second row per code", async () => {
  const { db, redeem } = await sealCodes([]);
  const now = () => Math.floor(Date.now() / 1000);
  const mint = (count: number) =>
    handleOperatorSealCodes(
      new Request("https://realms.test/api/operator/seal-codes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ label: "legacy-wave", count }),
      }),
      db,
      KEYS,
      now,
    );
  const [first, second] = ((await (await mint(2)).json()) as { codes: string[] }).codes as [string, string];
  await db
    .prepare('UPDATE "seal_codes" SET "code_hash" = ?1 WHERE "code_hash" = ?2')
    .bind(await legacyHash(readSealCode(first)!), await keyedHash(readSealCode(first)!))
    .run();
  const remint = await mint(3);
  expect(remint.status).toBe(201);
  const rows = await db.prepare('SELECT "code_hash" FROM "seal_codes" WHERE "label" = ?1').bind("legacy-wave").all();
  expect(rows.results).toHaveLength(3);
  expect(rows.results).toContainEqual({ code_hash: await legacyHash(readSealCode(first)!) });
  expect(rows.results).not.toContainEqual({ code_hash: await keyedHash(readSealCode(first)!) });

  expect(await redeem(PLAYER, first)).toEqual([200, { held: true, granted: "seal" }]);
  expect(await redeem("0xb2", first)).toEqual([410, { error: "code_unavailable" }]);
  await db
    .prepare('UPDATE "seal_codes" SET "code_hash" = ?1 WHERE "code_hash" = ?2')
    .bind(
      (await sealCodeHashes(readSealCode(second)!, "another-server-key")).keyed,
      await keyedHash(readSealCode(second)!),
    )
    .run();
  expect(await redeem("0xb2", second)).toEqual([410, { error: "code_unavailable" }]);
});
