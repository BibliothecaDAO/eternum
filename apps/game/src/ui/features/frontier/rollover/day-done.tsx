import { useGame } from "@/hooks/context/game-context";
import { useHudLayout } from "@/hooks/helpers/use-compact-hud";
import { useNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { type DaySummary, useDayEndStore } from "@/hooks/store/use-day-end-store";
import { configManager, type readExpeditionRules } from "@bibliothecadao/eternum";
import type { NativeFactStore, NativeRows } from "@bibliothecadao/eternum/game-client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { foundSite } from "../../event-feed/feed-reading";
import { useToldStories } from "../../event-feed/told-stories";
import { GiftReveal } from "../gifts/gift-reveal";
import { useIsMatchInFront } from "@/launcher/use-place-view";
import { useCountGameOpen } from "@/shell/referrals/invite-ask";
import { useClearPlace, useIsStandingPromptOpen } from "@/shell/standing-prompts";
import { endedHomeArmies } from "../frontier-home";
import { dayClock, dayToRecap, endedDay } from "../hud/day-clock";
import { useIsCalmOrWaitedFor, useIsMatchCalm } from "../hud/match-calm";
import { useGloryHeld } from "../log/day-gains";
import { useOwnActs, usePlayerDay } from "../log/player-day";
import { useDayShare } from "./day-share-sheet";
import { DayEnd } from "./day-end";
import type { DaySummaryView } from "./day-end-screen";
import { armiesGone, dayLinesOf, levelReached, plainStoriesOf } from "./day-lines";

type ExpeditionRules = NonNullable<ReturnType<typeof readExpeditionRules>>;

const ARMY_MODELS = ["ExplorerTroops", "TileOccupancy"] as const;

export const DayDone = ({
  rules,
  realm,
  visiting,
  lessonOwed,
}: {
  rules: ExpeditionRules;
  realm: NativeRows["Structure"];
  visiting: boolean;
  lessonOwed: boolean;
}) => {
  const now = useNowSeconds();
  const player = useAccountStore((state) => state.account?.address ?? null);
  const gameId = configManager.getActiveGameId();
  const [seen, markSeen] = useSeenDay(gameId, player);
  const ended = endedDay(rules, now);
  const recap = dayToRecap(rules, now, useOwnActs(player));
  const played = usePlayerDay(player, recap, visiting ? null : realm);
  const {
    setup: { store },
  } = useGame();
  const plain = useMemo(
    () => plainStoriesOf(played.stories, (story) => foundSite(story, store)),
    [played.stories, store],
  );
  const told = useToldStories(
    useMemo(() => plain.map(({ story }) => story), [plain]),
    { toSelf: true },
  );
  const glory = useGloryHeld(realm);
  const openedAt = useOpenedAt(now);
  const { phase, summaryMissed, landReady, begin, continueDay, showSummary } = useDayEndStore();
  const desktop = useHudLayout() === "desktop";
  const { onShare, sheet } = useDayShare(realm, recap?.day, played);
  // A day that ended before this realm was founded is none of its player's: a new realm starts on the day it was made.
  const realmsDay = ended !== null && ended.end > Number(realm.base.created_at);
  const unseen = !visiting && player !== null && ended !== null && realmsDay && (seen === null || seen < ended.day);
  // The recap is owed while this device has gone through no day's end since its day.
  const recapOwed = unseen && recap !== null && (seen === null || seen < recap.day);
  const armiesTellTheDay = recapOwed && ended !== null && recap.day === ended.day;
  const gone = useNativeSelection(
    ARMY_MODELS,
    useCallback(
      (store: NativeFactStore) => (armiesTellTheDay ? armiesGone(endedHomeArmies(store, realm, now)) : null),
      [armiesTellTheDay, realm, now],
    ),
  );

  const summary = ((): DaySummaryView | null => {
    if (!recapOwed || !ended || played.history === "waiting" || played.playedOn) return null;
    const { totals } = played;
    // Only a whole history says the day was not played; one that failed or stops short shows the card with dashes.
    if (played.history === "whole" && gone === null && played.stories.length === 0) return null;
    return {
      endedDay: recap.day,
      newDay: dayClock(rules, now).day,
      gains: { essence: totals.essence, labor: totals.labor, glory },
      history: played.history,
      lines: dayLinesOf(
        plain.map(({ moment }, index) => ({ moment, line: told[index]! })),
        { level: levelReached(played.stories), questDone: played.questDone, gone },
      ),
      onRetry: played.retry,
      onShare,
      onContinue: continueDay,
    };
  })();

  const state: DaySummary = summary ? "shown" : unseen && played.history === "waiting" ? "waiting" : "none";
  useEffect(() => {
    showSummary(state);
  }, [state, showSummary]);
  // A day that ended before this session opened was never seen ending: its end plays over the new land once its
  // summary is known, shown or none. One whose moment went on before its history answered opens its summary then.
  const endedBeforeOpening = ended !== null && openedAt !== null && ended.end <= openedAt;
  const arrived = unseen && endedBeforeOpening && state !== "waiting";
  // An arrival begins once a page: past the black's longest hold the player is back on the map, and the camera's move,
  // still due, lands when the block clock catches up. A page booting again begins it afresh.
  const [begunFor, setBegunFor] = useState<number | null>(null);
  const endedDayNumber = ended?.day ?? null;
  const isCalm = useIsMatchCalm();
  const owed = (arrived && begunFor !== endedDayNumber) || (state === "shown" && summaryMissed);
  const isDue = owed && phase === "day";
  const mayBegin = useIsCalmOrWaitedFor(isDue);
  useEffect(() => {
    if (!isDue || !mayBegin) return;
    setBegunFor(endedDayNumber);
    begin("later");
  }, [isDue, mayBegin, begin, endedDayNumber]);
  // The day's end is gone through once the camera is on the realm's new site with no summary owed. Marked before, a
  // page booting again in the black would keep the old site and never move.
  const goneThrough = unseen && landReady && !summaryMissed ? ended.day : null;
  useEffect(() => {
    if (goneThrough !== null) markSeen(goneThrough);
  }, [goneThrough, markSeen]);

  const isInFront = useIsMatchInFront();
  const clear = isInFront && !visiting && !lessonOwed && phase === "day" && !unseen;
  useCountGameOpen(clear);
  const isGiftOpen = useIsStandingPromptOpen();
  useClearPlace("match", clear && (isCalm || isGiftOpen));
  return (
    <>
      <DayEnd summary={desktop && sheet ? null : summary} />
      {summary && sheet}
      <GiftReveal player={player} waitsForCalm={clear && !isCalm} />
    </>
  );
};

/** The chain time this HUD first read, once the chain clock has a time. */
const useOpenedAt = (now: number): number | null => {
  const opened = useRef<number | null>(null);
  if (opened.current === null && now > 0) opened.current = now;
  return opened.current;
};

/**
 * The last ended day this device has gone through the end of. A convenience in the browser's storage: losing it only
 * plays that day's end again.
 */
const useSeenDay = (gameId: number, player: string | null): [number | null, (day: number) => void] => {
  const key = player ? `frontier.day-done.${gameId}.${player}` : null;
  const [marked, setMarked] = useState<number | null>(null);
  const stored = readSeen(key);
  const seen = marked === null ? stored : Math.max(marked, stored ?? marked);
  const mark = useCallback(
    (day: number) => {
      setMarked(day);
      try {
        if (key) window.localStorage.setItem(key, String(day));
      } catch {
        // Storage refused: the day's end plays again next time, which is harmless.
      }
    },
    [key],
  );
  return [seen, mark];
};

const readSeen = (key: string | null): number | null => {
  try {
    const value = key ? window.localStorage.getItem(key) : null;
    return value === null ? null : Number(value);
  } catch {
    return null;
  }
};
