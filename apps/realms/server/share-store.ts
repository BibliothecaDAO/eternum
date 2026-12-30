import { FRIEND_FRAGMENTS, LEADER_EXTRA_FRAGMENTS } from "@bibliothecadao/types";
import { INVITE_CODE_DAYS, profileOfIdentityUser } from "@realms-world/identity";
import type { InvitedFriendState, ShareKind, ShareChannel, ShareMoment, ShareTally } from "@realms-world/identity";

import { mailboxOf } from "./mailbox";
import { newPublicCode } from "./public-codes";

/** A shared link as a friend's landing reads it. */
export interface SharedLink {
  sharer: string;
  kind: ShareKind;
  moment: number;
  name: string | null;
}

export interface PendingJoin {
  friend: string;
  sharer: string;
  accounts: string[];
}

export interface ShareGame {
  chainId: string;
  gameId: number;
}

interface RefusedNowhere {
  chainId: null;
  gameId: null;
}

const openGameCheck = (games: readonly ShareGame[]) => {
  const open = new Set(games.map(({ chainId, gameId }) => `${chainId}:${gameId}`));
  return ({ chainId, gameId }: ShareGame) => open.has(`${chainId}:${gameId}`);
};

export const PAYOUT_RECEIVER = `CASE "receiver" WHEN 'friend' THEN "friend" ELSE "sharer" END`;

export interface SharePayout extends ShareGame {
  id: string;
  realmsId: string;
  amount: number;
}

type ShareFunnel = Omit<ShareTally, "friendsPaid" | "fragmentsEarned">;

export interface InvitedFriend {
  id: number;
  realmsId: string;
  accounts: string[];
  name: string | null;
  joinedAt: number;
  state: InvitedFriendState;
}

/** One moment's row of the operator's report: what its links did, from made to activated. */
export interface MomentReport extends ShareFunnel {
  kind: ShareKind;
  chainId: string | null;
  gameId: number | null;
  moment: number | null;
}

/** One sharer's row of the operator's report. */
export interface SharerReport extends ShareFunnel {
  realmsId: string;
  name: string | null;
}

const INVITE: ShareKind = "aspect";
const INVITE_MOMENT = 0;

const OF_A_DAY = (column: "chain_id" | "game_id" | "moment") =>
  `CASE WHEN l."kind" = '${INVITE}' THEN NULL ELSE l."${column}" END`;

const NAMED_LINK = `l."sharer", l."kind", l."chain_id" AS "chainId", l."game_id" AS "gameId", l."moment", u."id", u."name", u."image"`;
type NamedLinkRow = ShareMoment & { sharer: string; id: string; name: string; image: string | null };

interface NamedLink {
  sharer: string;
  kind: ShareKind;
  chainId: string | null;
  gameId: number | null;
  moment: number;
  name: string | null;
}

const namedLink = (row: NamedLinkRow | null): NamedLink | null =>
  row
    ? {
        sharer: row.sharer,
        kind: row.kind,
        chainId: row.chainId,
        gameId: row.gameId,
        moment: row.moment,
        name: profileOfIdentityUser(row).name,
      }
    : null;

/** A new code takes another try only when it collides with another link's; eight letters make that rare. */
const CODE_ATTEMPTS = 4;

type CodeTaken = (code: string) => Promise<boolean>;

const freshCode = async (taken: CodeTaken): Promise<string | null> => {
  const code = newPublicCode();
  return (await taken(code)) ? null : code;
};

/**
 * A visit counts for a link only from a browser its sharer was never signed in on: the sharer opening their own post
 * is no reach. `v` is the visit, `l` its link.
 */
const OTHERS_VISIT = `NOT EXISTS (SELECT 1 FROM "account_browsers" s WHERE s."realmsId" = l."sharer" AND s."browser" = v."browser")`;

/**
 * Each link's funnel as one row per group: links made, posted, visits from others' browsers, joins and activations.
 * Counted in subqueries per link so a link's visits and joins never multiply each other.
 */
const tallySelect = (groupColumns: string, where: string) => `
  SELECT ${groupColumns ? `${groupColumns},` : ""}
         COUNT(*) AS "links",
         COUNT(l."posted_at") AS "posted",
         COALESCE(SUM((SELECT COUNT(*) FROM "share_visits" v WHERE v."code" = l."code" AND ${OTHERS_VISIT})), 0) AS "visits",
         COALESCE(SUM((SELECT COUNT(*) FROM "share_joins" j WHERE j."code" = l."code")), 0) AS "joined",
         COALESCE(SUM((SELECT COUNT(*) FROM "share_joins" j WHERE j."code" = l."code" AND j."activated_at" IS NOT NULL)), 0)
           AS "activated"
  FROM "share_links" l
  ${where}`;

/**
 * Shared links, their visits and the accounts they brought, in D1 (migrations/0033_shares.sql). Joins are written
 * from what D1 already holds (a visit's browser, the accounts signed in on it, when each was made), so a sign-up
 * reports nothing of its own and any read may settle them.
 */
export function createShareStore(db: D1Database) {
  const linkOf = (sharer: string, { kind, chainId, gameId, moment }: ShareMoment) =>
    db
      .prepare(
        `SELECT "code" FROM "share_links"
         WHERE "sharer" = ? AND "kind" = ? AND "chain_id" IS ? AND "game_id" IS ? AND "moment" = ?`,
      )
      .bind(sharer, kind, chainId, gameId, moment)
      .first<{ code: string }>();

  /** The sharer's link for one moment, made on first ask and the same ever after. Safe to repeat, and to race. */
  const linkFor = async (sharer: string, moment: ShareMoment, now: number, taken: CodeTaken): Promise<string> => {
    for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt++) {
      const held = await linkOf(sharer, moment);
      if (held) return held.code;
      const code = await freshCode(taken);
      if (code === null) continue;
      await db
        .prepare(
          `INSERT INTO "share_links" ("code", "sharer", "kind", "chain_id", "game_id", "moment", "created_at")
           VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
        )
        .bind(code, sharer, moment.kind, moment.chainId, moment.gameId, moment.moment, now)
        .run();
    }
    throw new Error("share_code_unavailable");
  };

  const inviteOf = (sharer: string) =>
    db
      .prepare(
        `SELECT "code" FROM "share_links" WHERE "sharer" = ? AND "kind" = ? AND "chain_id" IS NULL
         ORDER BY "created_at", "code" LIMIT 1`,
      )
      .bind(sharer, INVITE)
      .first<{ code: string }>();

  const inviteFor = async (sharer: string, now: number, taken: CodeTaken): Promise<string> => {
    for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt++) {
      const held = await inviteOf(sharer);
      if (held) return held.code;
      const code = await freshCode(taken);
      if (code === null) continue;
      await db
        .prepare(
          `INSERT INTO "share_links" ("code", "sharer", "kind", "chain_id", "game_id", "moment", "created_at")
           VALUES (?, ?, ?, NULL, NULL, ?, ?) ON CONFLICT DO NOTHING`,
        )
        .bind(code, sharer, INVITE, INVITE_MOMENT, now)
        .run();
    }
    throw new Error("share_code_unavailable");
  };

  /** Marks the sharer's own link posted, once; false when the link is not theirs. */
  const markPosted = async (sharer: string, code: string, now: number): Promise<boolean> => {
    const owned = await db
      .prepare(`SELECT 1 AS "owned" FROM "share_links" WHERE "code" = ? AND "sharer" = ?`)
      .bind(code, sharer)
      .first();
    if (!owned) return false;
    await db
      .prepare(`UPDATE "share_links" SET "posted_at" = ? WHERE "code" = ? AND "posted_at" IS NULL`)
      .bind(now, code)
      .run();
    return true;
  };

  /** The link with its sharer's public name; null for a code no link has. */
  const sharedLink = (code: string) =>
    db
      .prepare(
        `SELECT l."sharer", l."kind", l."moment", u."id", u."name", u."image" FROM "share_links" l
         JOIN "user" u ON u."realmsId" = l."sharer" WHERE l."code" = ?`,
      )
      .bind(code)
      .first<{
        sharer: string;
        kind: ShareKind;
        moment: number;
        id: string;
        name: string;
        image: string | null;
      }>()
      .then((row): SharedLink | null =>
        row
          ? {
              sharer: row.sharer,
              kind: row.kind,
              moment: row.moment,
              name: profileOfIdentityUser(row).name,
            }
          : null,
      );

  /** The link an account came by, with its sharer's public name; null for an account no link brought. */
  const joinedLink = (friend: string) =>
    db
      .prepare(
        `SELECT ${NAMED_LINK} FROM "share_joins" j JOIN "share_links" l ON l."code" = j."code"
         JOIN "user" u ON u."realmsId" = l."sharer" WHERE j."friend" = ?`,
      )
      .bind(friend)
      .first<NamedLinkRow>()
      .then(namedLink);

  const openedInvite = (account: string) =>
    db
      .prepare(
        `SELECT ${NAMED_LINK} FROM "share_visits" v JOIN "share_links" l ON l."code" = v."code"
         JOIN "account_browsers" b ON b."browser" = v."browser"
         JOIN "user" u ON u."realmsId" = l."sharer"
         WHERE b."realmsId" = ?1 AND l."sharer" <> ?1 AND l."kind" = ?2
         ORDER BY julianday(v."at") LIMIT 1`,
      )
      .bind(account, INVITE)
      .first<NamedLinkRow>()
      .then(namedLink);

  /** The browser's first visit to the link, with the channel it came through; a later one keeps the first. */
  const recordVisit = (code: string, browser: string, via: ShareChannel | null) =>
    db
      .prepare(
        `INSERT INTO "share_visits" ("code", "browser", "at", "via")
         VALUES (?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), ?) ON CONFLICT DO NOTHING`,
      )
      .bind(code, browser, via)
      .run();

  const recordJoin = (friend: string, code: string) =>
    db
      .prepare(
        `INSERT OR IGNORE INTO "share_joins" ("friend", "code", "joined_at")
         SELECT "realmsId", ?2, CAST(strftime('%s', "createdAt") AS INTEGER) FROM "user" WHERE "realmsId" = ?1`,
      )
      .bind(friend, code)
      .run();

  const sharesBrowserWith = async (code: string, friend: string) =>
    (await db
      .prepare(
        `SELECT 1 AS "shared" FROM "share_links" l JOIN "account_browsers" s ON s."realmsId" = l."sharer"
         JOIN "account_browsers" f ON f."browser" = s."browser" WHERE l."code" = ?1 AND f."realmsId" = ?2`,
      )
      .bind(code, friend)
      .first()) !== null;

  const isNewAccount = async (friend: string) =>
    (await db
      .prepare(
        `SELECT 1 AS "fresh" FROM "user" WHERE "realmsId" = ? AND julianday('now') <= julianday("createdAt") + ?`,
      )
      .bind(friend, INVITE_CODE_DAYS)
      .first()) !== null;

  const pendingJoins = async (openGames: readonly ShareGame[]): Promise<PendingJoin[]> => {
    const isOpen = openGameCheck(openGames);
    const joins = await db
      .prepare(
        `SELECT j."friend", l."sharer", p."chain_id" AS "chainId", p."game_id" AS "gameId",
                (SELECT GROUP_CONCAT(a."address") FROM "realms_accounts" a WHERE a."realmsId" = j."friend") AS "accounts"
         FROM "share_joins" j JOIN "share_links" l ON l."code" = j."code"
         LEFT JOIN "share_payouts" p ON p."id" = (
           SELECT r."id" FROM "share_payouts" r
           WHERE r."id" IN ('friend:' || j."friend", 'invited:' || j."friend") AND r."refused_at" IS NOT NULL
           ORDER BY r."id" LIMIT 1)
         WHERE p."id" IS NOT NULL
            OR (j."activated_at" IS NULL
                AND NOT EXISTS (SELECT 1 FROM "account_deletions" d WHERE d."realms_id" = l."sharer"))`,
      )
      .all<{ friend: string; sharer: string; accounts: string | null } & (ShareGame | RefusedNowhere)>();
    return joins.results
      .filter((join) => join.chainId === null || !isOpen(join))
      .map(({ friend, sharer, accounts }) => ({ friend, sharer, accounts: accounts?.split(",") ?? [] }));
  };

  const activateFriend = async (join: PendingJoin, game: ShareGame, now: number) => {
    const activated = db
      .prepare(`UPDATE "share_joins" SET "activated_at" = ? WHERE "friend" = ? AND "activated_at" IS NULL`)
      .bind(now, join.friend);
    const counted = await isMailboxCounted(join.sharer, join.friend);
    await db.batch(counted ? [activated] : [friendPayouts(join, game, now), activated]);
  };

  const friendPayouts = ({ friend, sharer }: PendingJoin, game: ShareGame, now: number) =>
    db
      .prepare(
        `INSERT INTO "share_payouts"
           ("id", "receiver", "sharer", "friend", "chain_id", "game_id", "amount", "created_at")
         SELECT side."id", side."receiver", ?2, ?3, ?4, ?5, side."amount", ?8
         FROM (SELECT ?1 AS "id", 'sharer' AS "receiver", ?2 AS "account",
                      ?6 + ?7 * EXISTS (SELECT 1 FROM "referral_leaders"
                                        WHERE "realms_id" = ?2 AND "removed_at" IS NULL) AS "amount"
               UNION ALL SELECT ?9, 'friend', ?3, ?6) side
         WHERE NOT EXISTS (SELECT 1 FROM "account_deletions" WHERE "realms_id" = side."account")
           AND NOT EXISTS (SELECT 1 FROM "share_payouts" WHERE "friend" = ?3 AND "id" NOT IN (?1, ?9))
           AND NOT EXISTS (SELECT 1 FROM "account_browsers" f
                           JOIN "account_browsers" o ON o."browser" = f."browser" AND o."realmsId" <> f."realmsId"
                           WHERE f."realmsId" = ?3
                             AND (o."realmsId" = ?2
                                  OR EXISTS (SELECT 1 FROM "share_payouts" p
                                             WHERE p."friend" = o."realmsId" AND p."refused_at" IS NULL)))
         ON CONFLICT ("id") DO UPDATE
           SET "chain_id" = excluded."chain_id", "game_id" = excluded."game_id", "amount" = excluded."amount",
               "refused_at" = NULL
           WHERE "refused_at" IS NOT NULL`,
      )
      .bind(
        `friend:${friend}`,
        sharer,
        friend,
        game.chainId,
        game.gameId,
        FRIEND_FRAGMENTS,
        LEADER_EXTRA_FRAGMENTS,
        now,
        `invited:${friend}`,
      );

  const isMailboxCounted = async (sharer: string, friend: string) => {
    const own = await db
      .prepare('SELECT "email" FROM "user" WHERE "realmsId" = ?')
      .bind(friend)
      .first<{ email: string }>();
    if (own === null) return true;
    const counted = await db
      .prepare(
        `SELECT "email" FROM "user" WHERE "realmsId" = ?1
         UNION ALL SELECT u."email" FROM "share_payouts" p JOIN "user" u ON u."realmsId" = p."friend"
         WHERE p."friend" <> ?2 AND p."refused_at" IS NULL`,
      )
      .bind(sharer, friend)
      .all<{ email: string }>();
    return counted.results.some(({ email }) => mailboxOf(email) === mailboxOf(own.email));
  };

  const unpaidPayouts = async (): Promise<SharePayout[]> => {
    const unpaid = await db
      .prepare(
        `SELECT "id", ${PAYOUT_RECEIVER} AS "realmsId", "chain_id" AS "chainId", "game_id" AS "gameId", "amount"
         FROM "share_payouts" WHERE "paid_at" IS NULL AND "refused_at" IS NULL ORDER BY "created_at", "id"`,
      )
      .all<SharePayout>();
    return unpaid.results;
  };

  const markPaid = (id: string, now: number) =>
    db
      .prepare('UPDATE "share_payouts" SET "paid_at" = ? WHERE "id" = ? AND "paid_at" IS NULL AND "refused_at" IS NULL')
      .bind(now, id)
      .run();

  const markRefused = (id: string, now: number) =>
    db
      .prepare(
        'UPDATE "share_payouts" SET "refused_at" = ? WHERE "id" = ? AND "paid_at" IS NULL AND "refused_at" IS NULL',
      )
      .bind(now, id)
      .run();

  const invitedFriends = async (sharer: string): Promise<InvitedFriend[]> =>
    (
      await db
        .prepare(
          `SELECT j."rowid" AS "join", j."friend" AS "realmsId", u."id", u."name", u."image", j."joined_at" AS "joinedAt",
                  p."created_at" AS "owedAt", p."paid_at" AS "paidAt",
                  (SELECT GROUP_CONCAT(a."address") FROM "realms_accounts" a WHERE a."realmsId" = j."friend") AS "accounts"
           FROM "share_joins" j JOIN "share_links" l ON l."code" = j."code"
           JOIN "user" u ON u."realmsId" = j."friend"
           LEFT JOIN "share_payouts" p
             ON p."sharer" = l."sharer" AND p."friend" = j."friend" AND p."receiver" = 'sharer'
                AND p."refused_at" IS NULL
           WHERE l."sharer" = ?1
             AND NOT EXISTS (SELECT 1 FROM "account_deletions" d WHERE d."realms_id" = j."friend")
           ORDER BY j."joined_at" DESC, j."rowid" DESC`,
        )
        .bind(sharer)
        .all<{
          join: number;
          realmsId: string;
          accounts: string | null;
          id: string;
          name: string;
          image: string | null;
          joinedAt: number;
          owedAt: number | null;
          paidAt: number | null;
        }>()
    ).results.map((row) => ({
      id: row.join,
      realmsId: row.realmsId,
      accounts: row.accounts?.split(",") ?? [],
      name: profileOfIdentityUser(row).name,
      joinedAt: row.joinedAt,
      state: row.paidAt !== null ? "paid" : row.owedAt !== null ? "reached" : "joined",
    }));

  /** What one account's links brought, every kind and moment together: one row, all zeros before its first link. */
  const tallyOf = async (sharer: string): Promise<ShareTally> => {
    const tally = await db.prepare(tallySelect("", `WHERE l."sharer" = ?`)).bind(sharer).first<ShareFunnel>();
    // An aggregate without GROUP BY always answers one row.
    if (!tally) throw new Error("share_tally_unanswered");
    return { ...tally, ...(await paidTo(sharer)) };
  };

  const paidTo = async (sharer: string) => {
    const paid = await db
      .prepare(
        `SELECT COUNT("friend") AS "friendsPaid", COALESCE(SUM("amount"), 0) AS "fragmentsEarned"
         FROM "share_payouts" WHERE "sharer" = ?1 AND "receiver" = 'sharer' AND "paid_at" IS NOT NULL`,
      )
      .bind(sharer)
      .first<{ friendsPaid: number; fragmentsEarned: number }>();
    return paid ?? { friendsPaid: 0, fragmentsEarned: 0 };
  };

  /** Every moment's funnel, newest moment first. */
  const momentReport = async (): Promise<MomentReport[]> =>
    (
      await db
        .prepare(
          tallySelect(
            `l."kind", ${OF_A_DAY("chain_id")} AS "chainId", ${OF_A_DAY("game_id")} AS "gameId", ${OF_A_DAY("moment")} AS "moment"`,
            "GROUP BY 1, 2, 3, 4 ORDER BY 3 DESC, 4 DESC",
          ),
        )
        .all<MomentReport>()
    ).results;

  /**
   * First visits from others' browsers by the tag their link carried (`?via=`, null for none). A tag says which button
   * made the link, not which app carried it, and a link posted both ways has no count of posts per tag: these are
   * visits, never a rate per post.
   */
  const firstVisitsByTag = async (): Promise<{ tag: ShareChannel | null; visits: number }[]> =>
    (
      await db
        .prepare(
          `SELECT v."via" AS "tag", COUNT(*) AS "visits"
           FROM "share_visits" v JOIN "share_links" l ON l."code" = v."code"
           WHERE ${OTHERS_VISIT} GROUP BY v."via" ORDER BY "visits" DESC`,
        )
        .all<{ tag: ShareChannel | null; visits: number }>()
    ).results;

  /** The sharers who brought the most, by activations, then joins, then visits. */
  const topSharers = async (limit: number): Promise<SharerReport[]> =>
    (
      await db
        .prepare(
          `SELECT t.*, u."id", u."name", u."image" FROM (
             ${tallySelect(`l."sharer" AS "realmsId"`, `GROUP BY l."sharer"`)}
           ) t JOIN "user" u ON u."realmsId" = t."realmsId"
           ORDER BY t."activated" DESC, t."joined" DESC, t."visits" DESC LIMIT ?`,
        )
        .bind(limit)
        .all<SharerReport & { id: string; name: string; image: string | null }>()
    ).results.map(({ id, image, name, ...row }) => ({ ...row, name: profileOfIdentityUser({ id, name, image }).name }));

  return {
    linkFor,
    markPosted,
    sharedLink,
    joinedLink,
    openedInvite,
    inviteFor,
    recordVisit,
    recordJoin,
    sharesBrowserWith,
    isNewAccount,
    pendingJoins,
    activateFriend,
    unpaidPayouts,
    markPaid,
    markRefused,
    tallyOf,
    invitedFriends,
    momentReport,
    firstVisitsByTag,
    topSharers,
  };
}
