import { useNativeFacts, useOptionalNativeSelection } from "@/hooks/helpers/use-native-facts";
import { appQueryClient } from "@/runtime/query-client";
import { fetchHeraldAspectRoster, requireShard } from "@bibliothecadao/eternum/game-client";
import { useQuery } from "@tanstack/react-query";
import type { PlayerNameReading } from "@/hooks/use-player-profile";
import { configManager } from "@bibliothecadao/eternum";
import type { NativeFactStore, NativeModelName } from "@bibliothecadao/eternum/game-client";
import { type AspectId, aspects, catalogAspectId } from "@bibliothecadao/types";
import { useMemo } from "react";

const ASPECT_MODELS: readonly NativeModelName[] = ["HomeAspect", "Structure"];
const RACE_MODELS: readonly NativeModelName[] = ["RaceRules"];
const NO_SERVED_ASPECTS: ReadonlyMap<bigint, AspectId> = new Map();
const aspectCache = new WeakMap<
  NativeFactStore,
  { gameId: number; revision: number; byPlayer: ReadonlyMap<bigint, AspectId> }
>();

export const parseFeltAddress = (address: string | bigint | null | undefined): bigint | null => {
  if (typeof address === "bigint") return address === 0n ? null : address;
  if (typeof address !== "string") return null;
  const trimmed = address.trim();
  if (!trimmed) return null;
  try {
    const felt = BigInt(trimmed);
    return felt === 0n ? null : felt;
  } catch {
    return null;
  }
};

export const readHomeAspect = (
  store: NativeFactStore,
  gameId: number,
  home: number | bigint | null | undefined,
): AspectId | null => {
  if (home === null || home === undefined) return null;
  const id = typeof home === "bigint" ? home : Number.isInteger(home) && home >= 0 ? BigInt(home) : null;
  if (id === null) return null;
  const row = store.get("HomeAspect", { game_id: gameId, home: id });
  return row ? catalogAspectId(row.aspect) : null;
};

export const readPlayerAspects = (store: NativeFactStore, gameId: number): ReadonlyMap<bigint, AspectId> => {
  const byPlayer = new Map<bigint, AspectId>();
  for (const membership of store.inGame("HomeAspect", gameId)) {
    const aspect = catalogAspectId(membership.aspect);
    const structure = store.get("Structure", { game_id: gameId, entity_id: membership.home });
    if (structure && structure.owner !== 0n) {
      byPlayer.set(structure.owner, aspect);
    }
  }
  return byPlayer;
};

const readCachedPlayerAspects = (
  store: NativeFactStore,
  gameId: number,
  revision: number,
): ReadonlyMap<bigint, AspectId> => {
  const cached = aspectCache.get(store);
  if (cached && cached.gameId === gameId && cached.revision === revision) return cached.byPlayer;
  const byPlayer = readPlayerAspects(store, gameId);
  aspectCache.set(store, { gameId, revision, byPlayer });
  return byPlayer;
};

export const playerAspectOf = (
  aspects: ReadonlyMap<bigint, AspectId>,
  address: string | bigint | null | undefined,
): AspectId | null => {
  const felt = parseFeltAddress(address);
  return felt === null ? null : (aspects.get(felt) ?? null);
};

const readAspectOwners = async (gameId: number, aspect: AspectId): Promise<string[]> => {
  const shard = requireShard();
  const owners: string[] = [];
  for (let offset = 0; ; ) {
    const page = await fetchHeraldAspectRoster(shard, gameId, aspect, { offset });
    owners.push(...page.members.map((member) => member.owner));
    offset += page.limit;
    if (page.members.length === 0 || offset >= page.total) return owners;
  }
};

const readServedPlayerAspects = async (gameId: number): Promise<ReadonlyMap<bigint, AspectId>> => {
  const byPlayer = new Map<bigint, AspectId>();
  for (const { id } of aspects) {
    for (const owner of await readAspectOwners(gameId, id)) byPlayer.set(BigInt(owner), id);
  }
  return byPlayer;
};

const useServedPlayerAspects = (wanted: boolean): ReadonlyMap<bigint, AspectId> => {
  const gameId = configManager.getActiveGameId();
  const racing = useOptionalNativeSelection(
    RACE_MODELS,
    (store) => store.get("RaceRules", { game_id: gameId }) !== undefined,
    false,
    wanted,
  );
  const served = useQuery(
    {
      queryKey: ["herald-aspect-owners", gameId],
      queryFn: () => readServedPlayerAspects(gameId),
      enabled: racing,
      refetchInterval: 60_000,
    },
    appQueryClient,
  );
  return served.data ?? NO_SERVED_ASPECTS;
};

export const usePlayerAspects = (): ReadonlyMap<bigint, AspectId> => {
  const facts = useNativeFacts(ASPECT_MODELS);
  const served = useServedPlayerAspects(true);
  const gameId = configManager.getActiveGameId();
  return useMemo(
    () => new Map([...served, ...readCachedPlayerAspects(facts.store, gameId, facts.revision)]),
    [facts, served, gameId],
  );
};

export const usePlayerAspect = (
  address: string | bigint | null | undefined,
  explicit?: AspectId | null,
): AspectId | null => {
  const live = useOptionalNativeSelection(
    ASPECT_MODELS,
    (store) =>
      playerAspectOf(readCachedPlayerAspects(store, configManager.getActiveGameId(), store.getRevision()), address),
    null,
    explicit === undefined,
  );
  const served = useServedPlayerAspects(explicit === undefined);
  return explicit !== undefined ? explicit : (live ?? playerAspectOf(served, address));
};

export const playerNamePresentation = (
  reading: PlayerNameReading,
  aspect: AspectId | null,
  you: boolean,
): AspectId | null => (you || reading.state === "named" ? aspect : null);
