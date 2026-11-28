import { readDeepMap, type NativeFactStore } from "@bibliothecadao/eternum/game-client";

export function readDeepOrderBlock(store: NativeFactStore, game_id: number, now: number) {
  const map = readDeepMap(store, now, game_id);
  if (map.status === "syncing") return "syncing" as const;
  if (map.status === "unopened" || map.status === "settling") return "settling" as const;
  if (map.status !== "ready") return undefined;
  const paid = store.require("DeepTick", { game_id }).paid_tick;
  const interval = Number(store.require("SliceRules", { game_id }).tick_config.armies_tick_in_seconds);
  return paid < BigInt(Math.floor(now / interval)) ? ("catchingUp" as const) : undefined;
}
