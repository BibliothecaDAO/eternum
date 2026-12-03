import { FRIEND_GLORY, type AspectId } from "@bibliothecadao/types";
import { isDayShareKind, isShareChannel } from "@realms-world/identity";
import type { InviteRefusal, ShareChannel, ShareMoment } from "@realms-world/identity";

import type { IdentityAuth } from "./auth";
import { keepBrowser } from "./browsers";
import { readPublicCode } from "./public-codes";
import { aspectOn } from "./account-aspect";
import { accountKey, gloryOn, playerAccounts } from "./player-accounts";
import type { IdentityEnv } from "./env";
import { creditFragmentsOf, isPermanentRelayRefusal } from "./fragment-credit";
import { json } from "./http";
import { intendedAspect, inviteSide } from "./order-intent";
import { createShareStore } from "./share-store";
import { isSealCode, sealCodeKeysOf } from "./seal-codes";
import { createLeaderStore, leaderCodeEvents } from "./referral-leaders";
import { openSeasonGames } from "./shop-game";
import type { PendingJoin, ShareGame, SharedLink, SharePayout } from "./share-store";

export interface ShareWorld {
  db: D1Database;
  isSealCode: (code: string) => Promise<boolean>;
  glory: (game: ShareGame) => Promise<Map<string, number> | null>;
  seasonGames: () => Promise<ShareGame[]>;
  aspectOf: (game: ShareGame, account: string) => Promise<AspectId | null>;
  accountOf: (realmsId: string) => Promise<string>;
  creditFragments: (payout: SharePayout) => Promise<Response>;
}

export const shareWorldOf = (
  env: Pick<IdentityEnv, "DB" | "GUARDIAN" | "VALUE_RELAY" | "OPERATOR_TOKEN" | "BETTER_AUTH_SECRET">,
  fetchShard: typeof fetch,
): ShareWorld => ({
  db: env.DB,
  isSealCode: (code) => isSealCode(env.DB, code, sealCodeKeysOf(env).hashKey),
  glory: (game) => gloryOn(env, fetchShard, game),
  seasonGames: () => openSeasonGames(env, fetchShard, Math.floor(Date.now() / 1000)),
  aspectOf: (game, account) => aspectOn(env, fetchShard, game, account),
  accountOf: playerAccounts(env),
  creditFragments: (payout) => creditFragmentsOf(env)(payout),
});

/** How many sharers the operator's report ranks. */
const TOP_SHARERS = 20;
/** The largest day a moment may name: a season is far shorter, so anything above is no moment of ours. */
const MOMENT_LIMIT = 10_000;

/**
 * POST /api/shares: the signed-in account's link for one moment (a Frontier day, or an invite to its Aspect), made
 * once and the same after. An invite names only the Aspect its sharer plays for in that game, as its Herald says.
 */
export async function handleCreateShare(request: Request, auth: IdentityAuth, world: ShareWorld) {
  const sharer = await signedInRealmsId(request, auth);
  if (typeof sharer !== "string") return sharer;
  const moment = readDayMoment(await request.json().catch(() => null));
  if (!moment) return json({ error: "invalid_share" }, 400);
  return json({ code: await createShareStore(world.db).linkFor(sharer, moment, nowSeconds(), world.isSealCode) });
}

export async function handleCreateInvite(request: Request, auth: IdentityAuth, world: ShareWorld) {
  const sharer = await signedInRealmsId(request, auth);
  if (typeof sharer !== "string") return sharer;
  const code = await createShareStore(world.db).inviteFor(sharer, nowSeconds(), world.isSealCode);
  const side = await sideOf(world, sharer);
  return json({ code, ...(side && { aspect: side.aspect }) });
}

interface InviteSide {
  aspect: AspectId | null;
  chainId: string | null;
  gameId: number | null;
}

const sharerSide = async (world: ShareWorld, sharer: string): Promise<InviteSide> => {
  const [game] = await world.seasonGames();
  if (!game) return { aspect: await intendedAspect(world.db, sharer), chainId: null, gameId: null };
  const aspect =
    (await world.aspectOf(game, await world.accountOf(sharer))) ?? (await intendedAspect(world.db, sharer));
  return { aspect, chainId: game.chainId, gameId: game.gameId };
};

const sideOf = (world: ShareWorld, sharer: string) => sharerSide(world, sharer).catch(() => null);

export async function handleShareFriends(request: Request, auth: IdentityAuth, world: ShareWorld) {
  const sharer = await signedInRealmsId(request, auth);
  if (typeof sharer !== "string") return sharer;
  const { games } = await settleShares(world, nowSeconds(), sharer);
  const game = games[0] ?? null;
  const store = createShareStore(world.db);
  const glory = game ? await world.glory(game) : null;
  const friends = await store.invitedFriends(sharer);
  const leaders = createLeaderStore(world.db);
  const season = await leaders.seasonOf(sharer);
  return json({
    friends: friends.map(({ accounts, ...friend }) => ({ ...friend, glory: glory && gloryOf(glory, accounts) })),
    leader: season && {
      ...(await leaders.bankOf(sharer, season)),
      codes: await leaderCodeEvents(sharer, season),
      open: games.some((open) => open.chainId === season.chainId && open.gameId === season.gameId),
    },
  });
}

export async function handleJoinedShare(request: Request, auth: IdentityAuth, world: ShareWorld) {
  const friend = await signedInRealmsId(request, auth);
  if (typeof friend !== "string") return friend;
  const store = createShareStore(world.db);
  const link = (await store.joinedLink(friend)) ?? (await store.openedInvite(friend));
  if (!link) return json(null);
  const { sharer, ...shared } = link;
  if (shared.kind !== "aspect") return json(shared);
  const side = await sideOf(world, sharer);
  if (!side) return json({ error: "aspect_unavailable" }, 503);
  return json({ ...shared, chainId: side.chainId, gameId: side.gameId, moment: side.aspect });
}

/** POST /api/shares/<code>/posted: the sharer opened the post with their link. */
export async function handleSharePosted(request: Request, auth: IdentityAuth, db: D1Database, code: string) {
  const sharer = await signedInRealmsId(request, auth);
  if (typeof sharer !== "string") return sharer;
  const link = readPublicCode(code);
  if (!link || !(await createShareStore(db).markPosted(sharer, link, nowSeconds())))
    return json({ error: "share_unknown" }, 404);
  return new Response(null, { status: 204 });
}

export async function handleShareVisit(request: Request, world: ShareWorld, code: string) {
  const store = createShareStore(world.db);
  const link = readPublicCode(code);
  const shared = link ? await store.sharedLink(link) : null;
  if (!link || !shared) return json({ error: "share_unknown" }, 404);
  const headers = new Headers({ "cache-control": "no-store" });
  await store.recordVisit(link, keepBrowser(request, headers), await visitChannel(request));
  return Response.json(await visitAnswer(world, shared), { headers });
}

const visitAnswer = async (world: ShareWorld, { kind, moment, name, sharer }: SharedLink) => {
  if (kind !== "aspect") return { kind, moment, name };
  const side = await sideOf(world, sharer);
  if (!side) return { kind, name, order: null, members: null };
  if (side.aspect === null || side.chainId !== null)
    return { kind, moment: side.aspect, name, order: null, members: null };
  return { kind, moment: side.aspect, name, ...(await inviteSide(world.db, sharer, side.aspect)) };
};

/** GET /api/shares: what the signed-in account's links brought, its own joins settled first. */
export async function handleShareTally(request: Request, auth: IdentityAuth, world: ShareWorld) {
  const sharer = await signedInRealmsId(request, auth);
  if (typeof sharer !== "string") return sharer;
  await settleShares(world, nowSeconds(), sharer);
  return json(await createShareStore(world.db).tallyOf(sharer));
}

/** The channel a visit's body names; null for none, or one no player's link carries. */
const visitChannel = async (request: Request): Promise<ShareChannel | null> => {
  const { via } = ((await request.json().catch(() => null)) ?? {}) as { via?: unknown };
  return isShareChannel(via) ? via : null;
};

/**
 * GET /api/operator/shares: every moment's funnel, first visits by their link's tag and the sharers who brought the
 * most, every join settled first.
 */
export async function handleShareReport(world: ShareWorld) {
  const now = nowSeconds();
  const settled = await settleShares(world, now);
  const store = createShareStore(world.db);
  return json({
    settledAt: now,
    // Boards that could not answer leave their joins for the next read; the report says how many wait on them.
    unsettledJoins: settled.unsettled,
    moments: await store.momentReport(),
    firstVisitsByTag: await store.firstVisitsByTag(),
    topSharers: await store.topSharers(TOP_SHARERS),
  });
}

export async function settleShareInvites(world: ShareWorld) {
  const now = nowSeconds();
  const { games } = await settleShares(world, now);
  await deliverSharePayouts(world, games, now);
}

async function settleShares(world: ShareWorld, now: number, sharer?: string) {
  const store = createShareStore(world.db);
  const pending = await store.pendingJoins(sharer);
  const games = await readSeasonGames(world);
  if (games === null) return { unsettled: pending.length, games: [] };
  const unsettled = new Set<string>();
  const activated = new Set<string>();
  for (const game of games) {
    const joins = pending.filter((join) => !activated.has(join.friend));
    if (joins.length === 0) continue;
    const glory = await world.glory(game);
    if (glory === null) for (const join of joins) unsettled.add(join.friend);
    else
      for (const join of await friendsWithGlory(world, joins, glory)) {
        await store.recordFriendPayout(join, game, now);
        activated.add(join.friend);
      }
  }
  await store.markActivated([...activated], now);
  return { unsettled: [...unsettled].filter((friend) => !activated.has(friend)).length, games };
}

export type InviteClaim = { invite: { name: string | null } } | { refused: InviteRefusal } | "unknown" | null;

export async function claimShareCode(world: ShareWorld, friend: string, code: string): Promise<InviteClaim> {
  const store = createShareStore(world.db);
  const link = await store.sharedLink(code);
  if (!link) return null;
  if (link.sharer === friend || (await store.sharesBrowserWith(code, friend))) return { refused: "own_invite_code" };
  const closed = await inviteClaimClosed(world, friend);
  if (closed === "unknown") return "unknown";
  if (closed) return { refused: closed };
  await store.recordJoin(friend, code);
  return (await store.joinedLink(friend))?.sharer === link.sharer
    ? { invite: { name: link.name } }
    : { refused: "referrer_held" };
}

const inviteClaimClosed = async (
  world: ShareWorld,
  friend: string,
): Promise<Exclude<InviteRefusal, "own_invite_code"> | "unknown" | null> => {
  const store = createShareStore(world.db);
  if (await store.joinedLink(friend)) return "referrer_held";
  if (!(await store.isNewAccount(friend))) return "account_too_old";
  const earned = await hasEarnedGlory(world, friend);
  if (earned === null) return "unknown";
  return earned ? "already_playing" : null;
};

export async function handleInviteClaimOpen(request: Request, auth: IdentityAuth, world: ShareWorld) {
  const friend = await signedInRealmsId(request, auth);
  if (typeof friend !== "string") return friend;
  const closed = await inviteClaimClosed(world, friend);
  return json({ open: closed === "unknown" ? null : closed === null });
}

const readSeasonGames = (world: ShareWorld): Promise<ShareGame[] | null> => world.seasonGames().catch(() => null);

const hasEarnedGlory = async (world: ShareWorld, friend: string): Promise<boolean | null> => {
  const games = await readSeasonGames(world);
  if (games === null) return null;
  const account = accountKey(await world.accountOf(friend));
  for (const game of games) {
    const glory = await world.glory(game);
    if (glory === null) return null;
    if ((glory.get(account) ?? 0) > 0) return true;
  }
  return false;
};

export const gloryOf = (glory: Map<string, number>, accounts: readonly string[]) =>
  Math.max(0, ...accounts.map((account) => glory.get(accountKey(account)) ?? 0));

const friendsWithGlory = async (world: ShareWorld, joins: readonly PendingJoin[], glory: Map<string, number>) => {
  const earned: PendingJoin[] = [];
  for (const join of joins)
    if ((glory.get(accountKey(await world.accountOf(join.friend))) ?? 0) >= FRIEND_GLORY) earned.push(join);
  return earned;
};

async function deliverSharePayouts(world: ShareWorld, games: readonly ShareGame[], now: number) {
  const store = createShareStore(world.db);
  for (const payout of await store.unpaidPayouts(games)) {
    try {
      const sent = await world.creditFragments(payout);
      if (sent.ok) {
        await store.markPaid(payout.id, now);
      } else if (await isPermanentRelayRefusal(sent)) {
        await store.markRefused(payout.id, now);
        console.warn("[shares] an invite's Fragments were permanently refused", payout.id, sent.status);
      } else {
        throw new Error(`the relay refused payout ${payout.id}`);
      }
    } catch (error) {
      console.warn("[shares] an invite's Fragments wait for the next settle", payout.id, error);
    }
  }
}

const readDayMoment = (body: unknown): ShareMoment | null => {
  if (!body || typeof body !== "object") return null;
  const { kind, chainId, gameId, moment } = body as Record<string, unknown>;
  if (!isDayShareKind(kind) || !isWholeBetween(moment, 1, MOMENT_LIMIT)) return null;
  if (!isWholeBetween(gameId, 0, Number.MAX_SAFE_INTEGER)) return null;
  const chain = chainSpelling(chainId);
  return chain ? { kind, chainId: chain, gameId, moment } : null;
};

const isWholeBetween = (value: unknown, least: number, most: number): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= least && value <= most;

const chainSpelling = (value: unknown): string | null => {
  if (typeof value !== "string" || !/^0x[0-9a-fA-F]{1,64}$/.test(value)) return null;
  return `0x${BigInt(value).toString(16)}`;
};

/** The signed-in account's Realms id, or the refusal to answer with. */
export const signedInRealmsId = async (request: Request, auth: IdentityAuth): Promise<string | Response> => {
  const session = await auth.api.getSession({ headers: request.headers }).catch(() => undefined);
  if (session === undefined) return json({ error: "authentication_unavailable" }, 503);
  return session?.user.realmsId ?? json({ error: "unauthorized" }, 401);
};

const nowSeconds = () => Math.floor(Date.now() / 1000);
