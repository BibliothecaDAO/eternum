import {
  assertReleaseReadable,
  fetchHeraldGameSnapshot,
  NativeFactStore,
  ShardReleaseMismatchError,
} from "@bibliothecadao/eternum/game-client";
import type { NativeRows } from "@bibliothecadao/eternum/game-client";
import { isSharedGameSyncModel, type NativeReleases } from "@bibliothecadao/eternum/game-sync";
import bindings from "../../../contracts/l3/world-native/schema/bindings.json";
import { readHerald } from "./herald-read";

const MANIFEST_TIMEOUT_MS = 10_000;

export type ReleaseCatalogue = NativeReleases;

/** The shard's release catalogue, the one the game client checks a game's pins against. */
export const readReleaseCatalogue = async (shardUrl: string): Promise<ReleaseCatalogue> => {
  const { releases } = await readHerald<{ releases?: ReleaseCatalogue }>(
    shardUrl,
    "/manifest",
    fetch,
    MANIFEST_TIMEOUT_MS,
  );
  if (typeof releases !== "object" || releases === null) throw new Error(`${shardUrl}/manifest names no releases`);
  return releases;
};

/**
 * Throws ShardReleaseMismatchError unless every release from the game's creation to its pin is one this code reads; a
 * game that shows no pin is one it cannot read.
 */
export const assertPinReadable = (
  shardUrl: string,
  pin: NativeRows["GameRelease"] | undefined,
  family: number | undefined,
  catalogue: ReleaseCatalogue,
): void => {
  if (!pin) throw new ShardReleaseMismatchError(shardUrl, "no release pin");
  if (family === undefined) throw new ShardReleaseMismatchError(shardUrl, "no game family");
  assertReleaseReadable(pin, family, catalogue, bindings.schemaIdentity, shardUrl);
};

function readsOf(models: readonly string[], owner: string | undefined): { models: string[]; owner?: string }[] {
  if (owner === undefined) return [{ models: [...models] }];
  return [
    { models: models.filter(isSharedGameSyncModel) },
    { models: models.filter((model) => !isSharedGameSyncModel(model)), owner },
  ];
}

/**
 * One game's confirmed facts for these models, read as the player's scope allows; refused before anything interprets
 * them when the game's releases are not ones this code reads. The catalogue is read once by the caller's pass.
 */
export const readGameFacts = async (
  shardUrl: string,
  gameId: number,
  models: readonly string[],
  now: number,
  scope: { actor: string; owner?: string },
  catalogue: ReleaseCatalogue,
): Promise<NativeFactStore> => {
  const snapshots = await Promise.all(
    readsOf([...models, "GameRelease", "GameRegistry"], scope.owner).map((read) =>
      fetchHeraldGameSnapshot({ url: shardUrl }, gameId, read.models, scope.actor, read.owner),
    ),
  );
  if (snapshots.some((snapshot) => BigInt(snapshot.game_id) !== BigInt(gameId)))
    throw new Error(`Snapshot read another game than ${gameId}`);
  const store = new NativeFactStore();
  store.applyFacts(
    snapshots
      .flatMap((snapshot) => snapshot.models)
      .flatMap(({ model, rows }) => rows.map((row) => ({ model, key: row.key, value: row.value }))),
  );
  assertPinReadable(
    shardUrl,
    store.get("GameRelease", { game_id: gameId }),
    store.get("GameRegistry", { game_id: gameId })?.family,
    catalogue,
  );
  store.setSnapshot({ gameId, actor: scope.actor, complete: true, timestamp: Math.floor(now / 1000) });
  return store;
};
