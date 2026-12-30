import type { AspectId } from "@bibliothecadao/types";
import { isDayShareKind, isShareChannel } from "@realms-world/identity";
import type { InviteRefusal, ShareChannel, ShareMoment } from "@realms-world/identity";

import type { IdentityAuth } from "./auth";
import { keepBrowser } from "./browsers";
import { readPublicCode } from "./public-codes";
import { aspectOn } from "./account-aspect";
import { playerAccounts } from "./account-chain";
import { accountKey, gloryOn, veilBossWinnersOn } from "./player-accounts";
import type { IdentityEnv } from "./env";
import { creditFragmentsOf, isAlreadyCredited, isPermanentRelayRefusal } from "./fragment-credit";
import { json } from "./http";
import { intendedAspect, inviteSide } from "./order-intent";
import { createShareStore } from "./share-store";
import { readSeason, type ReadSeason } from "./launch-calendar";
import { isSealCode, sealCodeKeysOf } from "./seal-codes";
import { createLeaderStore, leaderCodeEvents } from "./referral-leaders";
import { openSeasonGames } from "./shop-game";
import type { ShareGame, SharedLink, SharePayout } from "./share-store";
import { signedInRealmsId } from "./session";

export interface ShareWorld {
  db: D1Database;
  isSealCode: (code: string) => Promise<boolean>;
  glory: (game: ShareGame) => Promise<Map<string, number> | null>;
  veilBossWinners: (game: ShareGame) => Promise<Set<string> | null>;
  seasonGames: () => Promise<ShareGame[]>;
  season: ReadSeason;
  aspectOf: (game: ShareGame, account: string) => Promise<AspectId | null>;
  accountOf: (realmsId: string) => Promise<string>;
  creditFragments: (payout: SharePayout) => Promise<Response>;
}

export const shareWorldOf = (
  env: Pick<IdentityEnv, "DB" | "GUARDIAN" | "VALUE_RELAY" | "OPERATOR_TOKEN" | "BETTER_AUTH_SECRET" | "LAUNCH">,
  fetchShard: typeof fetch,
): ShareWorld => ({
  db: env.DB,
  isSealCode: (code) => isSealCode(env.DB, code, sealCodeKeysOf(env).hashKey),
  glory: (game) => gloryOn(env, fetchShard, game),
  veilBossWinners: (game) => veilBossWinnersOn(env, fetchShard, game),
  seasonGames: () => openSeasonGames(env, fetchShard, Math.floor(Date.now() / 1000)),
  season: () => readSeason(env.LAUNCH),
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
  season: number | null;
  chainId: string | null;
  gameId: number | null;
}

const sharerSide = async (world: ShareWorld, sharer: string): Promise<InviteSide> => {
  const [game] = await world.seasonGames();
  if (!game) return { ...(await pledgedSide(world, sharer)), chainId: null, gameId: null };
  const { chainId, gameId } = game;
  const aspect = await world.aspectOf(game, await world.accountOf(sharer));
  return { ...(aspect === null ? await pledgedSide(world, sharer) : { aspect, season: null }), chainId, gameId };
};

const pledgedSide = async (world: ShareWorld, sharer: string) => {
  const season = (await world.season())?.number ?? null;
  return { aspect: season === null ? null : await intendedAspect(world.db, sharer, season), season };
};

const sideOf = (world: ShareWorld, sharer: string) => sharerSide(world, sharer).catch(() => null);

export async function handleShareFriends(request: Request, auth: IdentityAuth, world: ShareWorld) {
  const sharer = await signedInRealmsId(request, auth);
  if (typeof sharer !== "string") return sharer;
  const games = (await readSeasonGames(world)) ?? [];
  const game = games[0] ?? null;
  const store = createShareStore(world.db);
  const glory = game ? await world.glory(game) : null;
  const friends = await store.invitedFriends(sharer);
  const leaders = createLeaderStore(world.db);
  const season = await leaders.seasonOf(sharer);
  return json({
    friends: friends.map(({ accounts, ...friend }) => ({ ...friend, glory: glory && gloryOf(glory, accounts) })),
    leader: season && { codes: await leaderCodeEvents(sharer, season) },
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
  if (side.aspect === null || side.season === null || side.chainId !== null)
    return { kind, moment: side.aspect, name, order: null, members: null };
  return { kind, moment: side.aspect, name, ...(await inviteSide(world.db, sharer, side.aspect, side.season)) };
};

export async function handleShareTally(request: Request, auth: IdentityAuth, db: D1Database) {
  const sharer = await signedInRealmsId(request, auth);
  if (typeof sharer !== "string") return sharer;
  return json(await createShareStore(db).tallyOf(sharer));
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
  await settleShares(world, now);
  await deliverSharePayouts(world, now);
}

async function settleShares(world: ShareWorld, now: number) {
  const store = createShareStore(world.db);
  const games = await readSeasonGames(world);
  const pending = await store.pendingJoins(games ?? []);
  if (games === null) return { unsettled: pending.length };
  const unsettled = new Set<string>();
  const activated = new Set<string>();
  for (const game of games) {
    const joins = pending.filter((join) => !activated.has(join.friend));
    if (joins.length === 0) continue;
    const winners = await world.veilBossWinners(game);
    if (winners === null) for (const join of joins) unsettled.add(join.friend);
    else
      for (const join of joins.filter(({ accounts }) => hasWon(winners, accounts))) {
        await store.activateFriend(join, game, now);
        activated.add(join.friend);
      }
  }
  return { unsettled: [...unsettled].filter((friend) => !activated.has(friend)).length };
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
  const won = await hasBeatenVeilBoss(world, friend);
  if (won === null) return "unknown";
  return won ? "already_playing" : null;
};

export async function handleInviteClaimOpen(request: Request, auth: IdentityAuth, world: ShareWorld) {
  const friend = await signedInRealmsId(request, auth);
  if (typeof friend !== "string") return friend;
  const closed = await inviteClaimClosed(world, friend);
  return json({ open: closed === "unknown" ? null : closed === null });
}

const readSeasonGames = (world: ShareWorld): Promise<ShareGame[] | null> => world.seasonGames().catch(() => null);

const hasBeatenVeilBoss = async (world: ShareWorld, friend: string): Promise<boolean | null> => {
  const games = await readSeasonGames(world);
  if (games === null) return null;
  if (games.length === 0) return false;
  const account = await world.accountOf(friend);
  for (const game of games) {
    const winners = await world.veilBossWinners(game);
    if (winners === null) return null;
    if (hasWon(winners, [account])) return true;
  }
  return false;
};

const gloryOf = (glory: Map<string, number>, accounts: readonly string[]) =>
  Math.max(0, ...accounts.map((account) => glory.get(accountKey(account)) ?? 0));

const hasWon = (winners: ReadonlySet<string>, accounts: readonly string[]) =>
  accounts.some((account) => winners.has(accountKey(account)));

async function deliverSharePayouts(world: ShareWorld, now: number) {
  const store = createShareStore(world.db);
  for (const payout of await store.unpaidPayouts()) {
    try {
      const sent = await world.creditFragments(payout);
      if (sent.ok || (await isAlreadyCredited(sent))) {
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

const nowSeconds = () => Math.floor(Date.now() / 1000);
