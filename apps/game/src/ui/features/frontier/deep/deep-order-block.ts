import { readDeepMap, type NativeFactStore } from "@bibliothecadao/eternum/game-client";

export function readDeepOrderBlock(store: NativeFactStore, game_id: number, now: number) {
  const map = readDeepMap(store, now, game_id);
  if (map.status === "syncing") return "syncing" as const;
  if (map.status === "unopened" || map.status === "settling") return "settling" as const;
}
