import { readDeepMap, type NativeFactStore } from "@bibliothecadao/eternum/game-client";

export function deepSitesInLab(store: NativeFactStore, timestamp: number, gameId: number) {
  const map = readDeepMap(store, timestamp, gameId);
  if (!("sites" in map)) throw new Error(`Expected visible Deep sites, got ${map.status}`);
  return map.sites;
}
