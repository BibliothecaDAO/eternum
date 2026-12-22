import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { useGame } from "@/hooks/context/game-context";
import type { NativeFacts } from "./use-native-facts";

const factsByStore = new WeakMap<object, Map<number, NativeFacts>>();

export const useGameFacts = (revision: number): NativeFacts => {
  const store = useGame().setup.store as NativeFactStore;
  const byRevision = factsByStore.get(store) ?? new Map<number, NativeFacts>();
  factsByStore.set(store, byRevision);
  const facts = byRevision.get(revision) ?? { store, revision };
  byRevision.set(revision, facts);
  return facts;
};
