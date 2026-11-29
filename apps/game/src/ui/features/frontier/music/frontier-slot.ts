import type { MapLayer } from "@bibliothecadao/types";
import { FRONTIER_MAP_SLOTS, type FrontierSlot, PLAYLISTS } from "@/audio/config/playlists";
import type { DayEndPhase } from "@/hooks/store/use-day-end-store";

export interface FrontierMoment {
  onMap: boolean;
  layer: MapLayer | null;
  day: number | undefined;
  shareLeft: number | undefined;
  lastHour: boolean;
  baneActive: boolean;
  questDone: boolean | null;
  phase: DayEndPhase;
}

const ROLLOVER_PHASES: ReadonlySet<DayEndPhase> = new Set(["summary", "nightfall", "black"]);

export const FRONTIER_STINGERS = {
  questDone: "ui.levelup",
  baneBroken: "combat.victory",
  lastHour: "event.gong",
  newDay: "event.blitz_gong",
} as const;

const realmTimeSlot = (shareLeft: number | undefined): FrontierSlot => {
  if (shareLeft === undefined || shareLeft > 2 / 3) return "frontier.realm.morning";
  return shareLeft > 1 / 3 ? "frontier.realm.day" : "frontier.realm.evening";
};

const LAYER_BELOW_SURFACE: MapLayer = 1;

const mapSlot = ({ layer, lastHour }: FrontierMoment): FrontierSlot => {
  if (layer === null) return FRONTIER_MAP_SLOTS[LAYER_BELOW_SURFACE];
  return layer === 0 && lastHour ? "frontier.surface.last-hour" : FRONTIER_MAP_SLOTS[layer];
};

const realmSlot = ({ lastHour, baneActive, shareLeft }: FrontierMoment): FrontierSlot => {
  if (lastHour) return "frontier.realm.last-hour";
  return baneActive ? "frontier.realm.bane" : realmTimeSlot(shareLeft);
};

export const frontierSlot = (moment: FrontierMoment): FrontierSlot => {
  if (ROLLOVER_PHASES.has(moment.phase)) return "frontier.rollover";
  return moment.onMap ? mapSlot(moment) : realmSlot(moment);
};

export const frontierScreen = (slot: FrontierSlot) => {
  const { place } = PLAYLISTS[slot];
  return place === "realm" || place === "rollover" ? place : "map";
};

const isSameKnownDay = (before: FrontierMoment, after: FrontierMoment) =>
  before.day !== undefined && before.day === after.day;

const hasQuestFinished = (before: FrontierMoment, after: FrontierMoment) =>
  isSameKnownDay(before, after) && before.questDone === false && after.questDone === true;

const hasBaneBroken = (before: FrontierMoment, after: FrontierMoment) =>
  isSameKnownDay(before, after) && before.baneActive && !after.baneActive && after.phase === "day";

const hasLastHourBegun = (before: FrontierMoment, after: FrontierMoment) =>
  isSameKnownDay(before, after) && !before.lastHour && after.lastHour;

const hasDawned = (before: FrontierMoment, after: FrontierMoment) => before.phase !== "dawn" && after.phase === "dawn";

export const stingersBetween = (before: FrontierMoment, after: FrontierMoment): string[] => {
  const stingers: string[] = [];
  if (hasQuestFinished(before, after)) stingers.push(FRONTIER_STINGERS.questDone);
  if (hasBaneBroken(before, after)) stingers.push(FRONTIER_STINGERS.baneBroken);
  if (hasLastHourBegun(before, after)) stingers.push(FRONTIER_STINGERS.lastHour);
  if (hasDawned(before, after)) stingers.push(FRONTIER_STINGERS.newDay);
  return stingers;
};
