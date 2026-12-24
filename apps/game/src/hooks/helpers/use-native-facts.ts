import type { NativeFactStore, NativeModelName, NativeRows, ReadKeys } from "@bibliothecadao/eternum/game-client";
import { useCallback, useMemo, useRef, useSyncExternalStore } from "react";
import { sameValue } from "@/hooks/use-kept";
import { useGame, useOptionalGame } from "@/hooks/context/game-context";
import { readOnTicks } from "./tick-readers";
import { useBlockTimestampStore } from "@/hooks/store/use-block-timestamp-store";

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

export type ChainTick = { readonly defaultTick: number; readonly blockTimestamp: number };

type KeptSelection<T> = { value: T; revision: number; tick: ChainTick | null; read: (tick: ChainTick) => T };

const NO_TICK: ChainTick = { defaultTick: 0, blockTimestamp: 0 };

const currentTick = (): ChainTick => {
  const { currentDefaultTick, currentBlockTimestamp } = useBlockTimestampStore.getState();
  return { defaultTick: currentDefaultTick, blockTimestamp: currentBlockTimestamp };
};

const sameTick = (a: ChainTick | null, b: ChainTick | null) =>
  a === b || (a !== null && b !== null && a.defaultTick === b.defaultTick && a.blockTimestamp === b.blockTimestamp);

const useKeptSelection = <T>(
  store: NativeFactStore | null,
  models: readonly NativeModelName[],
  read: (tick: ChainTick) => T,
  ticking = false,
): T => {
  const kept = useRef<KeptSelection<T> | null>(null);
  const subscribe = useCallback(
    (changed: () => void) => {
      const stopFacts = subscribeNativeModels(store, models, changed);
      const stopTick = ticking ? readOnTicks(changed) : undefined;
      return () => {
        stopFacts();
        stopTick?.();
      };
    },
    [store, models, ticking],
  );
  const snapshot = () => {
    const revision = store?.getRevision() ?? 0;
    const tick = ticking ? currentTick() : null;
    const last = kept.current;
    if (last && last.revision === revision && sameTick(last.tick, tick) && last.read === read) return last.value;
    const next = read(tick ?? NO_TICK);
    kept.current = { value: last && sameValue(last.value, next) ? last.value : next, revision, tick, read };
    return kept.current.value;
  };
  return useSyncExternalStore(subscribe, snapshot, snapshot);
};

export const useNativeSelection = <T>(models: readonly NativeModelName[], select: (store: NativeFactStore) => T): T => {
  const {
    setup: { store },
  } = useGame();
  const read = useCallback(() => select(store), [select, store]);
  return useKeptSelection(store, models, read);
};

export const useTickSelection = <T>(
  models: readonly NativeModelName[],
  select: (store: NativeFactStore, tick: ChainTick) => T,
): T => {
  const {
    setup: { store },
  } = useGame();
  const read = useCallback((tick: ChainTick) => select(store, tick), [select, store]);
  return useKeptSelection(store, models, read, true);
};

export const useOptionalNativeSelection = <T>(
  models: readonly NativeModelName[],
  select: (store: NativeFactStore) => T,
  fallback: T,
  enabled = true,
): T => {
  const game = useOptionalGame();
  const store = enabled ? (game?.store ?? null) : null;
  const read = useCallback(() => (store ? select(store) : fallback), [select, store, fallback]);
  return useKeptSelection(store, models, read);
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
