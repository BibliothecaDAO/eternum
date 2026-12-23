import { useEffect } from "react";

import { DAY_END_TIMING, type DayEndPhase, useDayEndStore } from "@/hooks/store/use-day-end-store";
import type { ProcessedStoryEvent } from "@/hooks/store/use-story-events-store";
import { useGameView } from "@/hooks/use-game-view";

import { oneStoryPerAction } from "../../event-feed/event-stories";
import { useToldStories } from "../../event-feed/told-stories";
import { type DaySummaryView, dayEndScreen } from "./day-end-screen";

const BLACK: Record<DayEndPhase, { opacity: number; seconds: number }> = {
  day: { opacity: 0, seconds: 0 },
  veil: { opacity: 0, seconds: 0 },
  summary: { opacity: 0, seconds: 0 },
  nightfall: { opacity: 1, seconds: DAY_END_TIMING.nightfall },
  black: { opacity: 1, seconds: 0 },
  dawn: { opacity: 0, seconds: DAY_END_TIMING.dawn },
};

const DAY_LINES = 3;

export type EndedDay = Omit<DaySummaryView, "told"> & { stories: readonly ProcessedStoryEvent[] };

const NO_STORIES: readonly ProcessedStoryEvent[] = [];

export const DayEnd = ({ summary }: { summary: EndedDay | null }) => {
  const { phase, skip } = useDayEndStore();
  const told = useToldStories(summary ? linesOf(summary.stories) : NO_STORIES);
  useSkipKeys(phase === "veil", skip);
  useGameView("popup", "frontier", (look, page) =>
    dayEndScreen(phase, summary && { ...summary, told }, skip, look, page),
  );
  if (phase === "day") return null;
  const { opacity, seconds } = BLACK[phase];
  return (
    <div
      data-day-end-black
      className="pointer-events-none fixed inset-0 z-50 bg-hud-night transition-opacity"
      style={{ opacity, transitionDuration: `${seconds}s` }}
    />
  );
};

const linesOf = (stories: readonly ProcessedStoryEvent[]): ProcessedStoryEvent[] =>
  oneKindEach(oneStoryPerAction(stories).reverse()).slice(0, DAY_LINES);

const oneKindEach = (stories: readonly ProcessedStoryEvent[]): ProcessedStoryEvent[] =>
  stories.filter((story, index) => stories.findIndex((other) => other.story === story.story) === index);

function useSkipKeys(active: boolean, skip: () => void) {
  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== " " && event.key !== "Escape") return;
      event.preventDefault();
      skip();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, skip]);
}
