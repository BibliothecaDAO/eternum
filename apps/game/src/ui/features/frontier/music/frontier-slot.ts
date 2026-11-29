import type { MapLayer } from "@bibliothecadao/types";
import { FRONTIER_MAP_SLOTS, type FrontierSlot, PLAYLISTS } from "@/audio/config/playlists";
import type { SoundId } from "@/audio/config/registry";
import type { DayEndPhase } from "@/hooks/store/use-day-end-store";

export interface FrontierMoment {
  onMap: boolean;
  layer: MapLayer | null;
  day: number | undefined;
  shareLeft: number | undefined;
  lastHour: boolean;
  baneActive: boolean;
  questDone: boolean | null;
  questProgress: number | null;
  phase: DayEndPhase;
  seasonOver: boolean;
}

const ROLLOVER_PHASES: ReadonlySet<DayEndPhase> = new Set(["summary", "nightfall", "black"]);

export const FRONTIER_STINGERS = {
  questProgress: "quest.progress",
  questDone: "ui.levelup",
  baneBroken: "combat.victory",
  lastHour: "event.gong",
  dayEnds: "day.ends",
  daySummary: "day.summary",
  newDay: "day.new",
  baneDay: "bane.begins",
  seasonEnds: "day.ends",
} as const satisfies Record<string, SoundId>;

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
  if (hasEntered("veil", before, after)) stingers.push(FRONTIER_STINGERS.dayEnds);
  if (hasEntered("summary", before, after)) stingers.push(FRONTIER_STINGERS.daySummary);
  if (!before.seasonOver && after.seasonOver) stingers.push(FRONTIER_STINGERS.seasonEnds);
  if (hasEntered("dawn", before, after))
    stingers.push(after.baneActive ? FRONTIER_STINGERS.baneDay : FRONTIER_STINGERS.newDay);
  return stingers;
};
