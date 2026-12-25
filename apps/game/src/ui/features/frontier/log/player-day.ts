import { useStoryEvents } from "@/hooks/store/use-story-events-store";
import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { DAILY_QUEST_MODELS, readDailyQuest } from "@bibliothecadao/eternum";
import { safeInteger, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";
import type { QuestId } from "@bibliothecadao/types";
import { useCallback, useMemo } from "react";

import type { DayTotals } from "./day-totals";
import { ownStoriesOfDay, type Paid, totalToday } from "./today-totals";

/** Herald's largest page of one player's stories: several days of play. */
const OWN_STORIES = 500;

type DayBounds = { start: number; end: number };

/** A day the player's history cannot give: each total a dash, never a zero. */
const UNKNOWN: DayTotals = {
  reveals: undefined,
  cleared: undefined,
  essence: undefined,
  labor: undefined,
};

/**
 * How much of a day the player's history gives: still being read, the read failed, the read stops after the day began
 * (it keeps only the newest stories), or the whole day.
 */
export type DayHistory = "waiting" | "failed" | "short" | "whole";

/**
 * One player's day, from the one read of their own stories in Herald's history: the day's stories in order, how much
 * of the day the read gives, the day's totals when it gives the whole day (otherwise each total is unknown rather than
 * a part of it), and whether the player has played on since the day ended. Today and the day-done card both read it,
 * so they agree. (The card once counted the game's newest stories instead, which an hour of everyone's play fills: on
 * prod it showed the leading player 1 reveal for 35.) The read keeps the newest stories, so it always holds the ones
 * after the day; a story is its sender's, so one of the player's own there is an act of theirs, from any device.
 */
export const usePlayerDay = (
  player: string | null,
  day: DayBounds | null,
  ownRealm: NativeRows["Structure"] | null,
) => {
  const owner = player === null ? undefined : `0x${BigInt(player).toString(16)}`;
  const stories = useStoryEvents(OWN_STORIES, undefined, owner);
  const history = dayHistory(stories, day);
  const { data, refetch } = stories;
  const start = day?.start;
  const end = day?.end;
  const quest = useDayQuest(ownRealm, start);
  return useMemo(() => {
    const span = start !== undefined && end !== undefined ? { startMs: start * 1_000, endMs: end * 1_000 } : null;
    return {
      stories: player && span ? ownStoriesOfDay(data, player, span) : [],
      history,
      questDone: quest?.done ?? null,
      totals: player && span && quest && history === "whole" ? totalToday(data, player, span, quest.paid) : UNKNOWN,
      playedOn:
        player && span ? ownStoriesOfDay(data, player, { startMs: span.endMs, endMs: Infinity }).length > 0 : false,
      retry: () => void refetch(),
    };
  }, [data, refetch, player, start, end, history, quest]);
};

interface DayQuest {
  done: QuestId | null;
  paid: Paid;
}

const NO_QUEST: DayQuest = { done: null, paid: { essence: 0n, labor: 0n } };

const useDayQuest = (realm: NativeRows["Structure"] | null, dayStart: number | undefined): DayQuest | undefined =>
  useNativeSelection(
    DAILY_QUEST_MODELS,
    useCallback(
      (store: NativeFactStore) => (realm && dayStart !== undefined ? readDayQuest(store, realm, dayStart) : NO_QUEST),
      [realm, dayStart],
    ),
  );

const readDayQuest = (
  store: NativeFactStore,
  realm: NativeRows["Structure"],
  dayStart: number,
): DayQuest | undefined => {
  const quest = readDailyQuest(store, realm.game_id, safeInteger(realm.entity_id), dayStart);
  if (!quest) return NO_QUEST;
  const reading = quest.reading.known;
  if (!reading) return undefined;
  const { receipt } = reading;
  return {
    done: reading.state === "running" ? null : reading.quest.id,
    paid: receipt ? { essence: receipt.essence, labor: receipt.amount } : NO_QUEST.paid,
  };
};

/**
 * When the player acted, in unix seconds: each of their own stories in the same one read of their history
 * (usePlayerDay's), newest first; none while it is being read.
 */
export const useOwnActs = (player: string | null): number[] => {
  const owner = player === null ? undefined : `0x${BigInt(player).toString(16)}`;
  const { data } = useStoryEvents(OWN_STORIES, undefined, owner);
  return useMemo(
    () =>
      player
        ? ownStoriesOfDay(data, player, { startMs: 0, endMs: Infinity }).map(({ timestampMs }) =>
            Math.floor(timestampMs / 1_000),
          )
        : [],
    [data, player],
  );
};

const dayHistory = (
  read: { isPending: boolean; isError: boolean; holdsSince: number | undefined },
  day: DayBounds | null,
): DayHistory => {
  if (read.isPending) return "waiting";
  if (read.isError || read.holdsSince === undefined) return "failed";
  return day && read.holdsSince > day.start ? "short" : "whole";
};
