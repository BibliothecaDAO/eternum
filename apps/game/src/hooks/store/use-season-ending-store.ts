import { create } from "zustand";

export const SEASON_ENDING_TIMING = { still: 1, stillAtMost: 4, ring: 3, clear: 2, lineAlone: 2.5 } as const;

type SeasonEndingPhase = "playing" | "mistHolds" | "mistBreaks" | "lineAlone" | "over";

interface SeasonEndingView {
  mistCanBreak: boolean;
  landIsReady: boolean;
}

interface SeasonEndingStore {
  gameId: number | null;
  phase: SeasonEndingPhase;
  wonAt: number;
  observe: (gameId: number, won: boolean, view: SeasonEndingView) => void;
  finish: () => boolean;
}

export const useSeasonEndingStore = create<SeasonEndingStore>((set, get) => ({
  gameId: null,
  phase: "playing",
  wonAt: 0,
  observe: (gameId, won, { mistCanBreak, landIsReady }) => {
    const { gameId: observed, phase, wonAt } = get();
    if (observed !== gameId) return set({ gameId, phase: won ? "over" : "playing" });
    if (!won) return phase === "playing" ? undefined : set({ phase: "playing" });
    if (phase === "playing" && document.visibilityState === "visible")
      return set({ phase: mistCanBreak ? "mistHolds" : "lineAlone", wonAt: Date.now() });
    if (phase === "mistHolds" && landIsReady && Date.now() - wonAt >= SEASON_ENDING_TIMING.still * 1_000)
      set({ phase: "mistBreaks" });
  },
  finish: () => {
    if (!isSeasonEnding(get().phase)) return false;
    set({ phase: "over" });
    return true;
  },
}));

const PHASE_ENDS = {
  mistHolds: { after: SEASON_ENDING_TIMING.stillAtMost, next: "mistBreaks" },
  mistBreaks: { after: SEASON_ENDING_TIMING.ring + SEASON_ENDING_TIMING.clear, next: "over" },
  lineAlone: { after: SEASON_ENDING_TIMING.lineAlone, next: "over" },
} as const;

export const isSeasonEnding = (phase: SeasonEndingPhase): phase is keyof typeof PHASE_ENDS => phase in PHASE_ENDS;

let timer: ReturnType<typeof setTimeout> | undefined;
useSeasonEndingStore.subscribe(({ phase }, before) => {
  if (phase === before.phase) return;
  clearTimeout(timer);
  if (!isSeasonEnding(phase)) return;
  const { after, next } = PHASE_ENDS[phase];
  timer = setTimeout(() => useSeasonEndingStore.setState({ phase: next }), after * 1_000);
});
