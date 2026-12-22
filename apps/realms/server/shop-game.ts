import type { IdentityAuth } from "./auth";
import {
  BOON_PACK_MODELS,
  boonPackClaim,
  CURRENT_SEASON_MODELS,
  currentSeasonIn,
  readBoonPackDay,
  SEASON_CLAIMED_PACKS,
  type PackClaim,
  type ShopStanding,
} from "@bibliothecadao/eternum/game-client";
import { StructureType } from "@bibliothecadao/types";
import { openFrontierGameIds, openSeasonGameIds, readEnrolledAccounts } from "./day-open";
import { directoryShard, directoryShardOf, fetchShardGames } from "./directory";
import type { IdentityEnv } from "./env";
import { readGameFacts, readReleaseCatalogue } from "./game-facts";
import { json } from "./http";
import { playerAccounts } from "./account-chain";
import { accountKey, veilBossWinnersOn } from "./player-accounts";
import { signedInRealmsId } from "./session";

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
  readonly claimedPacks: ReadonlySet<PackClaim>;
}

export type ReadShopEntitlements = (realmsId: string, game: NamedGame) => Promise<ShopEntitlements>;

export type ReadShopStanding = (realmsId: string, game: NamedGame) => Promise<ShopStanding>;

export type EnteredGames = (realmsId: string) => Promise<NamedGame[]>;

export const enteredGamesOf = (
  env: Pick<IdentityEnv, "DB" | "GUARDIAN">,
  fetchShard: typeof fetch,
  now: () => number,
): EnteredGames => {
  const accountOf = playerAccounts(env);
  return async (realmsId) => {
    const entered: NamedGame[] = [];
    for (const { shardUrl, ...game } of await openSeasonGames(env, fetchShard, now()))
      if (await isEnrolled(shardUrl, game.gameId, await accountOf(realmsId))) entered.push(game);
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

export interface ShardGame extends NamedGame {
  shardUrl: string;
}

export interface OpenFrontierGame extends ShardGame {
  season: boolean;
}

export interface FrontierGame extends ShardGame {
  settled: boolean;
}

const shardListing = async (env: Pick<IdentityEnv, "DB">, fetchShard: typeof fetch) => {
  const shard = await directoryShard(env.DB);
  return shard && { shard, games: await fetchShardGames(shard, fetchShard) };
};

const shardGame = (shard: { chainId: string; url: string }, gameId: number): ShardGame => ({
  chainId: gameKey(shard.chainId),
  gameId,
  shardUrl: shard.url,
});

const ENTITLEMENT_MODELS = ["Seal", "PackClaimed", "BoonPackClaimed"] as const;

export const shopEntitlementsOf = (
  env: Pick<IdentityEnv, "DB" | "GUARDIAN">,
  now: () => number,
): ReadShopEntitlements => {
  const accountOf = playerAccounts(env);
  return async (realmsId, { chainId, gameId }) => {
    const shard = await directoryShardOf(env.DB, chainId);
    if (!shard) throw new Error("shard_not_listed");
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
    const claimedPacks = new Set<PackClaim>();
    for (const { account, pack_id, day, claimed } of facts.inGame("BoonPackClaimed", gameId)) {
      if (claimed && account === actor && pack_id === "Boon") claimedPacks.add(boonPackClaim(pack_id, Number(day)));
    }
    for (const packId of SEASON_CLAIMED_PACKS) {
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

export const shopStandingOf = (
  env: Pick<IdentityEnv, "DB" | "GUARDIAN">,
  fetchShard: typeof fetch,
  now: () => number,
): ReadShopStanding => {
  const accountOf = playerAccounts(env);
  return async (realmsId, game) => {
    const shard = await directoryShardOf(env.DB, game.chainId);
    if (!shard) throw new Error("shard_not_listed");
    const account = await accountOf(realmsId);
    const [rows, winners] = await Promise.all([
      rowStandingOf(shard.url, game.gameId, account, now()),
      veilBossWinnersOn(env, fetchShard, game),
    ]);
    if (winners === null) throw new Error("veil_bosses_unread");
    return { ...rows, veilBossBeaten: winners.has(accountKey(account)) };
  };
};

const rowStandingOf = async (
  shardUrl: string,
  gameId: number,
  account: string,
  now: number,
): Promise<Omit<ShopStanding, "veilBossBeaten">> => {
  const facts = await readGameFacts(
    shardUrl,
    gameId,
    ["Structure", ...BOON_PACK_MODELS, ...CURRENT_SEASON_MODELS],
    now * 1000,
    { actor: account, owned: ["Structure"] },
    await readReleaseCatalogue(shardUrl),
  );
  const realms = [...facts.inGame("Structure", gameId)].filter(
    ({ owner, base }) => owner === BigInt(account) && base.category === StructureType.Realm,
  );
  const boonDays = realms.map(({ entity_id }) => readBoonPackDay(facts, gameId, entity_id, now));
  return {
    castleLevel: realms.length > 0 ? Math.max(...realms.map(({ base }) => base.level)) : null,
    boonDay: boonDays.find((day) => day !== null) ?? null,
    blitzSeason: currentSeasonIn(facts),
  };
};

export const shopAccessOf = (
  env: Pick<IdentityEnv, "DB" | "GUARDIAN">,
  fetchShard: typeof fetch,
  now: () => number,
): ShopAccess => {
  const accountOf = playerAccounts(env);
  return async (realmsId, { chainId, gameId }) => {
    const shard = await directoryShardOf(env.DB, chainId);
    if (!shard) return false;
    const [games, enrolled] = await Promise.allSettled([
      fetchShardGames(shard, fetchShard),
      accountOf(realmsId).then((account) => isEnrolled(shard.url, gameId, account)),
    ]);
    if (games.status === "rejected") throw games.reason;
    if (!openSeasonGameIds(games.value, now()).includes(gameId)) return false;
    if (enrolled.status === "rejected") throw enrolled.reason;
    return enrolled.value;
  };
};

const isEnrolled = async (shardUrl: string, gameId: number, account: string) =>
  (await readEnrolledAccounts(shardUrl, gameId)).some((owner) => BigInt(owner) === BigInt(account));

export async function seatRefusal(access: ShopAccess, owner: string, game: NamedGame): Promise<Response | null> {
  try {
    return (await access(owner, game)) ? null : json({ error: "no_shop_outside_a_frontier_game" }, 404);
  } catch (error) {
    console.error("[shop] the game's shard could not say who plays", error);
    return json({ error: "shop_unavailable" }, 503);
  }
}

export async function authorizeShop(
  request: Request,
  auth: IdentityAuth,
  access: ShopAccess,
  named: NamedGame | null,
): Promise<{ owner: string } | Response> {
  const owner = await signedInRealmsId(request, auth);
  if (typeof owner !== "string") return owner;
  if (!named) return json({ error: "invalid_game" }, 400);
  return (await seatRefusal(access, owner, named)) ?? { owner };
}
