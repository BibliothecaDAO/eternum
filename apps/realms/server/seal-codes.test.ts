import { expect, it, vi } from "vitest";
import { creditIdOf } from "@realms-world/identity/account";

import type { IdentityAuth } from "./auth";
import type { InviteClaim } from "./shares";
import { deriveGiftSealCode, readSealCode, sealCodeHashes } from "./public-codes";
import {
  deliverQueuedWelcomePacks,
  deliverSeals,
  giftCodeMinterOf,
  giftSealWorldOf,
  handleGiftedSealCodes,
  handleOperatorSealCodes,
  handleSealCode,
  mintBoughtGiftSeals,
  type GiftSealWorld,
  type SealCodeWorld,
} from "./seal-codes";
import type { ShopPackId } from "@bibliothecadao/eternum/game-client";
import type { DirectSealGrant, PackCredit } from "./fragment-credit";
import { deliverFirstPurchaseGifts } from "./first-purchase-gift";
import { recordApprovedAccount } from "./realms-accounts";
import type { EnteredGames, NamedGame, OpenFrontierGame } from "./shop-game";
import { createTestD1 } from "../../../packages/value-ledger/test-support/d1";
import { giftLine, sealGiftLine } from "@realms-world/identity";
import { migrationStatements } from "./workerd-harness";

const PLAYER = "0xa1";
const GAME: NamedGame = { chainId: "0x1", gameId: 7 };
const SEASON_TWO: NamedGame = { chainId: "0x1", gameId: 9 };
const SECRET = "a-test-secret-with-at-least-thirty-two-bytes";
const HASH_KEY = "a-server-only-key-that-never-reaches-the-database";
const KEYS = { secret: SECRET, hashKey: HASH_KEY };
const legacyHash = async (code: string) => (await sealCodeHashes(code, HASH_KEY)).legacy;
const keyedHash = async (code: string) => (await sealCodeHashes(code, HASH_KEY)).keyed;

const refusedSeal = (error: string, status = 409) => Response.json({ error }, { status });

const sealCodes = async (entered: NamedGame[] | EnteredGames, allowsAttempt = async (_owner: string) => true) => {
  const db = createTestD1();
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
  for (const player of [PLAYER, "0xb2", "0xc3"]) await recordApprovedAccount(db, player, player);
  const enteredGames: EnteredGames = typeof entered === "function" ? entered : async () => entered;
  const sealed = new Map<number, Set<bigint>>();
  const entrants = new Map<number, Set<bigint>>();
  const rehearsals = new Set<number>();
  const credited = new Set<string>();
  const grantSeal = vi.fn(async ({ chainId, gameId, realmsId, id }: DirectSealGrant) => {
    const credit = `${chainId}:${gameId}:${id}`;
    if (credited.has(credit)) return Response.json({});
    if (sealed.get(gameId)?.has(BigInt(realmsId))) return refusedSeal("seal_already_held");
    credited.add(credit);
    sealed.set(gameId, new Set([...(sealed.get(gameId) ?? []), BigInt(realmsId)]));
    return Response.json({});
  });
  const asked = () =>
    grantSeal.mock.calls.map(([{ chainId, gameId, realmsId }]): [NamedGame, string] => [{ chainId, gameId }, realmsId]);
  const creditPack = vi.fn(async (_credit: PackCredit) => Response.json({}));
  const readEntitlements = vi.fn(async (realmsId: string, { gameId }: NamedGame) => ({
    sealHeld: sealed.get(gameId)?.has(BigInt(realmsId)) === true,
    claimedPacks: new Set<ShopPackId>(),
  }));
  const world: SealCodeWorld = {
    db,
    hashKey: HASH_KEY,
    allowsAttempt,
    enteredGames,
    openGames: async () =>
      (await enteredGames(PLAYER)).map(
        (game): OpenFrontierGame => ({
          ...game,
          shardUrl: "https://shard.test",
          season: !rehearsals.has(game.gameId),
        }),
      ),
    readStanding: async ({ gameId }) => ({
      entered: entrants.get(gameId) ?? new Set([BigInt(PLAYER), 0xb2n, 0xc3n]),
      sealed: sealed.get(gameId) ?? new Set<bigint>(),
    }),
    grantSeal,
    creditPack,
    readEntitlements,
  };
  const claimInvite = vi.fn(async (_friend: string, _code: string): Promise<InviteClaim> => null);
  const redeem = async (realmsId: string, code: string) => {
    const auth = { api: { getSession: async () => ({ user: { realmsId } }) } } as unknown as IdentityAuth;
    const request = new Request("https://realms.test/api/seal-code", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code }),
    });
    const response = await handleSealCode(request, auth, world, claimInvite);
    return [response.status, await response.json()];
  };
  const held = async (realmsId: string) => {
    const auth = { api: { getSession: async () => ({ user: { realmsId } }) } } as unknown as IdentityAuth;
    return (await handleSealCode(new Request("https://realms.test/api/seal-code"), auth, world, claimInvite)).json();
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
  return {
    db,
    claimInvite,
    asked,
    grantSeal,
    creditPack,
    readEntitlements,
    redeem,
    held,
    world,
    queued,
    mint,
    sealed,
    entrants,
    rehearsals,
  };
};

const packLineOf = (credit: PackCredit) => giftLine(credit.gameId, creditIdOf(credit.id));

it("redeems a Seal code as a Seal, never as an invite, and answers any other code through the invite claim", async () => {
  const { claimInvite, redeem } = await sealCodes([GAME]);
  expect(await redeem(PLAYER, "CHARM234")).toEqual([
    200,
    { held: true, season: GAME, granted: "seal", giftLine: sealGiftLine(GAME.gameId) },
  ]);
  expect(claimInvite).not.toHaveBeenCalled();

  expect(await redeem("0xb2", "WXYZ2345")).toEqual([410, { error: "code_unavailable" }]);
  expect(claimInvite).toHaveBeenLastCalledWith("0xb2", "WXYZ2345");
  claimInvite.mockResolvedValueOnce({ invite: { name: "Lord Ally" } });
  expect(await redeem("0xb2", "WXYZ2345")).toEqual([200, { held: false, invite: { name: "Lord Ally" } }]);
  claimInvite.mockResolvedValueOnce({ refused: "referrer_held" });
  expect(await redeem("0xb2", "WXYZ2345")).toEqual([409, { error: "referrer_held" }]);
  claimInvite.mockResolvedValueOnce("unknown");
  expect((await redeem("0xb2", "WXYZ2345"))[0]).toBe(503);
});

it("grants a code redeemed in a running game at once, and one the relay could not grant on the next cron, until the Seal is held", async () => {
  const { asked, grantSeal, redeem, world, sealed } = await sealCodes([GAME]);
  grantSeal.mockResolvedValueOnce(refusedSeal("seal_grant_unavailable", 503));
  expect(await redeem(PLAYER, "CHARM234")).toEqual([200, { held: true, granted: "seal" }]);
  expect(sealed.get(GAME.gameId)).toBeUndefined();
  await deliverSeals(world);
  await deliverSeals(world);
  expect(asked()).toEqual([
    [GAME, PLAYER],
    [GAME, PLAYER],
  ]);
  expect(sealed.get(GAME.gameId)).toEqual(new Set([BigInt(PLAYER)]));
});

it("delivers a Seal redeemed before the player entered, or before any season existed, on the cron after they enter", async () => {
  for (const opening of [[GAME], []] as NamedGame[][]) {
    let games = opening;
    const { asked, grantSeal, redeem, world, sealed, entrants } = await sealCodes(async () => games);
    entrants.set(GAME.gameId, new Set());
    expect(await redeem(PLAYER, "CHARM234")).toEqual([200, { held: true, granted: "seal" }]);
    await deliverSeals(world);
    expect(grantSeal).not.toHaveBeenCalled();

    games = [GAME];
    await deliverSeals(world);
    expect(grantSeal).not.toHaveBeenCalled();
    entrants.set(GAME.gameId, new Set([BigInt(PLAYER)]));
    await deliverSeals(world);
    await deliverSeals(world);
    expect(asked()).toEqual([[GAME, PLAYER]]);
    expect(sealed.get(GAME.gameId)).toEqual(new Set([BigInt(PLAYER)]));
  }
});

it("retries after a lost reply with the code's own id, so it is told its own Seal from any other and grants it once", async () => {
  let games: NamedGame[] = [GAME];
  const { asked, grantSeal, redeem, held, world } = await sealCodes(async () => games);
  const grant = grantSeal.getMockImplementation()!;
  grantSeal.mockImplementationOnce(async (seal) => {
    await grant(seal);
    throw new Error("the reply was lost");
  });
  expect(await redeem(PLAYER, "CHARM234")).toEqual([200, { held: true, granted: "seal" }]);
  expect(await held(PLAYER)).toEqual({ held: true });
  await deliverSeals(world);
  await deliverSeals(world);
  expect(await held(PLAYER)).toEqual({ held: true, season: GAME });
  expect(grantSeal.mock.calls.map(([{ id }]) => id)).toEqual(
    Array(2).fill(`seal-code:${await legacyHash("CHARM234")}`),
  );
  games = [SEASON_TWO];
  await deliverSeals(world);
  expect(await held(PLAYER)).toEqual({ held: false });
  expect(asked()).toHaveLength(2);
});

it("grants a code again next season only when no answer came for its Seal before its season closed", async () => {
  let games: NamedGame[] = [GAME];
  const { asked, grantSeal, redeem, held, world } = await sealCodes(async () => games);
  const grant = grantSeal.getMockImplementation()!;
  grantSeal.mockImplementationOnce(async (seal) => {
    await grant(seal);
    throw new Error("the reply was lost");
  });
  expect(await redeem(PLAYER, "CHARM234")).toEqual([200, { held: true, granted: "seal" }]);
  games = [SEASON_TWO];
  await deliverSeals(world);
  expect(await held(PLAYER)).toEqual({ held: true, season: SEASON_TWO });
  expect(asked()).toEqual([
    [GAME, PLAYER],
    [SEASON_TWO, PLAYER],
  ]);
});

it("keeps a code free for the next season when the player bought a Seal while its grant was owed", async () => {
  let games: NamedGame[] = [GAME];
  const { db, asked, grantSeal, redeem, held, world, sealed } = await sealCodes(async () => games);
  grantSeal.mockResolvedValueOnce(refusedSeal("seal_grant_unavailable", 503));
  expect(await redeem(PLAYER, "CHARM234")).toEqual([200, { held: true, granted: "seal" }]);
  sealed.set(GAME.gameId, new Set([BigInt(PLAYER)]));
  await deliverSeals(world);
  await deliverSeals(world);
  expect(await boundTo(db, "CHARM234")).toEqual(UNBOUND);
  expect(await held(PLAYER)).toEqual({ held: true });
  expect(asked()).toHaveLength(2);
  games = [SEASON_TWO];
  await deliverSeals(world);
  expect(await boundTo(db, "CHARM234")).toEqual(SEASON_TWO);
  expect(await held(PLAYER)).toEqual({ held: true, season: SEASON_TWO });
});

it("keeps a code free when the player buys a Seal between the read of who holds one and the send", async () => {
  const { db, redeem, held, world, sealed } = await sealCodes([GAME]);
  const readStanding = world.readStanding;
  world.readStanding = async (game) => {
    const standing = await readStanding(game);
    sealed.set(game.gameId, new Set([BigInt(PLAYER)]));
    return standing;
  };
  expect(await redeem(PLAYER, "CHARM234")).toEqual([200, { held: true, granted: "seal" }]);
  expect(await boundTo(db, "CHARM234")).toEqual(UNBOUND);
  expect(await held(PLAYER)).toEqual({ held: true });
});

it("refuses a second Seal code, unspent, while the first is owed its Seal", async () => {
  const { db, grantSeal, redeem, world, sealed } = await sealCodes([GAME]);
  grantSeal.mockResolvedValueOnce(refusedSeal("seal_grant_unavailable", 503));
  expect(await redeem(PLAYER, "CHARM234")).toEqual([200, { held: true, granted: "seal" }]);
  expect(await redeem(PLAYER, "BRAVE234")).toEqual([409, { error: "seal_already_held" }]);
  expect(await ownerOf(db, "BRAVE234")).toEqual({ owner: null });
  sealed.set(GAME.gameId, new Set([BigInt(PLAYER)]));
  await deliverSeals(world);
  await deliverSeals(world);
  expect(await boundTo(db, "CHARM234")).toEqual(UNBOUND);
  expect(grantSeal).toHaveBeenCalledTimes(2);
});

it("asks the shard for nothing while no one holds a redeemed Seal code", async () => {
  const { world } = await sealCodes(async () => {
    throw new Error("games directory answered 503");
  });
  await expect(deliverSeals(world)).resolves.toBeUndefined();
});

const boundTo = async (db: D1Database, code: string) =>
  db
    .prepare('SELECT "season_chain" AS "chainId", "season_game" AS "gameId" FROM "seal_codes" WHERE "code_hash" = ?')
    .bind(await legacyHash(code))
    .first<{ chainId: string | null; gameId: number | null }>();
const UNBOUND = { chainId: null, gameId: null };
const ownsSeal = async (db: D1Database, owner: string) =>
  (await db.prepare(`SELECT 1 FROM "seal_codes" WHERE "owner" = ? AND "kind" = 'seal'`).bind(owner).first()) !== null;

const ownerOf = async (db: D1Database, code: string) =>
  db
    .prepare('SELECT "owner" FROM "seal_codes" WHERE "code_hash" = ?')
    .bind(await legacyHash(code))
    .first<{ owner: string | null }>();

it("binds a redeemed code to the first season game it grants in, never to a rehearsal, and grants it in no other season", async () => {
  let games: NamedGame[] = [GAME];
  const { db, asked, redeem, world, rehearsals } = await sealCodes(async () => games);
  rehearsals.add(GAME.gameId);
  expect(await redeem(PLAYER, "CHARM234")).toEqual([200, { held: true, granted: "seal" }]);
  expect(await boundTo(db, "CHARM234")).toEqual(UNBOUND);
  expect(asked()).toEqual([[GAME, PLAYER]]);

  games = [SEASON_TWO];
  await deliverSeals(world);
  expect(await boundTo(db, "CHARM234")).toEqual(SEASON_TWO);
  games = [SEASON_TWO, { chainId: "0x1", gameId: 10 }];
  await deliverSeals(world);
  expect(asked().filter(([game]) => game.gameId === 10)).toEqual([]);
});

it("keeps one Seal code not yet granted, and refuses a second, unspent, until an entered season game has no Seal", async () => {
  let games: NamedGame[] = [];
  const { db, redeem, world } = await sealCodes(async () => games);
  expect(await redeem(PLAYER, "CHARM234")).toEqual([200, { held: true, granted: "seal" }]);
  expect(await redeem(PLAYER, "BRAVE234")).toEqual([409, { error: "seal_already_held" }]);
  games = [GAME];
  await deliverSeals(world);
  expect(await redeem(PLAYER, "BRAVE234")).toEqual([409, { error: "seal_already_held" }]);
  expect(await ownerOf(db, "BRAVE234")).toEqual({ owner: null });
  games = [SEASON_TWO];
  expect(await redeem(PLAYER, "BRAVE234")).toEqual([
    200,
    { held: true, season: SEASON_TWO, granted: "seal", giftLine: sealGiftLine(SEASON_TWO.gameId) },
  ]);
  expect(await boundTo(db, "CHARM234")).toEqual(GAME);
});

it("grants one season game when several open at once, and redeems a code once however often it is typed", async () => {
  const { db, sealed, redeem, world, grantSeal } = await sealCodes([GAME, SEASON_TWO]);
  expect((await redeem(PLAYER, "CHARM234"))[0]).toBe(200);
  await Promise.all([deliverSeals(world), deliverSeals(world)]);
  expect([...sealed.values()]).toEqual([new Set([BigInt(PLAYER)])]);
  expect(await redeem("0xb2", "CHARM234")).toEqual([410, { error: "code_unavailable" }]);
  expect((await redeem(PLAYER, "CHARM234"))[1]).toMatchObject({ held: true, redeemed: { kind: "seal" } });
  expect(await ownerOf(db, "CHARM234")).toEqual({ owner: PLAYER });
  expect(grantSeal).toHaveBeenCalledTimes(1);
});

it.each(["game_ended", "game_not_found"])(
  "moves a code whose season ended without its Seal (%s) to the next season entered, reading nothing of the ended one",
  async (error) => {
    let games: NamedGame[] = [GAME];
    const { db, grantSeal, redeem, world } = await sealCodes(async () => games);
    const grant = grantSeal.getMockImplementation()!;
    grantSeal.mockImplementation(async () => refusedSeal(error));
    expect(await redeem(PLAYER, "CHARM234")).toEqual([200, { held: true, granted: "seal" }]);
    expect(await boundTo(db, "CHARM234")).toEqual(GAME);

    games = [GAME, SEASON_TWO];
    await deliverSeals(world);
    expect(await boundTo(db, "CHARM234")).toEqual(GAME);

    games = [SEASON_TWO];
    const readStanding = vi.spyOn(world, "readStanding");
    grantSeal.mockImplementation(grant);
    await deliverSeals(world);
    expect(readStanding.mock.calls.map(([game]) => game.gameId)).toEqual([SEASON_TWO.gameId]);
    expect(await boundTo(db, "CHARM234")).toEqual(SEASON_TWO);
    expect(await redeem(PLAYER, "CHARM234")).toEqual([
      200,
      {
        held: true,
        season: SEASON_TWO,
        redeemed: { kind: "seal", queued: false, season: { ...SEASON_TWO, open: true } },
      },
    ]);
  },
);

const REDEPLOYED: NamedGame = { chainId: "0x2", gameId: GAME.gameId };

it("holds nothing of a code granted on a chain that was redeployed, and grants it nowhere else", async () => {
  let games: NamedGame[] = [GAME];
  const { db, asked, redeem, held, world, sealed } = await sealCodes(async () => games);
  expect(await redeem(PLAYER, "CHARM234")).toEqual([
    200,
    { held: true, season: GAME, granted: "seal", giftLine: sealGiftLine(GAME.gameId) },
  ]);
  games = [REDEPLOYED];
  sealed.clear();
  expect(await held(PLAYER)).toEqual({ held: false });
  expect(await redeem(PLAYER, "CHARM234")).toEqual([
    200,
    { held: false, redeemed: { kind: "seal", queued: false, season: { ...GAME, open: false } } },
  ]);
  await deliverSeals(world);
  expect(await boundTo(db, "CHARM234")).toEqual(GAME);
  expect(asked()).toEqual([[GAME, PLAYER]]);
});

it("moves a code never granted on a chain that was redeployed to the new chain's season", async () => {
  let games: NamedGame[] = [GAME];
  const { db, asked, grantSeal, redeem, held, world } = await sealCodes(async () => games);
  grantSeal.mockResolvedValueOnce(refusedSeal("seal_grant_unavailable", 503));
  expect(await redeem(PLAYER, "CHARM234")).toEqual([200, { held: true, granted: "seal" }]);
  expect(await boundTo(db, "CHARM234")).toEqual(GAME);
  games = [REDEPLOYED];
  expect(await held(PLAYER)).toEqual({ held: true });
  await deliverSeals(world);
  expect(await boundTo(db, "CHARM234")).toEqual(REDEPLOYED);
  expect(await held(PLAYER)).toEqual({ held: true, season: REDEPLOYED });
  expect(asked()).toEqual([
    [GAME, PLAYER],
    [REDEPLOYED, PLAYER],
  ]);
});

it("says a code is held while unbound, owed, or granted in an open or unreadable season, and no longer once that season closed", async () => {
  let games: NamedGame[] = [GAME];
  const { grantSeal, redeem, held, world, mint } = await sealCodes(async () => games);
  expect(await held(PLAYER)).toEqual({ held: false });
  grantSeal.mockResolvedValueOnce(refusedSeal("seal_grant_unavailable", 503));
  expect(await redeem(PLAYER, "CHARM234")).toEqual([200, { held: true, granted: "seal" }]);
  expect(await held(PLAYER)).toEqual({ held: true });
  expect(await redeem(PLAYER, "CHARM234")).toEqual([200, { held: true, redeemed: { kind: "seal", queued: false } }]);
  await deliverSeals(world);
  expect(await held(PLAYER)).toEqual({ held: true, season: GAME });

  const openGames = world.openGames;
  world.openGames = async () => {
    throw new Error("games directory answered 503");
  };
  expect(await held(PLAYER)).toEqual({ held: true, season: GAME });
  world.openGames = openGames;

  games = [];
  expect(await held(PLAYER)).toEqual({ held: false });
  expect(await redeem(PLAYER, "CHARM234")).toEqual([
    200,
    { held: false, redeemed: { kind: "seal", queued: false, season: { ...GAME, open: false } } },
  ]);
  const { codes } = (await (await mint({ label: "welcome-spent", count: 1, kind: "welcome-pack" })).json()) as {
    codes: string[];
  };
  expect(await redeem(PLAYER, codes[0]!)).toEqual([200, { held: false, granted: "welcome-pack" }]);
  expect(await redeem(PLAYER, "BRAVE234")).toEqual([200, { held: true, granted: "seal" }]);
  expect(await held(PLAYER)).toEqual({ held: true });
});

it("mints Welcome Pack codes, credits one redeemed code's pack once in the player's game, and refuses a second without spending it", async () => {
  const { db, creditPack, redeem, queued, mint } = await sealCodes([GAME]);
  const minted = await mint({ label: "welcome-giveaway", count: 2, kind: "welcome-pack" });
  expect(minted.status).toBe(201);
  const { kind, codes } = (await minted.json()) as { kind: string; codes: string[] };
  expect(kind).toBe("welcome-pack");

  expect(await redeem(PLAYER, codes[0]!)).toEqual([
    200,
    { held: false, granted: "welcome-pack", giftLine: packLineOf(creditPack.mock.calls[0]![0]) },
  ]);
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
  expect(await ownsSeal(db, PLAYER)).toBe(false);

  expect(await redeem(PLAYER, codes[1]!)).toEqual([409, { error: "welcome_pack_held" }]);
  expect(creditPack).toHaveBeenCalledTimes(1);
  expect(await redeem("0xb2", codes[1]!)).toEqual([
    200,
    { held: false, granted: "welcome-pack", giftLine: packLineOf(creditPack.mock.calls[1]![0]) },
  ]);
  expect(await redeem(PLAYER, "CHARM234")).toEqual([
    200,
    { held: true, season: GAME, granted: "seal", giftLine: sealGiftLine(GAME.gameId) },
  ]);
  expect(await ownsSeal(db, PLAYER)).toBe(true);

  expect((await mint({ label: "welcome-giveaway", count: 2, kind: "seal" })).status).toBe(409);
  expect((await mint({ label: "other", count: 1, kind: "skin" })).status).toBe(400);
});

it("brings no first purchase gift with a redeemed Seal or Welcome Pack code", async () => {
  const { db, redeem, mint } = await sealCodes([GAME]);
  for (const kind of ["seal", "welcome-pack"]) {
    const { codes } = (await (await mint({ label: `no-gift-${kind}`, count: 1, kind })).json()) as { codes: string[] };
    expect((await redeem(PLAYER, codes[0]!))[0]).toBe(200);
  }
  const creditFirstPurchaseGift = vi.fn(async () => Response.json({ id: "0x1" }));
  await deliverFirstPurchaseGifts({ db, creditFirstPurchaseGift });
  expect(creditFirstPurchaseGift).not.toHaveBeenCalled();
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
  await deliverQueuedWelcomePacks(world);
  expect(await queued()).toEqual([{ owner: PLAYER }]);
  creditPack.mockResolvedValueOnce(Response.json({ error: "already_credited" }, { status: 409 }));
  await deliverQueuedWelcomePacks(world);
  expect(await queued()).toEqual([]);
  await deliverQueuedWelcomePacks(world);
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
  await deliverQueuedWelcomePacks(world);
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
  await deliverQueuedWelcomePacks(world);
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
  await deliverQueuedWelcomePacks(world);
  expect(creditPack.mock.calls.map(([credit]) => credit.gameId)).toEqual([GAME.gameId, LATER.gameId]);
  expect(await queued()).toEqual([]);
  await deliverQueuedWelcomePacks(world);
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
  await deliverQueuedWelcomePacks(world);
  expect(creditPack.mock.calls.map(([credit]) => credit.gameId)).toEqual([GAME.gameId, GAME.gameId]);
  expect(await queued()).toEqual([]);
});

it("credits a redeemed Welcome Pack code once and grants nothing on a second entry, even after a new season game opens", async () => {
  let games: NamedGame[] = [GAME];
  const { creditPack, redeem, queued, mint } = await sealCodes(async () => games);
  const { codes } = (await (await mint({ label: "welcome-again", count: 1, kind: "welcome-pack" })).json()) as {
    codes: string[];
  };
  expect(await redeem(PLAYER, codes[0]!)).toEqual([
    200,
    { held: false, granted: "welcome-pack", giftLine: packLineOf(creditPack.mock.calls[0]![0]) },
  ]);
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

it("owes a redeemed Seal while the shard cannot say which games are open, and grants it once it can", async () => {
  const entered = vi
    .fn<EnteredGames>()
    .mockResolvedValueOnce([])
    .mockRejectedValueOnce(new Error("games directory answered 503"))
    .mockRejectedValueOnce(new Error("games directory answered 503"))
    .mockResolvedValue([GAME]);
  const { asked, grantSeal, redeem, world } = await sealCodes(entered);
  expect(await redeem(PLAYER, "CHARM234")).toEqual([200, { held: true, granted: "seal" }]);
  await expect(deliverSeals(world)).rejects.toThrow("games directory answered 503");
  expect(grantSeal).not.toHaveBeenCalled();
  await deliverSeals(world);
  expect(asked()).toEqual([[GAME, PLAYER]]);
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
  await deliverQueuedWelcomePacks(world);
  expect(await redeem(PLAYER, codes[0]!)).toEqual([
    200,
    { held: false, redeemed: { kind: "welcome-pack", queued: false } },
  ]);
  expect(creditPack).toHaveBeenCalledTimes(2);

  expect(await redeem(PLAYER, "CHARM234")).toEqual([
    200,
    { held: true, season: GAME, granted: "seal", giftLine: sealGiftLine(GAME.gameId) },
  ]);
  expect(await redeem(PLAYER, "CHARM234")).toEqual([
    200,
    { held: true, season: GAME, redeemed: { kind: "seal", queued: false, season: { ...GAME, open: true } } },
  ]);
  expect(grantSeal).toHaveBeenCalledTimes(1);
});

it("refuses a Seal code, unspent, to a player whose every game already holds a Seal, or whose game cannot say", async () => {
  const { db, readEntitlements, grantSeal, redeem, sealed } = await sealCodes([GAME, { chainId: "0x1", gameId: 8 }]);
  for (const gameId of [GAME.gameId, 8]) sealed.set(gameId, new Set([BigInt(PLAYER)]));
  expect(await redeem(PLAYER, "CHARM234")).toEqual([409, { error: "seal_already_held" }]);
  expect(await ownerOf(db, "CHARM234")).toEqual({ owner: null });

  readEntitlements.mockRejectedValueOnce(new Error("herald answered 503"));
  expect(await redeem(PLAYER, "CHARM234")).toEqual([503, { error: "seal_codes_unavailable" }]);
  expect(await ownerOf(db, "CHARM234")).toEqual({ owner: null });
  expect(grantSeal).not.toHaveBeenCalled();
  expect(await ownsSeal(db, PLAYER)).toBe(false);
});

it("holds a code redeemed before the season without a grant: entering the game grants it", async () => {
  const { db, grantSeal, redeem } = await sealCodes([]);
  expect(await redeem(PLAYER, "CHARM234")).toEqual([200, { held: true, granted: "seal" }]);
  expect(grantSeal).not.toHaveBeenCalled();
  expect(await ownsSeal(db, PLAYER)).toBe(true);
  expect(await ownsSeal(db, "0xb2")).toBe(false);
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
    games: async () => [
      { chainId: "0x1", gameId: 7, shardUrl, settled: false },
      { chainId: "0x1", gameId: 8, shardUrl, settled: false },
    ],
    fetchShard,
  };
  await recordApprovedAccount(db, buyerAccount, PLAYER);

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
  expect(await ownsSeal(db, "0xb2")).toBe(true);
});

const SHARD_URL = "https://herald.realms.test";

const PRODUCTION_CHAIN = "0x50524f44554354494f4e5f31386561636232303030656234313063";

const giftShard = async () => {
  const { db } = await sealCodes([]);
  await db
    .prepare(`INSERT INTO "shards" ("slot", "url", "chainId") VALUES (1, '${SHARD_URL}', '${PRODUCTION_CHAIN}')`)
    .run();
  await recordApprovedAccount(db, "0xa1", PLAYER);
  await recordApprovedAccount(db, "0xb2", "0xb2");
  const listed = (game_id: number, name: string, status: string, mode = "frontier") => ({
    game_id,
    name,
    status,
    mode,
  });
  const games = [
    listed(1, "frontier-1795959120", "Live"),
    listed(2, "testnet-1796066220", "Live"),
    listed(3, "frontier-1790000000", "Ended"),
    listed(4, "frontier-1780000000", "Settled"),
    listed(5, "Blitz", "Live", "blitz"),
  ];
  const purchases = new Map<number, { id: string; buyer: string }[]>([
    [1, [{ id: "1", buyer: "0xa1" }]],
    [2, [{ id: "1", buyer: "0xa1" }]],
    [3, [{ id: "1", buyer: "0xb2" }]],
    [4, [{ id: "1", buyer: "0x0a1" }]],
    [5, [{ id: "1", buyer: "0xa1" }]],
  ]);
  const down = new Set<string>();
  const fetchShard = vi.fn<typeof fetch>(async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (down.has(url.pathname)) return Response.json({ error: "unavailable" }, { status: 503 });
    if (url.pathname === "/games") return Response.json({ chain: PRODUCTION_CHAIN, games });
    const gameId = Number(/^\/games\/(\d+)\/gift-seals$/.exec(url.pathname)![1]);
    const buyer = url.searchParams.get("buyer");
    const rows = purchases.get(gameId) ?? [];
    return Response.json({
      confirmed_block: 42,
      game_id: String(gameId),
      purchases: buyer === null ? rows : rows.filter((row) => BigInt(row.buyer) === BigInt(buyer)),
    });
  });
  const env = { DB: db, OPERATOR_TOKEN: SECRET, BETTER_AUTH_SECRET: HASH_KEY, GUARDIAN: {} };
  const world: GiftSealWorld = {
    ...giftSealWorldOf(env as unknown as Parameters<typeof giftSealWorldOf>[0], fetchShard),
    buyerAccount: async () => "0xa1",
  };
  const minted = async () =>
    (
      await db
        .prepare(
          `SELECT "gift_event_id" AS "event", "gifted_by" AS "owner" FROM "seal_codes"
           WHERE "gift_event_id" IS NOT NULL ORDER BY "gift_event_id"`,
        )
        .all()
    ).results;
  return { world, purchases, down, minted };
};

const EVERY_FRONTIER_GIFT = [
  { event: `gift:${PRODUCTION_CHAIN}:1:1`, owner: PLAYER },
  { event: `gift:${PRODUCTION_CHAIN}:2:1`, owner: PLAYER },
  { event: `gift:${PRODUCTION_CHAIN}:3:1`, owner: "0xb2" },
  { event: `gift:${PRODUCTION_CHAIN}:4:1`, owner: PLAYER },
];

it("mints every confirmed gift Seal purchase once with no player asking: a live season's, a rehearsal's, an ended and a settled game's", async () => {
  const { world, purchases, minted } = await giftShard();
  await mintBoughtGiftSeals(world);
  expect(await minted()).toEqual(EVERY_FRONTIER_GIFT);
  await mintBoughtGiftSeals(world);
  expect(await minted()).toEqual(EVERY_FRONTIER_GIFT);

  purchases.get(4)!.push({ id: "2", buyer: "0xb2" });
  await mintBoughtGiftSeals(world);
  expect(await minted()).toEqual([...EVERY_FRONTIER_GIFT, { event: `gift:${PRODUCTION_CHAIN}:4:2`, owner: "0xb2" }]);
});

it("keeps minting the games that answer while one is down, and mints that game's purchases once it answers", async () => {
  const { world, down, minted } = await giftShard();
  down.add("/games");
  await expect(mintBoughtGiftSeals(world)).rejects.toThrow("/games answered 503");
  expect(await minted()).toEqual([]);

  down.clear();
  down.add("/games/3/gift-seals");
  await expect(mintBoughtGiftSeals(world)).rejects.toThrow("gift_seals_unread: 3");
  expect(await minted()).toEqual(EVERY_FRONTIER_GIFT.filter(({ event }) => event !== `gift:${PRODUCTION_CHAIN}:3:1`));

  down.clear();
  await mintBoughtGiftSeals(world);
  expect(await minted()).toEqual(EVERY_FRONTIER_GIFT);
});

it("does not fail for a settled game it cannot read, and fails naming only a running one that stops answering", async () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  const { world, down, minted } = await giftShard();
  const unread = (gameId: number, settled: boolean) =>
    JSON.stringify({
      event: "gift_seals_unread",
      chainId: PRODUCTION_CHAIN,
      gameId,
      settled,
      error: `HeraldHttpError: ${SHARD_URL}/games/${gameId}/gift-seals answered 503`,
    });
  down.add("/games/4/gift-seals");
  await mintBoughtGiftSeals(world);
  expect(await minted()).toEqual(EVERY_FRONTIER_GIFT.filter(({ event }) => event !== `gift:${PRODUCTION_CHAIN}:4:1`));
  expect(logged.mock.calls).toEqual([[unread(4, true)]]);

  logged.mockClear();
  down.add("/games/1/gift-seals");
  await expect(mintBoughtGiftSeals(world)).rejects.toThrow(/^gift_seals_unread: 1$/);
  expect(logged.mock.calls).toEqual([[unread(1, false)], [unread(4, true)]]);
  logged.mockRestore();

  down.clear();
  await mintBoughtGiftSeals(world);
  expect(await minted()).toEqual(EVERY_FRONTIER_GIFT);
});

it("lists a buyer's own codes at once for a rehearsal and a settled game, and mints nobody else's", async () => {
  const { world, minted } = await giftShard();
  const auth = { api: { getSession: async () => ({ user: { realmsId: PLAYER } }) } } as unknown as IdentityAuth;
  const listed = await handleGiftedSealCodes(new Request("https://realms.test/api/seal-code/gifted"), auth, world);
  const { gifts } = (await listed.json()) as { gifts: { eventId: string; gameId: number; code: string | null }[] };
  expect(gifts.map(({ eventId, gameId }) => [eventId, gameId])).toEqual([
    [`gift:${PRODUCTION_CHAIN}:1:1`, 1],
    [`gift:${PRODUCTION_CHAIN}:2:1`, 2],
    [`gift:${PRODUCTION_CHAIN}:4:1`, 4],
  ]);
  for (const { code } of gifts) expect(code).toEqual(expect.stringMatching(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/));
  expect(await minted()).toEqual(EVERY_FRONTIER_GIFT.filter(({ owner }) => owner === PLAYER));
});

it("mints nothing for a buyer no player account is recorded for, and mints it once one is", async () => {
  const { world, purchases, minted } = await giftShard();
  purchases.get(1)!.push({ id: "2", buyer: "0xd4" });
  await mintBoughtGiftSeals(world);
  expect(await minted()).toEqual(EVERY_FRONTIER_GIFT);
  await recordApprovedAccount(world.db, "0xd4", "0xc3");
  await mintBoughtGiftSeals(world);
  expect(await minted()).toContainEqual({ event: `gift:${PRODUCTION_CHAIN}:1:2`, owner: "0xc3" });
});

it("refuses unauthenticated, invalid-game, non-2xx, redirect, and mismatched Herald gift-seal responses, still listing the stored codes", async () => {
  const { db } = await sealCodes([]);
  const authFor = (realmsId: string | null) =>
    ({ api: { getSession: async () => (realmsId ? { user: { realmsId } } : null) } }) as unknown as IdentityAuth;
  const makeWorld = (fetchShard: typeof fetch): GiftSealWorld => ({
    db,
    ...KEYS,
    buyerAccount: async () => "0xa1",
    games: async () => [{ chainId: "0x1", gameId: 7, shardUrl: "https://herald.realms.test", settled: false }],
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

it("grants a redeemed Seal in every entered game without one, in the mixed case where one game already holds it", async () => {
  const otherGame: NamedGame = { chainId: "0x1", gameId: 8 };
  const { asked, redeem, sealed } = await sealCodes([GAME, otherGame]);
  sealed.set(GAME.gameId, new Set([BigInt(PLAYER)]));
  expect(await redeem(PLAYER, "CHARM234")).toEqual([
    200,
    { held: true, season: otherGame, granted: "seal", giftLine: sealGiftLine(otherGame.gameId) },
  ]);
  expect(asked()).toEqual([[otherGame, PLAYER]]);
});

it("keeps granting the other games while one fails, and retries only the game that still owes the Seal", async () => {
  const otherGame: NamedGame = { chainId: "0x1", gameId: 8 };
  for (const failure of [
    () => Promise.resolve(refusedSeal("seal_grant_unavailable", 503)),
    () => Promise.resolve(Response.json({ error: "shard_chain_differs" }, { status: 409 })),
    () => Promise.resolve(Response.json({ error: "settlement_not_open" }, { status: 409 })),
    () => Promise.resolve(Response.json({ error: "account_unavailable" }, { status: 404 })),
    () => Promise.resolve(Response.json({ error: "unauthorized" }, { status: 401 })),
    () => Promise.reject(new Error("network down")),
  ]) {
    const { asked, grantSeal, redeem, world, rehearsals } = await sealCodes([GAME, otherGame]);
    rehearsals.add(GAME.gameId).add(otherGame.gameId);
    grantSeal.mockImplementationOnce(failure);
    expect(await redeem(PLAYER, "CHARM234")).toEqual([200, { held: true, granted: "seal" }]);
    expect(asked()).toEqual([
      [GAME, PLAYER],
      [otherGame, PLAYER],
    ]);
    await deliverSeals(world);
    expect(asked().slice(2)).toEqual([[GAME, PLAYER]]);
    await deliverSeals(world);
    expect(grantSeal).toHaveBeenCalledTimes(3);
  }
});

it("grants every other player in a game while one player's grant keeps failing", async () => {
  const { grantSeal, redeem, world, sealed } = await sealCodes([GAME]);
  const grant = grantSeal.getMockImplementation()!;
  let relayUp = false;
  grantSeal.mockImplementation(async (seal) =>
    relayUp && seal.realmsId !== PLAYER ? grant(seal) : refusedSeal("account_unavailable", 404),
  );
  expect(await redeem(PLAYER, "CHARM234")).toEqual([200, { held: true, granted: "seal" }]);
  expect(await redeem("0xb2", "BRAVE234")).toEqual([200, { held: true, granted: "seal" }]);
  relayUp = true;
  await expect(deliverSeals(world)).rejects.toThrow("seals_undelivered: 7: Error: seal_grant_404 0xa1");
  expect(sealed.get(GAME.gameId)).toEqual(new Set([0xb2n]));
});

it("sends nothing for a code already granted, even before Herald reads its Seal, or in a game that closed", async () => {
  let games: NamedGame[] = [GAME];
  const { grantSeal, redeem, world } = await sealCodes(async () => games);
  grantSeal.mockImplementation(async () => Response.json({}));
  expect(await redeem(PLAYER, "CHARM234")).toEqual([
    200,
    { held: true, season: GAME, granted: "seal", giftLine: sealGiftLine(GAME.gameId) },
  ]);
  await deliverSeals(world);
  games = [];
  await deliverSeals(world);
  expect(grantSeal).toHaveBeenCalledTimes(1);
});

it("delivers to every game it can while one game's standing cannot be read", async () => {
  const otherGame: NamedGame = { chainId: "0x1", gameId: 8 };
  const { asked, grantSeal, redeem, world, rehearsals } = await sealCodes([GAME, otherGame]);
  rehearsals.add(otherGame.gameId);
  const readStanding = world.readStanding;
  world.readStanding = async (game) => {
    if (game.gameId === GAME.gameId) throw new Error("herald answered 503");
    return readStanding(game);
  };
  expect(await redeem(PLAYER, "CHARM234")).toEqual([200, { held: true, granted: "seal" }]);
  expect(asked()).toEqual([[otherGame, PLAYER]]);
  await expect(deliverSeals(world)).rejects.toThrow("seals_undelivered: 7: Error: herald answered 503");
  expect(grantSeal).toHaveBeenCalledTimes(1);
});

it("keeps a redeemed code unbound when the player already holds a Seal in their game, without spending a second code", async () => {
  let games: NamedGame[] = [];
  const { db, redeem, world, sealed } = await sealCodes(async () => games);
  expect(await redeem(PLAYER, "CHARM234")).toEqual([200, { held: true, granted: "seal" }]);
  games = [GAME];
  sealed.set(GAME.gameId, new Set([BigInt(PLAYER)]));
  await deliverSeals(world);
  expect(await boundTo(db, "CHARM234")).toEqual(UNBOUND);

  expect(await redeem(PLAYER, "BRAVE234")).toEqual([409, { error: "seal_already_held" }]);
  expect(await ownerOf(db, "BRAVE234")).toEqual({ owner: null });
  expect(await redeem("0xb2", "BRAVE234")).toEqual([
    200,
    { held: true, season: GAME, granted: "seal", giftLine: sealGiftLine(GAME.gameId) },
  ]);
  expect(await ownsSeal(db, "0xb2")).toBe(true);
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
  expect(await ownsSeal(db, PLAYER)).toBe(false);
  expect(await redeem("0xb2", "CHARM234")).toEqual([
    200,
    { held: true, season: GAME, granted: "seal", giftLine: sealGiftLine(GAME.gameId) },
  ]);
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
