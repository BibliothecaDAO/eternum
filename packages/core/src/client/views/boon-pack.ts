import { dayOf } from "../../utils/days";
import type { NativeFactStore } from "../native-fact-store";
import { readBoonDay } from "./boons";
import { seasonCalendar } from "./season-calendar";

export const BOON_PACK_MODELS = ["SliceRules", "GameRegistry", "HomeAspect", "BoonDay"] as const;

export const readBoonPackDay = (
  store: NativeFactStore,
  gameId: number,
  home: bigint,
  timestamp: number,
): number | null => {
  const today = dayOf(seasonCalendar(store, gameId), timestamp);
  if (!today) return null;
  const { aspect } = store.require("HomeAspect", { game_id: gameId, home });
  const read = readBoonDay(store, gameId, aspect, today.index);
  if (!read.known) throw new Error(read.unknown);
  return read.known.day.boon === null ? null : today.index;
};
