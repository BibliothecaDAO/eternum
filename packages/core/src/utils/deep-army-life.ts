import type { NativeFactStore } from "../client/native-fact-store";
import type { NativeRows } from "../../../../contracts/l3/world-native/schema/client.gen";
import { mapDay } from "./days";
import { armyDeepPoisonBreakdown, currentArmy, type DeepPoisonBreakdown } from "./deep";
import { readExpeditionRules } from "./expeditions";

export interface DeepArmyLife {
  lossPerTick: bigint;
  ticksToEmpty: number;
  ticksInDay: number;
  ticksLeft: number;
  secondsLeft: number;
  tickSeconds: number;
  breakdown?: DeepPoisonBreakdown;
}

export function deepArmyLife(store: NativeFactStore, army: NativeRows["ExplorerTroops"], now: number): DeepArmyLife {
  const breakdown = armyDeepPoisonBreakdown(store, army, now);
  const life = deepTroopsLife(
    store,
    army.game_id,
    army.troops.count,
    breakdown.afterVitriolPerTick,
    now,
    breakdown.antidoteRank > 0
      ? {
          reducedLoss: breakdown.lossPerTick,
          expiresAt: breakdown.antidoteExpiresAt,
        }
      : undefined,
  );
  return { ...life, lossPerTick: breakdown.lossPerTick, breakdown };
}

export function deepTroopsLife(
  store: NativeFactStore,
  game_id: number,
  troops: bigint,
  lossPerTick: bigint,
  now: number,
  antidote?: { reducedLoss: bigint; expiresAt: number },
): DeepArmyLife {
  const interval = Number(store.require("SliceRules", { game_id }).tick_config.armies_tick_in_seconds);
  const calendar = readExpeditionRules(store, game_id);
  if (!calendar) throw new Error("Deep guards require expedition days");
  const day = mapDay(calendar, now);
  if (!day) throw new Error("Deep site is outside its season");
  const currentTick = Math.floor(now / interval);
  const covered = antidote ? Math.max(0, Math.floor(antidote.expiresAt / interval) - currentTick) : 0;
  const coveredLoss = antidote?.reducedLoss ?? lossPerTick;
  const coveredTotal = BigInt(covered) * coveredLoss;
  const ticksToEmpty =
    troops <= coveredTotal
      ? ticksAtLoss(troops, coveredLoss)
      : covered + ticksAtLoss(troops - coveredTotal, lossPerTick);
  const ticksInDay = Math.max(0, Math.floor(day.end / interval) - currentTick);
  const emptiesAt = (currentTick + ticksToEmpty) * interval;
  return {
    lossPerTick,
    ticksToEmpty,
    ticksInDay,
    ticksLeft: Math.min(ticksToEmpty, ticksInDay),
    secondsLeft: Math.max(0, Math.min(day.end, emptiesAt) - now),
    tickSeconds: interval,
  };
}

function ticksAtLoss(troops: bigint, lossPerTick: bigint): number {
  if (troops === 0n) return 0;
  if (lossPerTick === 0n) return Infinity;
  return Number((troops + lossPerTick - 1n) / lossPerTick);
}

export function armyDrain(
  store: NativeFactStore,
  army: NativeRows["ExplorerTroops"],
  now: number,
): DeepArmyLife | undefined {
  const key = { game_id: army.game_id, explorer_id: army.explorer_id };
  if (!store.get("DeepArmy", key)) return undefined;
  return deepArmyLife(store, currentArmy(store, army, now), now);
}
