import type { NativeFactStore, NativeModelName, NativeRows, ReadKeys } from "@bibliothecadao/eternum/game-client";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { useGame, useOptionalGame } from "@/hooks/context/game-context";

const NOOP_SUBSCRIBE = () => () => {};

const subscribeNativeModels = (
  store: NativeFactStore | null,
  models: readonly NativeModelName[],
  changed: () => void,
) => {
  if (!store) return NOOP_SUBSCRIBE();
  return store.subscribe((changes) => {
    if (changes.length === 0 || changes.some((change) => models.includes(change.model))) changed();
  });
};

export const useNativeRevision = (models: readonly NativeModelName[]): number => {
  const {
    setup: { store },
  } = useGame();
  const subscribe = useCallback(
    (changed: () => void) => subscribeNativeModels(store, models, changed),
    [store, models],
  );
  return useSyncExternalStore(subscribe, store.getRevision, store.getRevision);
};

export const useOptionalNativeSelection = <T>(
  models: readonly NativeModelName[],
  select: (store: NativeFactStore) => T,
  fallback: T,
  enabled = true,
): T => {
  const game = useOptionalGame();
  const store = enabled ? (game?.store ?? null) : null;
  const subscribe = useCallback(
    (changed: () => void) => subscribeNativeModels(store, models, changed),
    [store, models],
  );
  const read = () => (store ? select(store) : fallback);
  return useSyncExternalStore(subscribe, read, read);
};

/**
 * The native store as of its revision: a new value whenever that revision moves, so a memo that reads `facts.store`
 * lists `facts` and reads again. The store itself is one mutable object that never tells a memo it changed.
 */
export type NativeFacts = { readonly store: NativeFactStore; readonly revision: number };

const useFactsAt = (store: NativeFactStore, revision: number): NativeFacts =>
  useMemo(() => ({ store, revision }), [store, revision]);

/** The native store, again each time one of `models` changes: what a memo over native facts reads from. */
export const useNativeFacts = (models: readonly NativeModelName[]): NativeFacts => {
  const {
    setup: { store },
  } = useGame();
  return useFactsAt(store, useNativeRevision(models));
};

export const useNativeRow = <M extends NativeModelName>(
  model: M,
  keys: ReadKeys<M> | undefined,
): NativeRows[M] | undefined => {
  const {
    setup: { store },
  } = useGame();
  const subscribe = useCallback(
    (changed: () => void) =>
      store.subscribe((changes) => {
        if (changes.some((change) => change.model === model)) changed();
      }),
    [store, model],
  );
  const read = () => (keys ? store.get(model, keys) : undefined);
  return useSyncExternalStore(subscribe, read, read);
};
