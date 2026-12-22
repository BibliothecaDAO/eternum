import type { MapLayer } from "@bibliothecadao/types";
import { FRONTIER_POOL_KEYS, FRONTIER_POOLS, type FrontierArea, type FrontierPoolKey } from "@/audio/config/playlists";
import type { SoundId } from "@/audio/config/registry";
import type { DayEndPhase } from "@/hooks/store/use-day-end-store";
import type { DayHour } from "../hud/day-clock";

import type { FrontierSoundPhase } from "@/audio/types";

export interface FrontierMoment {
  onMap: boolean;
  layer: MapLayer | null;
  day: number | undefined;
  hour: DayHour | null;
  baneActive: boolean;
  questDone: boolean | null;
  questProgress: number | null;
  phase: DayEndPhase;
  sound: FrontierSoundPhase;
}

export const FRONTIER_STINGERS = {
  questProgress: "quest.progress",
  questDone: "ui.levelup",
  baneBroken: "bane.broken",
  lastHour: "event.gong",
  daySummary: "day.summary",
  newDay: "day.new",
  baneDay: "bane.begins",
} as const satisfies Record<string, SoundId>;

const FRONTIER_MAP_AREAS = {
  0: "surface",
  1: "veil",
  2: "hollow",
  3: "deep",
} as const satisfies Record<MapLayer, FrontierArea>;

const LAYER_BELOW_SURFACE: MapLayer = 1;

/** The Realm board, or the map layer in view: the one below the Surface while a spire looks down. */
export const frontierArea = ({ onMap, layer }: FrontierMoment): FrontierArea =>
  onMap ? FRONTIER_MAP_AREAS[layer ?? LAYER_BELOW_SURFACE] : "realm";

const DEPTH = { realm: 0, surface: 0, veil: 1, hollow: 2, deep: 3 } satisfies Record<FrontierArea, number>;

export const layerSound = (before: FrontierMoment, after: FrontierMoment) => {
  const change = DEPTH[frontierArea(after)] - DEPTH[frontierArea(before)];
  return change === 0 ? null : change > 0 ? "map.layer.down" : "map.layer.up";
};

const playsIn = (key: FrontierPoolKey, area: FrontierArea, hour: DayHour | undefined) =>
  FRONTIER_POOLS[key].areas.includes(area) && FRONTIER_POOLS[key].hour === hour;

/** The pool that plays in an area at an hour; one that plays on from another's rotation stands in for it there. */
const poolAt = (area: FrontierArea, hour: DayHour | undefined): FrontierPoolKey | undefined => {
  const pools = FRONTIER_POOL_KEYS.filter((key) => playsIn(key, area, hour));
  return pools.find((key) => FRONTIER_POOLS[key].after !== undefined) ?? pools[0];
};

const missingPool = (area: FrontierArea): never => {
  throw new Error(`No Frontier music pool plays in the ${area}`);
};

/** The pool of the area the player is in; in the day's first and last hours, the hour's own pool where it has one. */
export const frontierPool = (moment: FrontierMoment): FrontierPoolKey => {
  const area = frontierArea(moment);
  const hourPool = moment.hour === null ? undefined : poolAt(area, moment.hour);
  return hourPool ?? poolAt(area, undefined) ?? missingPool(area);
};

const isSameKnownDay = (before: FrontierMoment, after: FrontierMoment) =>
  before.day !== undefined && before.day === after.day;

const hasQuestFinished = (before: FrontierMoment, after: FrontierMoment) =>
  isSameKnownDay(before, after) && before.questDone === false && after.questDone === true;

const hasBaneBroken = (before: FrontierMoment, after: FrontierMoment) =>
  isSameKnownDay(before, after) && before.baneActive && !after.baneActive && after.phase === "day";

const hasLastHourBegun = (before: FrontierMoment, after: FrontierMoment) =>
  isSameKnownDay(before, after) && before.hour !== "last" && after.hour === "last";

const hasQuestMoved = (before: FrontierMoment, after: FrontierMoment) =>
  isSameKnownDay(before, after) &&
  after.questDone === false &&
  before.questProgress !== null &&
  after.questProgress !== null &&
  after.questProgress > before.questProgress;

const hasEntered = (phase: DayEndPhase, before: FrontierMoment, after: FrontierMoment) =>
  before.phase !== phase && after.phase === phase;

export const stingersBetween = (before: FrontierMoment, after: FrontierMoment): SoundId[] => {
  const stingers: SoundId[] = [];
  if (hasQuestMoved(before, after)) stingers.push(FRONTIER_STINGERS.questProgress);
  if (hasQuestFinished(before, after)) stingers.push(FRONTIER_STINGERS.questDone);
  if (hasBaneBroken(before, after)) stingers.push(FRONTIER_STINGERS.baneBroken);
  if (hasLastHourBegun(before, after)) stingers.push(FRONTIER_STINGERS.lastHour);
  if (hasEntered("summary", before, after)) stingers.push(FRONTIER_STINGERS.daySummary);
  if (hasEntered("dawn", before, after))
    stingers.push(after.baneActive ? FRONTIER_STINGERS.baneDay : FRONTIER_STINGERS.newDay);
  return stingers;
};
