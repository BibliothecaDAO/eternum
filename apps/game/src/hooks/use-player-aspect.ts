import { useNativeFacts, useOptionalNativeSelection } from "@/hooks/helpers/use-native-facts";
import type { PlayerNameReading } from "@/hooks/use-player-profile";
import { configManager } from "@bibliothecadao/eternum";
import type { NativeFactStore, NativeModelName } from "@bibliothecadao/eternum/game-client";
import { type AspectId, catalogAspectId } from "@bibliothecadao/types";
import { useMemo } from "react";

const ASPECT_MODELS: readonly NativeModelName[] = ["HomeAspect", "Structure"];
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

export const usePlayerAspects = (): ReadonlyMap<bigint, AspectId> => {
  const facts = useNativeFacts(ASPECT_MODELS);
  const gameId = configManager.getActiveGameId();
  return useMemo(() => readCachedPlayerAspects(facts.store, gameId, facts.revision), [facts, gameId]);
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
  return explicit !== undefined ? explicit : live;
};

export const playerNamePresentation = (
  reading: PlayerNameReading,
  aspect: AspectId | null,
  you: boolean,
): { aspect: AspectId | null; muted: boolean } => {
  const shown = you || reading.state === "named";
  const shownAspect = shown ? aspect : null;
  const muted = !you && shownAspect === null && !(reading.state === "named" && reading.claimed);
  return { aspect: shownAspect, muted };
};
