import { useEffect, useMemo, useState } from "react";

import { DAY_END_TIMING, type DayEndPhase, useDayEndStore } from "@/hooks/store/use-day-end-store";
import { useGameView } from "@/hooks/use-game-view";
import { useEventReveal } from "@/three/ui/parts/event-stage";
import { FigureRoll } from "@/three/ui/figure-roll";
import { kitOf } from "@/three/ui/ui-kit";
import { column } from "@/three/ui/ui-node";

import { blackAt, type DaySummaryView, dayEndScreen } from "./day-end-screen";

type DarkPhase = Extract<DayEndPhase, "nightfall" | "black" | "dawn">;

const FADE_SECONDS: Record<DarkPhase, number> = {
  nightfall: DAY_END_TIMING.nightfall,
  black: 0,
  dawn: DAY_END_TIMING.dawn,
};

const isDark = (phase: DayEndPhase): phase is DarkPhase => phase in FADE_SECONDS;

const PRESS_AFTER_MS = 500;

const useTakesPress = (isShown: boolean): boolean => {
  const [takesPress, setTakesPress] = useState(false);
  useEffect(() => {
    if (!isShown) return;
    const settled = setTimeout(() => setTakesPress(true), PRESS_AFTER_MS);
    return () => {
      clearTimeout(settled);
      setTakesPress(false);
    };
  }, [isShown]);
  return takesPress;
};

export const DayEnd = ({ summary }: { summary: DaySummaryView | null }) => {
  const { phase, skip } = useDayEndStore();
  const takesPress = useTakesPress(phase === "summary" && summary !== null);
  const roll = useEventReveal(phase === "summary" && summary ? String(summary.endedDay) : "");
  const shown = summary && { ...summary, takesPress, roll };
  useSkipKeys(phase === "veil", skip);
  useGameView("popup", "frontier", (look, page) => column([dayEndScreen(phase, shown, skip, look, page)]), roll);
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
    (look, { width, height }) =>
      kitOf(look).shade(width, height, "whole", () => blackAt(phase, performance.now() - startedAt)),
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
