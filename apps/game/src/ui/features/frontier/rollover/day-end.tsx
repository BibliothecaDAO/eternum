import { useEffect } from "react";

import { DAY_END_TIMING, type DayEndPhase, useDayEndStore } from "@/hooks/store/use-day-end-store";
import { useGameView } from "@/hooks/use-game-view";
import { column } from "@/three/ui/ui-node";

import { type DaySummaryView, dayEndScreen } from "./day-end-screen";

const BLACK: Record<DayEndPhase, { opacity: number; seconds: number }> = {
  day: { opacity: 0, seconds: 0 },
  veil: { opacity: 0, seconds: 0 },
  summary: { opacity: 0, seconds: 0 },
  nightfall: { opacity: 1, seconds: DAY_END_TIMING.nightfall },
  black: { opacity: 1, seconds: 0 },
  dawn: { opacity: 0, seconds: DAY_END_TIMING.dawn },
};

export const DayEnd = ({ summary }: { summary: DaySummaryView | null }) => {
  const { phase, skip } = useDayEndStore();
  useSkipKeys(phase === "veil", skip);
  useGameView("popup", "frontier", (look, page) => column([dayEndScreen(phase, summary, skip, look, page)]));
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
