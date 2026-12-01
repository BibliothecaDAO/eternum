import { isSeasonGame } from "@bibliothecadao/types";

import type { IdentityAuth } from "./auth";
import { ONCE_ONLY_SHOP_PACKS, spendsFragments, type ShopPackId } from "@bibliothecadao/eternum/game-client";
import { openFrontierGameIds, openSeasonGameIds, readEnrolledAccounts, runningFrontierGameIds } from "./day-open";
import { directoryShard, directoryShardOf, fetchShardGames, gamesUrl } from "./directory";
import type { IdentityEnv } from "./env";
import { readGameFacts, readReleaseCatalogue } from "./game-facts";
import { json } from "./http";
import { playerAccounts } from "./player-accounts";

/** The game a shop request names: the chain of its shard and its id. */
export interface NamedGame {
  chainId: string;
  gameId: number;
}

const gameKey = (chainId: string) => `0x${BigInt(chainId).toString(16)}`;

/** The game a request names, or null when it names none or a malformed one. */
export const namedGame = (chain: unknown, game: unknown): NamedGame | null => {
  const gameId = typeof game === "string" || typeof game === "number" ? Number(game) : 0;
  if (typeof chain !== "string" || !Number.isSafeInteger(gameId) || gameId <= 0) return null;
  try {
    return { chainId: gameKey(chain), gameId };
  } catch {
    return null;
  }
};

export type ShopAccess = (realmsId: string, game: NamedGame) => Promise<boolean>;

interface ShopEntitlements {
  readonly sealHeld: boolean;
  readonly claimedPacks: ReadonlySet<ShopPackId>;
}

export type ReadShopEntitlements = (realmsId: string, game: NamedGame) => Promise<ShopEntitlements>;

export type EnteredGames = (realmsId: string) => Promise<NamedGame[]>;

export const enteredGamesOf = (
  env: Pick<IdentityEnv, "DB" | "GUARDIAN">,
  fetchShard: typeof fetch,
  now: () => number,
): EnteredGames => {
  const accountOf = playerAccounts(env);
  return async (realmsId) => {
    const account = await accountOf(realmsId);
    const entered: NamedGame[] = [];
    for (const { shardUrl, ...game } of await openSeasonGames(env, fetchShard, now()))
      if (await isEnrolled(shardUrl, game.gameId, account)) entered.push(game);
    return entered;
  };
};

export async function openSeasonGames(
  env: Pick<IdentityEnv, "DB">,
  fetchShard: typeof fetch,
  now: number,
): Promise<ShardGame[]> {
  const listing = await shardListing(env, fetchShard);
  if (!listing) return [];
  return openSeasonGameIds(listing.games, now).map((gameId) => shardGame(listing.shard, gameId));
}

export async function openFrontierGames(
  env: Pick<IdentityEnv, "DB">,
  fetchShard: typeof fetch,
  now: number,
): Promise<OpenFrontierGame[]> {
  const listing = await shardListing(env, fetchShard);
  if (!listing) return [];
  const seasons = new Set(openSeasonGameIds(listing.games, now));
  return openFrontierGameIds(listing.games, now).map((gameId) => ({
    ...shardGame(listing.shard, gameId),
    season: seasons.has(gameId),
  }));
}

export async function frontierGames(env: Pick<IdentityEnv, "DB">, fetchShard: typeof fetch): Promise<FrontierGame[]> {
  const listing = await shardListing(env, fetchShard);
  if (!listing) return [];
  return listing.games
    .filter((game) => game.mode === "frontier")
    .map((game) => ({ ...shardGame(listing.shard, game.game_id), settled: game.status === "Settled" }));
}

interface SeasonSeal extends NamedGame {
  open: boolean;
  sealHeld: boolean;
}

export type ReadSeasonSeals = (realmsId: string) => Promise<SeasonSeal[]>;

export const seasonSealsOf = (
  env: Pick<IdentityEnv, "DB" | "GUARDIAN">,
  fetchShard: typeof fetch,
  now: () => number,
): ReadSeasonSeals => {
  const accountOf = playerAccounts(env);
  return async (realmsId) => {
    const listing = await shardListing(env, fetchShard, await accountOf(realmsId));
    if (!listing) return [];
    const open = new Set(openSeasonGameIds(listing.games, now()));
    return listing.games
      .filter((game) => isSeasonGame(game.name))
      .map((game) => ({
        chainId: gameKey(listing.shard.chainId),
        gameId: game.game_id,
        open: open.has(game.game_id),
        sealHeld: game.player_state?.ancient_seal === true,
      }));
  };
};

export interface ShardGame extends NamedGame {
  shardUrl: string;
}

export interface OpenFrontierGame extends ShardGame {
  season: boolean;
}

export interface FrontierGame extends ShardGame {
  settled: boolean;
}

const shardListing = async (env: Pick<IdentityEnv, "DB">, fetchShard: typeof fetch, player: string | null = null) => {
  const shard = await directoryShard(env.DB);
  return shard && { shard, games: await fetchShardGames(shard, gamesUrl(shard, player), fetchShard) };
};

const shardGame = (shard: { chainId: string; url: string }, gameId: number): ShardGame => ({
  chainId: gameKey(shard.chainId),
  gameId,
  shardUrl: shard.url,
});

const SHOP_MODELS = ["PlayerEntry", "SliceRules"] as const;
const ENTITLEMENT_MODELS = ["Seal", "PackClaimed"] as const;

export const shopEntitlementsOf = (
  env: Pick<IdentityEnv, "DB" | "GUARDIAN">,
  now: () => number,
): ReadShopEntitlements => {
  const accountOf = playerAccounts(env);
  return async (realmsId, { chainId, gameId }) => {
    const shard = await directoryShardOf(env.DB, chainId);
    if (!shard) return { sealHeld: false, claimedPacks: new Set<ShopPackId>() };
    const account = await accountOf(realmsId);
    const catalogue = await readReleaseCatalogue(shard.url);
    const facts = await readGameFacts(
      shard.url,
      gameId,
      ENTITLEMENT_MODELS,
      now() * 1000,
      { actor: account },
      catalogue,
    );
    const actor = BigInt(account);
    const claimedPacks = new Set<ShopPackId>();
    for (const packId of ONCE_ONLY_SHOP_PACKS) {
      if (facts.get("PackClaimed", { game_id: gameId, account: actor, pack_id: packId })?.claimed === true) {
        claimedPacks.add(packId);
      }
    }
    return {
      sealHeld: facts.get("Seal", { game_id: gameId, account: actor }) !== undefined,
      claimedPacks,
    };
  };
};

/** The shop's rule, read from the game's shard: its directory says the game runs, its enrollment says who plays. */
export const shopAccessOf = (
  env: Pick<IdentityEnv, "DB" | "GUARDIAN">,
  fetchShard: typeof fetch,
  now: () => number,
): ShopAccess => {
  const accountOf = playerAccounts(env);
  return async (realmsId, { chainId, gameId }) => {
    const shard = await directoryShardOf(env.DB, chainId);
    if (!shard) return false;
    const running = runningFrontierGameIds(await fetchShardGames(shard, gamesUrl(shard, null), fetchShard), now());
    if (!running.includes(gameId)) return false;
    const account = await accountOf(realmsId);
    const catalogue = await readReleaseCatalogue(shard.url);
    const facts = await readGameFacts(shard.url, gameId, SHOP_MODELS, now() * 1000, { actor: account }, catalogue);
    if (!spendsFragments(facts.require("SliceRules", { game_id: gameId }))) return false;
    return [...facts.inGame("PlayerEntry", gameId)].some((entry) => entry.owner === BigInt(account));
  };
};

const isEnrolled = async (shardUrl: string, gameId: number, account: string) =>
  (await readEnrolledAccounts(shardUrl, gameId)).some((owner) => BigInt(owner) === BigInt(account));

/**
 * Every shop read goes through here: the signed-in account and its seat in the game the request names, or the response
 * that refuses it. No session is 401, no valid game 400, a shard that cannot say 503, and a game that does not run or
 * does not have this account as a player 404: there is no shop outside a running Frontier game one plays in.
 */
export async function authorizeShop(
  request: Request,
  auth: IdentityAuth,
  access: ShopAccess,
  named: NamedGame | null,
): Promise<{ owner: string } | Response> {
  const session = await auth.api.getSession({ headers: request.headers });
  const owner = session?.user.realmsId;
  if (!owner) return json({ error: "unauthorized" }, 401);
  if (!named) return json({ error: "invalid_game" }, 400);
  let plays: boolean;
  try {
    plays = await access(owner, named);
  } catch (error) {
    console.error("[shop] the game's shard could not say who plays", error);
    return json({ error: "shop_unavailable" }, 503);
  }
  return plays ? { owner } : json({ error: "no_shop_outside_a_frontier_game" }, 404);
}
