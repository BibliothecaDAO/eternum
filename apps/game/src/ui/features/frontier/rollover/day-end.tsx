import { useEffect, useMemo, useState } from "react";

import { DAY_END_TIMING, type DayEndPhase, useDayEndStore } from "@/hooks/store/use-day-end-store";
import { useGameView } from "@/hooks/use-game-view";
import { FigureRoll } from "@/three/ui/figure-roll";
import { column, stack } from "@/three/ui/ui-node";

import { blackAt, type DaySummaryView, dayEndScreen } from "./day-end-screen";

type DarkPhase = Extract<DayEndPhase, "nightfall" | "black" | "dawn">;

const FADE_SECONDS: Record<DarkPhase, number> = {
  nightfall: DAY_END_TIMING.nightfall,
  black: 0,
  dawn: DAY_END_TIMING.dawn,
};

const isDark = (phase: DayEndPhase): phase is DarkPhase => phase in FADE_SECONDS;

export const DayEnd = ({ summary }: { summary: DaySummaryView | null }) => {
  const { phase, skip } = useDayEndStore();
  useSkipKeys(phase === "veil", skip);
  useGameView("popup", "frontier", (look, page) => column([dayEndScreen(phase, summary, skip, look, page)]));
  return isDark(phase) ? <BlackOverThePage phase={phase} /> : null;
};

const BlackOverThePage = ({ phase }: { phase: DarkPhase }) => {
  const startedAt = useMemo(() => ({ phase, at: performance.now() }), [phase]).at;
  const [roll] = useState(() => new FigureRoll(() => false));
  useEffect(() => {
    roll.play("black", startedAt, FADE_SECONDS[phase] * 1_000);
  }, [roll, phase, startedAt]);
  useGameView(
    "tip",
    "frontier",
    ({ tone }, { width, height }) =>
      stack([column([], { width, height, paint: { fill: tone.night } })], {
        width,
        height,
        untouched: true,
        silent: true,
        view: () => ({ x: 0, y: 0, scale: 1, strength: blackAt(phase, performance.now() - startedAt) }),
      }),
    roll,
  );
  return null;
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
