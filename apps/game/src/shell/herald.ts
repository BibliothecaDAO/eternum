import { readHerald, HeraldHttpError, type GameRef } from "@bibliothecadao/eternum/shard";
import {
  readGameRows,
  ROSTER_PAGE_LIMIT,
  type HeraldAspectRace,
  type HeraldAspectRoster,
  type HeraldGameSnapshot,
} from "@bibliothecadao/eternum/game-sync";
import { aspects, type AspectId } from "@bibliothecadao/types";
import { realmsAccountAddress } from "@realms-world/identity/account";
import { hashKey, type QueryClient, skipToken, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";

import { useIdentitySession, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { useStandingPlace } from "@/launcher/standing";
import { appQueryClient } from "@/runtime/query-client";

import { fetchDirectory, fetchDirectoryHistory, type DirectoryEntry } from "@/runtime/world/directory";
import { requireOpenShard } from "@/runtime/world/shards";
import { fetchApi } from "@/runtime/app-api";

import { seasonOnePlayersQuery } from "@/services/identity/season-one-players";

import { archivedSeason } from "./season-tab/archive/archive";
import { isSeasonOne, seasonOneOf, seasonOneRoster } from "./season-tab/archive/season-one";
import { GAME_FAMILIES } from "../../../../config/source/common/native-preset-modes";

/** A directory entry with the shard it came from, so the shell can address the game as (chain id, game id). */
export interface DirectoryGame extends DirectoryEntry {
  chainId: string;
}

export type AspectSeasonGame = DirectoryGame & { aspect_race: HeraldAspectRace };

export const isAspectSeason = (season: DirectoryGame | null | undefined): season is AspectSeasonGame =>
  season?.aspect_race != null;

/** A directory entry's game identity: its shard's chain id and its id there. */
export const gameRefOf = (game: DirectoryGame): GameRef => ({ chainId: game.chainId, gameId: game.game_id });

interface ShardDirectory {
  /** Live and upcoming games; a settled game lives in the history instead. */
  games: DirectoryGame[];
  confirmedBlock?: number;
}

const DIRECTORY_QUERY_KEY = ["shell", "directory"] as const;
const HISTORY_QUERY_KEY = ["shell", "history"] as const;
const DIRECTORY_POLL_MS = 15_000;
const DIRECTORY_CATCH_UP_MS = 1_000;
const DIRECTORY_CATCH_UP_WINDOW_MS = 15_000;

let catchUp: { block: number; until: number } | null = null;

export const useAwaitDirectoryBlock = (): ((block: number) => void) => {
  const client = useQueryClient();
  return useCallback(
    (block: number) => {
      catchUp = { block, until: Date.now() + DIRECTORY_CATCH_UP_WINDOW_MS };
      void client.refetchQueries({ queryKey: DIRECTORY_QUERY_KEY });
    },
    [client],
  );
};

const isCatchingUp = (directory: ShardDirectory | undefined): boolean =>
  catchUp !== null &&
  Date.now() < catchUp.until &&
  directory?.confirmedBlock !== undefined &&
  directory.confirmedBlock < catchUp.block;

/**
 * Our directory from the Worker, the one list of shards and their games. No shard's Herald is contacted here: a game's
 * shard opens only when the game is entered.
 */
export const fetchDirectories = async (player: string | null): Promise<ShardDirectory> => {
  const shard = await fetchDirectory(player);
  if (!shard) return { games: [] };
  if (!shard.games) throw new Error("The directory could not read its shard");
  const { chainId } = shard;
  return { games: shard.games.map((game) => ({ ...game, chainId })), confirmedBlock: shard.confirmedBlock };
};

type GuardianIdentity = { accountClassHash: string; approver: string } | { accountClassHash: null; approver: null };

/** Our guardian's key and the account class: with the Realms id they place the player's account on every shard we run. */
const fetchGuardian = async (): Promise<GuardianIdentity> => {
  const response = await fetchApi("/api/guardian");
  if (!response.ok) throw new Error(`Guardian answered ${response.status}`);
  return (await response.json()) as GuardianIdentity;
};

/**
 * The signed-in player's account address on every shard our directory lists, known from the session alone, before any
 * game is joined: the directory admits only shards whose accounts sit under this guardian and class.
 */
export const realmsPlayerOf = (realmsId: string | undefined, guardian: GuardianIdentity | undefined): string | null => {
  if (!realmsId || !guardian?.approver) return null;
  const inputs = `${realmsId}:${guardian.accountClassHash}:${guardian.approver}`;
  let address = realmsPlayers.get(inputs);
  if (address === undefined) {
    address = realmsAccountAddress(realmsId, guardian.accountClassHash, guardian.approver);
    realmsPlayers.set(inputs, address);
  }
  return address;
};

const realmsPlayers = new Map<string, string>();

export const GUARDIAN_QUERY = {
  queryKey: ["shell", "guardian"],
  queryFn: fetchGuardian,
  staleTime: Infinity,
} as const;

/** Any player's account address on our shards, by their Realms id (chat names players by it): null until the guardian
 * has answered. */
export const useRealmsAccountOf = (): ((realmsId: string) => string | null) => {
  const guardian = useQuery(GUARDIAN_QUERY).data;
  return useCallback((realmsId: string) => realmsPlayerOf(realmsId, guardian), [guardian]);
};

export const useRealmsAccount = (realmsId: string) => {
  const guardian = useQuery(GUARDIAN_QUERY);
  return { ...guardian, data: realmsPlayerOf(realmsId, guardian.data) };
};

export const useRealmsPlayer = () => {
  const identity = useIdentitySession();
  const loadingIdentity = identity.status === "loading";
  const realmsId = identity.status === "signed-in" ? identity.session.user.realmsId : null;
  const guardian = useQuery({ ...GUARDIAN_QUERY, enabled: realmsId !== null });
  return {
    ...guardian,
    isPending: loadingIdentity || guardian.isPending,
    data: realmsId ? realmsPlayerOf(realmsId, guardian.data) : null,
  };
};

/** The signed-in player's account address outside React, as `useRealmsPlayer` reads it: null until both have answered. */
export const readRealmsPlayer = (): string | null =>
  realmsPlayerOf(
    useIdentitySessionStore.getState().session?.user.realmsId,
    appQueryClient.getQueryData<GuardianIdentity>(GUARDIAN_QUERY.queryKey),
  );

/** Calls back whenever the signed-in player may have changed: the session, or the guardian, asked once a session exists. */
export const followRealmsPlayer = (onChange: () => void): (() => void) => {
  const askGuardian = () => {
    if (useIdentitySessionStore.getState().session) void appQueryClient.prefetchQuery(GUARDIAN_QUERY);
  };
  askGuardian();
  const guardianHash = hashKey(GUARDIAN_QUERY.queryKey);
  const stopSession = useIdentitySessionStore.subscribe(() => {
    askGuardian();
    onChange();
  });
  const stopGuardian = appQueryClient.getQueryCache().subscribe(({ query }) => {
    if (query.queryHash === guardianHash) onChange();
  });
  return () => {
    stopSession();
    stopGuardian();
  };
};

const gamesMissingFrom = (games: readonly DirectoryGame[], wanted: readonly DirectoryGame[]): DirectoryGame[] =>
  wanted.filter(({ chainId, game_id }) => !games.some((game) => game.chainId === chainId && game.game_id === game_id));

const keepGamesUntilSettled = async (
  client: QueryClient,
  before: ShardDirectory | undefined,
  now: ShardDirectory,
): Promise<ShardDirectory> => {
  const left = gamesMissingFrom(now.games, before?.games ?? []);
  if (left.length === 0) return now;
  await client.invalidateQueries({ queryKey: HISTORY_QUERY_KEY });
  const settled = await client.fetchQuery(EVERY_SETTLED_GAME).catch(() => []);
  return { ...now, games: [...now.games, ...gamesMissingFrom(settled, left)] };
};

export const useDirectory = () => {
  const opening = useStandingPlace(({ wanted, opened }) => wanted !== null && !opened);
  const identity = useIdentitySession();
  const client = useQueryClient();
  const realmsId = identity.status === "signed-in" ? identity.session.user.realmsId : null;
  const queryKey = [...DIRECTORY_QUERY_KEY, realmsId];
  return useQuery({
    queryKey,
    queryFn: async () => {
      const player = realmsId ? realmsPlayerOf(realmsId, await client.fetchQuery(GUARDIAN_QUERY)) : null;
      return keepGamesUntilSettled(
        client,
        client.getQueryData<ShardDirectory>(queryKey),
        await fetchDirectories(player),
      );
    },
    enabled: identity.status !== "loading",
    staleTime: opening ? Infinity : DIRECTORY_POLL_MS,
    refetchInterval: (query) => {
      if (isCatchingUp(query.state.data)) return DIRECTORY_CATCH_UP_MS;
      return opening ? false : DIRECTORY_POLL_MS;
    },
  });
};

/**
 * The first few settled games, as a short list shows them (the latest result, a player's recent matches). `enabled`
 * holds the read until the player it is for is known, so a list of their own never shows everyone's.
 */
export const useRecentResults = (
  limit: number,
  player: string | null = null,
  enabled = true,
  mode: DirectoryGame["mode"] | null = null,
) =>
  useQuery({
    queryKey: [...HISTORY_QUERY_KEY, "recent", limit, player, mode],
    queryFn: () => fetchDirectoryHistory({ limit, player, mode }),
    enabled,
    staleTime: 30_000,
  });

const isOnChain = (game: DirectoryGame): boolean => !isSeasonOne(gameRefOf(game));

const useSeasonOneRow = () => {
  const identity = useIdentitySession();
  const realmsId = identity.status === "signed-in" ? identity.session.user.realmsId : null;
  const players = useQuery({ ...seasonOnePlayersQuery(realmsId), enabled: realmsId !== null });
  const reading =
    identity.status === "loading" || (realmsId !== null && players.isPending && players.errorUpdateCount === 0);
  return { row: players.data?.own ?? null, reading };
};

export const useSeasonOne = (): DirectoryGame => {
  const { row } = useSeasonOneRow();
  return useMemo(() => seasonOneOf(row), [row]);
};

export const useOwnSeasonOne = (): DirectoryGame | undefined => {
  const { row, reading } = useSeasonOneRow();
  return useMemo(() => (reading ? undefined : seasonOneOf(row)), [row, reading]);
};

/** Every settled game on the shards we list, newest first, followed to its last page: where a season that ended lives. */
export const useSettledGames = () => {
  const identity = useIdentitySession();
  const client = useQueryClient();
  const realmsId = identity.status === "signed-in" ? identity.session.user.realmsId : null;
  const everyone = useQuery(EVERY_SETTLED_GAME);
  const own = useQuery({
    queryKey: [...HISTORY_QUERY_KEY, "own", realmsId],
    queryFn: async () => readHistory(realmsPlayerOf(realmsId!, await client.fetchQuery(GUARDIAN_QUERY))),
    enabled: realmsId !== null,
    staleTime: 60_000,
  });
  const seasonOne = useSeasonOne();
  const data = useMemo(
    () => everyone.data && [seasonOne, ...withOwnEntries(everyone.data, own.data ?? []).filter(isOnChain)],
    [everyone.data, own.data, seasonOne],
  );
  return { ...everyone, data, isOwnRead: own.data !== undefined };
};

const HISTORY_PAGE = 100;

const readHistory = async (player: string | null) => {
  const games: Awaited<ReturnType<typeof fetchDirectoryHistory>>["games"] = [];
  let cursor: string | null = null;
  do {
    const page = await fetchDirectoryHistory({ limit: HISTORY_PAGE, cursor, player });
    if (page.failures.length > 0) throw new Error("The finished games could not be read");
    games.push(...page.games);
    cursor = page.next ?? null;
  } while (cursor !== null);
  return games;
};

export const fetchGamesOf = async (player: string): Promise<DirectoryGame[]> => {
  const [{ games }, settled] = await Promise.all([fetchDirectories(player), readHistory(player)]);
  return [...games, ...gamesMissingFrom(games, settled)].filter(isOnChain);
};

const EVERY_SETTLED_GAME = {
  queryKey: [...HISTORY_QUERY_KEY, "all"],
  queryFn: () => readHistory(null),
  staleTime: 60_000,
};

const withOwnEntries = (everyone: readonly DirectoryGame[], own: readonly DirectoryGame[]): DirectoryGame[] =>
  everyone.map((game) => own.find((each) => each.chainId === game.chainId && each.game_id === game.game_id) ?? game);

const isAspectOnlyLeaderboard = (error: unknown): boolean =>
  error instanceof HeraldHttpError && error.status === 404 && error.code === "season_one_ranks_aspects";

const SEASON_MODELS = ["CurrentSeason"];

const blitzSeasonOf = (snapshot: HeraldGameSnapshot): number | null => {
  const rows = snapshot.models.find(({ model }) => model === "CurrentSeason")?.rows ?? [];
  const blitz = rows.find(({ value }) => Number(value.family) === GAME_FAMILIES.blitz);
  return blitz ? Number(blitz.value.season_game_id) : null;
};

export const useCurrentSeason = (ref: GameRef | null): number | null =>
  useQuery({
    queryKey: ["shell", "current-season", ref?.chainId, ref?.gameId],
    queryFn: ref
      ? async () =>
          blitzSeasonOf(
            await readGameRows((await requireOpenShard(ref.chainId)).url, { id: ref.gameId, models: SEASON_MODELS }),
          )
      : skipToken,
    staleTime: 60_000,
  }).data ?? null;

const leaderboardRefOf = (game: GameRef | DirectoryGame | null): GameRef | null => {
  if (game === null || !("game_id" in game)) return game;
  return game.mode !== "frontier" || isAspectSeason(game) ? null : gameRefOf(game);
};

const leaderboardQueryOptions = (game: GameRef | DirectoryGame | null) => {
  const ref = leaderboardRefOf(game);
  const archived = ref ? archivedSeason(ref)?.board : undefined;
  return {
    queryKey: ["shell", "leaderboard", ref?.chainId, ref?.gameId],
    queryFn: async () => {
      try {
        return await readHerald((await requireOpenShard(ref!.chainId)).url, "leaderboard", { id: ref!.gameId });
      } catch (error) {
        if (isAspectOnlyLeaderboard(error)) return null;
        throw error;
      }
    },
    initialData: archived,
    enabled: ref !== null && archived === undefined && !isSeasonOne(ref),
    refetchInterval: 30_000,
  };
};

export const useLeaderboard = (game: GameRef | DirectoryGame | null) => useQuery(leaderboardQueryOptions(game));

export const useLeaderboards = (games: readonly DirectoryGame[]) =>
  useQueries({ queries: games.map(leaderboardQueryOptions) });

const savedAspectRoster = (ref: GameRef, aspect: AspectId): HeraldAspectRoster => {
  const members = seasonOneRoster(aspect);
  return { game_id: String(ref.gameId), aspect, total: members.length, offset: 0, limit: members.length, members };
};

export const fetchWholeAspectRoster = async (ref: GameRef, aspect: AspectId): Promise<HeraldAspectRoster> => {
  if (isSeasonOne(ref)) return savedAspectRoster(ref, aspect);
  const shard = await requireOpenShard(ref.chainId);
  const pageFrom = (offset: number) =>
    readHerald(shard.url, "aspectMembers", { id: ref.gameId, aspect_id: aspect, offset, limit: ROSTER_PAGE_LIMIT });
  const first = await pageFrom(0);
  const members = [...first.members];
  while (members.length < first.total) {
    const page = await pageFrom(members.length);
    if (page.members.length === 0) break;
    members.push(...page.members);
  }
  return { ...first, offset: 0, limit: members.length, members };
};

const aspectRosterQueryOptions = (ref: GameRef, aspect: AspectId) => ({
  queryKey: ["shell", "aspect-roster", ref.chainId, ref.gameId, aspect] as const,
  queryFn: () => fetchWholeAspectRoster(ref, aspect),
  refetchInterval: 30_000,
});

export const useAllAspectRosters = (ref: GameRef | null) =>
  useQueries({
    queries: ref ? aspects.map(({ id }) => aspectRosterQueryOptions(ref, id)) : [],
  });
