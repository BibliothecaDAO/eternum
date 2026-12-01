import {
  FRIEND_GLORY,
  isStoreFragmentBundle,
  LEADER_BAND_CENTS,
  LEADER_PAYOUT_CURRENCY,
  LEADER_PLACES,
  LEADER_SEAL_CODES,
  leaderBandOf,
  leaderEarnedCents,
  leaderGiftCents,
} from "@bibliothecadao/types";
import { profileOfIdentityUser, REFERRAL_LABELS } from "@realms-world/identity";

import { isPermanentRelayRefusal } from "./fragment-credit";
import { json } from "./http";
import { readJsonBody, recordOperatorCredit, type AwardCode } from "./operator-credits";
import { awardGiftEventId } from "./seal-codes";
import { createShareStore, mailboxOf } from "./share-store";
import { gloryOf, type ShareWorld } from "./shares";
import type { NamedGame } from "./shop-game";

interface LeaderBank {
  bands: number[];
  earnedCents: number;
  leftCents: number;
  gifts: number;
}

interface LeaderJoin {
  friend: string;
  email: string;
  address: string;
}

interface BankEntry {
  id: string;
  leader: string;
  kind: "gift" | "cashout";
  cents: number;
  friend: string | null;
  fragments: number | null;
  chainId: string;
  gameId: number;
}

interface StoredEntry extends BankEntry {
  status: "pending" | "done" | "refunded";
}

export interface LeaderOperatorWorld extends Pick<ShareWorld, "db" | "seasonGames"> {
  mintAwardCode: (award: AwardCode) => Promise<void>;
  now: () => number;
}

export interface LeaderGiftWorld extends Pick<ShareWorld, "db" | "seasonGames" | "creditFragments"> {
  now: () => number;
}

export interface LeaderFriendsWorld extends ShareWorld {
  raceEndedAt: (season: NamedGame) => Promise<number | null>;
  now: () => number;
}

const HEX_ID = /^0x[0-9a-f]{1,64}$/i;
const SPENT_CENTS = `COALESCE(SUM(CASE WHEN "status" = 'refunded' THEN 0 ELSE "cents" END), 0)`;

const ENTRY_COLUMNS = `"id", "leader", "kind", "cents", "friend", "fragments", "chain_id" AS "chainId", "game_id" AS "gameId", "status"`;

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

  const leadersIn = async (season: NamedGame) =>
    (
      await db
        .prepare(
          `SELECT "realms_id" AS "realmsId" FROM "referral_leaders"
           WHERE "chain_id" = ? AND "game_id" = ? AND "removed_at" IS NULL ORDER BY "added_at", "realms_id"`,
        )
        .bind(season.chainId, season.gameId)
        .all<{ realmsId: string }>()
    ).results.map(({ realmsId }) => realmsId);

  const uncountedJoins = async (leader: string, season: NamedGame) =>
    (
      await db
        .prepare(
          `SELECT j."friend", u."email", a."address" FROM "share_joins" j
           JOIN "share_links" l ON l."code" = j."code" JOIN "user" u ON u."realmsId" = j."friend"
           JOIN "realms_accounts" a ON a."realmsId" = j."friend"
           WHERE l."sharer" = ?1
             AND NOT EXISTS (SELECT 1 FROM "referral_friends" f
                             WHERE f."friend" = j."friend" AND f."chain_id" = ?2 AND f."game_id" = ?3)
             AND NOT EXISTS (SELECT 1 FROM "account_deletions" d WHERE d."realms_id" = j."friend")
           ORDER BY j."joined_at", j."rowid"`,
        )
        .bind(leader, season.chainId, season.gameId)
        .all<LeaderJoin>()
    ).results;

  const countedMailboxes = async (leader: string, season: NamedGame) =>
    new Set(
      (
        await db
          .prepare(
            `SELECT u."email" FROM "user" u WHERE u."realmsId" = ?1
             UNION ALL SELECT u."email" FROM "referral_friends" f JOIN "user" u ON u."realmsId" = f."friend"
             WHERE f."leader" = ?1 AND f."chain_id" = ?2 AND f."game_id" = ?3`,
          )
          .bind(leader, season.chainId, season.gameId)
          .all<{ email: string }>()
      ).results.map(({ email }) => mailboxOf(email)),
    );

  const countFriends = async (
    leader: string,
    friends: readonly { friend: string; place: number }[],
    season: NamedGame,
    now: number,
  ) => {
    if (friends.length === 0) return;
    await db.batch(
      friends.map(({ friend, place }) =>
        db
          .prepare(
            `INSERT OR IGNORE INTO "referral_friends" ("leader", "friend", "chain_id", "game_id", "place", "counted_at")
             VALUES (?, ?, ?, ?, ?, ?)`,
          )
          .bind(leader, friend, season.chainId, season.gameId, place, now),
      ),
    );
  };

  const unfixedIn = async (season: NamedGame) =>
    (
      await db
        .prepare(
          `SELECT "realms_id" AS "realmsId", "removed_at" AS "removedAt" FROM "referral_leaders"
           WHERE "chain_id" = ? AND "game_id" = ? AND "fixed_cents" IS NULL`,
        )
        .bind(season.chainId, season.gameId)
        .all<{ realmsId: string; removedAt: number | null }>()
    ).results;

  const unfixedSeasons = async () =>
    (
      await db
        .prepare(
          `SELECT DISTINCT "chain_id" AS "chainId", "game_id" AS "gameId" FROM "referral_leaders"
           WHERE "fixed_cents" IS NULL`,
        )
        .all<NamedGame>()
    ).results;

  const closeSeason = (season: NamedGame, closedAt: number) =>
    db
      .prepare(
        `UPDATE "referral_leaders" SET "closed_at" = ? WHERE "chain_id" = ? AND "game_id" = ? AND "closed_at" IS NULL`,
      )
      .bind(closedAt, season.chainId, season.gameId)
      .run();

  const fixEarned = (leader: string, season: NamedGame, cents: number) =>
    db
      .prepare(
        `UPDATE "referral_leaders" SET "fixed_cents" = ?
         WHERE "realms_id" = ? AND "chain_id" = ? AND "game_id" = ? AND "fixed_cents" IS NULL`,
      )
      .bind(cents, leader, season.chainId, season.gameId)
      .run();

  const termOf = (leader: string, season: NamedGame) =>
    db
      .prepare(
        `SELECT "fixed_cents" AS "fixedCents" FROM "referral_leaders"
         WHERE "realms_id" = ? AND "chain_id" = ? AND "game_id" = ?`,
      )
      .bind(leader, season.chainId, season.gameId)
      .first<{ fixedCents: number | null }>();

  const placesOf = async (leader: string, season: NamedGame) =>
    (
      await db
        .prepare(
          `SELECT DISTINCT f."place" FROM "referral_friends" f
           WHERE f."leader" = ?1 AND f."chain_id" = ?2 AND f."game_id" = ?3
             AND (f."freed_at" IS NULL
                  OR f."freed_at" >= (SELECT l."closed_at" FROM "referral_leaders" l
                                      WHERE l."realms_id" = ?1 AND l."chain_id" = ?2 AND l."game_id" = ?3))`,
        )
        .bind(leader, season.chainId, season.gameId)
        .all<{ place: number }>()
    ).results.map(({ place }) => place);

  const bankOf = async (leader: string, season: NamedGame): Promise<LeaderBank> => {
    const row = await db
      .prepare(
        `SELECT ${SPENT_CENTS} AS "spent",
           (SELECT COUNT(*) FROM "referral_bank" WHERE "leader" = ?1 AND "kind" = 'gift') AS "gifts"
         FROM "referral_bank" WHERE "leader" = ?1 AND "chain_id" = ?2 AND "game_id" = ?3`,
      )
      .bind(leader, season.chainId, season.gameId)
      .first<{ spent: number; gifts: number }>();
    if (!row) throw new Error("leader_bank_unanswered");
    const places = await placesOf(leader, season);
    const bands = LEADER_BAND_CENTS.map((_, band) => places.filter((place) => leaderBandOf(place) === band).length);
    const earnedCents = (await termOf(leader, season))?.fixedCents ?? leaderEarnedCents(bands);
    return { bands, earnedCents, leftCents: Math.max(0, earnedCents - row.spent), gifts: row.gifts };
  };

  const debit = async (entry: BankEntry, now: number, giftsBefore: number | null = null) => {
    const { earnedCents } = await bankOf(entry.leader, entry);
    await db
      .prepare(
        `INSERT OR IGNORE INTO "referral_bank"
           ("id", "leader", "kind", "cents", "friend", "fragments", "chain_id", "game_id", "created_at")
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9
         WHERE ?10 - (SELECT ${SPENT_CENTS} FROM "referral_bank"
                      WHERE "leader" = ?2 AND "chain_id" = ?7 AND "game_id" = ?8) >= ?4
           AND (?11 IS NULL
                OR ?11 = (SELECT COUNT(*) FROM "referral_bank" WHERE "leader" = ?2 AND "kind" = 'gift'))`,
      )
      .bind(
        entry.id,
        entry.leader,
        entry.kind,
        entry.cents,
        entry.friend,
        entry.fragments,
        entry.chainId,
        entry.gameId,
        now,
        earnedCents,
        giftsBefore,
      )
      .run();
    return entryOf(entry.id);
  };

  const entryOf = (id: string) =>
    db.prepare(`SELECT ${ENTRY_COLUMNS} FROM "referral_bank" WHERE "id" = ?`).bind(id).first<StoredEntry>();

  const pendingGifts = async () =>
    (
      await db
        .prepare(
          `SELECT ${ENTRY_COLUMNS} FROM "referral_bank" WHERE "kind" = 'gift' AND "status" = 'pending' ORDER BY "created_at", "id"`,
        )
        .all<StoredEntry>()
    ).results;

  const hasPendingGift = async (leader: string, season: NamedGame) =>
    (await db
      .prepare(
        `SELECT 1 AS "held" FROM "referral_bank"
         WHERE "leader" = ? AND "chain_id" = ? AND "game_id" = ? AND "kind" = 'gift' AND "status" = 'pending'`,
      )
      .bind(leader, season.chainId, season.gameId)
      .first()) !== null;

  const refund = (id: string) =>
    db
      .prepare(`UPDATE "referral_bank" SET "status" = 'refunded' WHERE "id" = ? AND "status" = 'pending'`)
      .bind(id)
      .run();

  const markDone = (id: string) =>
    db.prepare(`UPDATE "referral_bank" SET "status" = 'done' WHERE "id" = ?`).bind(id).run();

  const friendOf = async (leader: string, join: number) =>
    (
      await db
        .prepare(
          `SELECT j."friend" FROM "share_joins" j JOIN "share_links" l ON l."code" = j."code"
           WHERE j."rowid" = ? AND l."sharer" = ?
             AND NOT EXISTS (SELECT 1 FROM "account_deletions" d WHERE d."realms_id" = j."friend")`,
        )
        .bind(join, leader)
        .first<{ friend: string }>()
    )?.friend ?? null;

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

  const userOf = (realmsId: string) =>
    db
      .prepare('SELECT "id", "name", "image" FROM "user" WHERE "realmsId" = ?')
      .bind(realmsId)
      .first<{ id: string; name: string; image: string | null }>();

  const leaders = async () =>
    (
      await db
        .prepare(
          `SELECT l."realms_id" AS "realmsId", l."chain_id" AS "chainId", l."game_id" AS "gameId", u."name",
                  u."address" AS "wallet",
                  EXISTS (SELECT 1 FROM "referral_bank" b WHERE b."leader" = l."realms_id" AND b."kind" = 'cashout'
                          AND b."chain_id" = l."chain_id" AND b."game_id" = l."game_id") AS "paid"
           FROM "referral_leaders" l JOIN "user" u ON u."realmsId" = l."realms_id" ORDER BY l."added_at", l."realms_id"`,
        )
        .all<NamedGame & { realmsId: string; name: string; wallet: string | null; paid: number }>()
    ).results;

  return {
    seasonOf,
    leadersIn,
    uncountedJoins,
    countedMailboxes,
    countFriends,
    unfixedIn,
    unfixedSeasons,
    closeSeason,
    fixEarned,
    termOf,
    placesOf,
    addLeader,
    removeLeader,
    bankOf,
    debit,
    entryOf,
    pendingGifts,
    hasPendingGift,
    refund,
    markDone,
    friendOf,
    accountNamed,
    userOf,
    leaders,
  };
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
  if ((await store.userOf(realmsId)) === null) return json({ error: "unknown_account" }, 404);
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

export async function handleLeaderGift(leader: string, request: Request, world: LeaderGiftWorld): Promise<Response> {
  const gift = readGift(await readJsonBody(request));
  if (!gift) return json({ error: "invalid_gift" }, 400);
  const store = createLeaderStore(world.db);
  const season = await store.seasonOf(leader);
  if (!season) return json({ error: "not_leader" }, 403);
  const friend = await store.friendOf(leader, gift.friend);
  if (!friend) return json({ error: "friend_unknown" }, 404);
  if (!(await isOpen(world, season))) return json({ error: "season_closed" }, 409);
  const entry: BankEntry = {
    id: `gift:${leader}:${gift.after + 1}`,
    leader,
    kind: "gift",
    cents: leaderGiftCents(gift.fragments),
    friend,
    fragments: gift.fragments,
    chainId: season.chainId,
    gameId: season.gameId,
  };
  const held = await store.debit(entry, world.now(), gift.after);
  if (!held) return json({ error: "bank_short" }, 409);
  if (!isSameGift(held, entry)) return json({ error: "bank_moved" }, 409);
  if (held.status === "refunded") return json({ error: "gift_refused" }, 409);
  const refused = held.status === "done" ? null : await sendGift(world, store, held);
  if (refused) return refused;
  return json({ id: held.id, fragments: held.fragments, bank: await store.bankOf(leader, season) });
}

const isOpen = async (world: Pick<LeaderGiftWorld, "seasonGames">, season: NamedGame) =>
  (await world.seasonGames()).some((game) => game.chainId === season.chainId && game.gameId === season.gameId);

const isSameGift = (held: StoredEntry, entry: BankEntry) =>
  held.kind === "gift" &&
  held.leader === entry.leader &&
  held.friend === entry.friend &&
  held.fragments === entry.fragments;

export async function settleLeaderFriends(world: LeaderFriendsWorld): Promise<void> {
  const store = createLeaderStore(world.db);
  for (const season of await world.seasonGames()) {
    const leaders = await store.leadersIn(season);
    if (leaders.length === 0) continue;
    await createShareStore(world.db).settleJoins();
    const glory = await world.glory(season);
    if (!glory) continue;
    for (const leader of leaders) await countLeaderFriends(store, leader, season, glory, world.now());
  }
  for (const season of await store.unfixedSeasons()) await fixFinishedSeason(world, store, season);
}

const fixFinishedSeason = async (
  world: LeaderFriendsWorld,
  store: ReturnType<typeof createLeaderStore>,
  season: NamedGame,
) => {
  const endedAt = await world.raceEndedAt(season);
  if (endedAt === null || world.now() < endedAt) return;
  await createShareStore(world.db).settleJoins();
  const glory = await world.glory(season);
  if (!glory) return;
  await store.closeSeason(season, endedAt);
  for (const { realmsId, removedAt } of await store.unfixedIn(season)) {
    if (removedAt === null) await countLeaderFriends(store, realmsId, season, glory, world.now());
    const { earnedCents } = await store.bankOf(realmsId, season);
    await store.fixEarned(realmsId, season, earnedCents);
  }
};

const countLeaderFriends = async (
  store: ReturnType<typeof createLeaderStore>,
  leader: string,
  season: NamedGame,
  glory: Map<string, number>,
  now: number,
) => {
  const held = new Set(await store.placesOf(leader, season));
  const free = Array.from({ length: LEADER_PLACES }, (_, index) => index + 1).filter((place) => !held.has(place));
  if (free.length === 0) return;
  const reached = (await store.uncountedJoins(leader, season)).filter(
    ({ address }) => gloryOf(glory, [address]) >= FRIEND_GLORY,
  );
  if (reached.length === 0) return;
  const mailboxes = await store.countedMailboxes(leader, season);
  const counted: { friend: string; place: number }[] = [];
  for (const { friend, email } of reached) {
    const place = free[counted.length];
    if (place === undefined) break;
    if (mailboxes.has(mailboxOf(email))) continue;
    mailboxes.add(mailboxOf(email));
    counted.push({ friend, place });
  }
  await store.countFriends(leader, counted, season, now);
};

export async function deliverLeaderGifts(world: LeaderGiftWorld): Promise<void> {
  const store = createLeaderStore(world.db);
  for (const gift of await store.pendingGifts()) await sendGift(world, store, gift);
}

const sendGift = async (world: LeaderGiftWorld, store: ReturnType<typeof createLeaderStore>, gift: StoredEntry) => {
  if (gift.friend === null) {
    await store.refund(gift.id);
    return json({ error: "friend_unknown" }, 404);
  }
  const credit = {
    id: gift.id,
    realmsId: gift.friend,
    chainId: gift.chainId,
    gameId: gift.gameId,
    amount: gift.fragments!,
  };
  const giver = await store.userOf(gift.leader);
  const record = {
    ...credit,
    kind: "fragments" as const,
    packId: null,
    codeKind: null,
    label: REFERRAL_LABELS.gift(giver && profileOfIdentityUser(giver).name),
  };
  await recordOperatorCredit(world.db, record, world.now(), "pending");
  const sent = await world.creditFragments(credit);
  if (sent.ok) {
    await recordOperatorCredit(world.db, record, world.now(), "done");
    await store.markDone(gift.id);
    return null;
  }
  const answeredNo = sent.status >= 400 && sent.status < 500;
  if (!(await isPermanentRelayRefusal(sent)) && !(answeredNo && !(await isOpen(world, gift)))) return null;
  await store.refund(gift.id);
  return sent;
};

export async function handleReferralCashouts(request: Request, world: Pick<LeaderGiftWorld, "db" | "now">) {
  const store = createLeaderStore(world.db);
  if (request.method === "GET") return json({ currency: LEADER_PAYOUT_CURRENCY, leaders: await cashoutRows(store) });
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const body = await readJsonBody(request);
  const realmsId = readRealmsId(body);
  const season = readSeason(body);
  const term = realmsId && season ? await store.termOf(realmsId, season) : null;
  if (!realmsId || !season || !term) return json({ error: "invalid_cashout" }, 400);
  if (term.fixedCents === null) return json({ error: "season_open" }, 409);
  if (await store.hasPendingGift(realmsId, season)) return json({ error: "gift_pending" }, 409);
  const { leftCents } = await store.bankOf(realmsId, season);
  const id = `cashout:${realmsId}:${season.chainId}:${season.gameId}`;
  const cashout: BankEntry = {
    id,
    leader: realmsId,
    kind: "cashout",
    cents: leftCents,
    friend: null,
    fragments: null,
    chainId: season.chainId,
    gameId: season.gameId,
  };
  const paid = leftCents > 0 ? await store.debit(cashout, world.now()) : await store.entryOf(id);
  if (!paid) return json({ error: "nothing_left" }, 409);
  await store.markDone(id);
  return json({ id, cents: paid.cents, currency: LEADER_PAYOUT_CURRENCY });
}

const cashoutRows = async (store: ReturnType<typeof createLeaderStore>) =>
  Promise.all(
    (await store.leaders()).map(async ({ realmsId, name, wallet, paid, ...season }) => {
      const bank = await store.bankOf(realmsId, season);
      return {
        realmsId,
        ...season,
        name,
        wallet,
        friends: bank.bands.reduce((sum, band) => sum + band, 0),
        leftCents: bank.leftCents,
        paid: paid === 1,
      };
    }),
  );

const readRealmsId = (raw: unknown): string | null => {
  const realmsId = (raw as { realmsId?: unknown } | null)?.realmsId;
  return typeof realmsId === "string" && HEX_ID.test(realmsId) ? realmsId : null;
};

const readSeason = (raw: unknown): NamedGame | null => {
  const { chainId, gameId } = (raw ?? {}) as Record<string, unknown>;
  if (typeof chainId !== "string" || !HEX_ID.test(chainId)) return null;
  if (typeof gameId !== "number" || !Number.isSafeInteger(gameId) || gameId < 1) return null;
  return { chainId, gameId };
};

const readGift = (raw: unknown): { friend: number; fragments: number; after: number } | null => {
  const { friend, fragments, after } = (raw ?? {}) as Record<string, unknown>;
  if (typeof friend !== "number" || !Number.isSafeInteger(friend) || friend < 1) return null;
  if (typeof fragments !== "number" || !isStoreFragmentBundle(fragments)) return null;
  if (typeof after !== "number" || !Number.isSafeInteger(after) || after < 0) return null;
  return { friend, fragments, after };
};
