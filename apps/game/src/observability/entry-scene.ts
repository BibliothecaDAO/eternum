import { opensRealmFirst } from "@/game-entry/scene-handoff-target";
import { getActiveGameStore } from "@/sync/active-game-client";
import { readActivePlayerStructures } from "@/sync/fact-views";

interface EntrySceneWindow {
  __eternumEntryOpensRealm?: () => boolean | null;
}

export const installEntrySceneReader = (): void => {
  if (typeof window === "undefined") return;
  (window as typeof window & EntrySceneWindow).__eternumEntryOpensRealm = readEntryOpensRealm;
};

const readEntryOpensRealm = (): boolean | null => {
  const store = getActiveGameStore();
  const [first] = readActivePlayerStructures();
  if (!store || !first) return null;
  return opensRealmFirst(store, first) ?? null;
};
