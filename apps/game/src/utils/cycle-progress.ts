export type DebugCycleProgressOverride = number | null;

const MIN_CYCLE_PROGRESS = 0;
const MAX_CYCLE_PROGRESS = 100;

export const clampCycleProgress = (progress: number): number => {
  if (!Number.isFinite(progress)) {
    return MIN_CYCLE_PROGRESS;
  }

  return Math.min(Math.max(progress, MIN_CYCLE_PROGRESS), MAX_CYCLE_PROGRESS);
};

export function resolveDayCycleProgress(timestamp: number, armyTickSeconds: number): number {
  if (!Number.isFinite(armyTickSeconds) || armyTickSeconds <= 0) throw new Error("Army tick duration is unavailable");
  const daySeconds = armyTickSeconds * 6;
  return ((timestamp % daySeconds) / daySeconds) * 100;
}

export const DAY_PHASE_PROGRESS = {
  dawn: 100 / 6,
  morning: 100 / 3,
  afternoon: 50,
  lateAfternoon: 175 / 3,
  dusk: (100 / 6) * 4,
  evening: (100 / 6) * 5,
  night: 100,
} as const;

export const SURFACE_MOOD_PROGRESS = DAY_PHASE_PROGRESS.lateAfternoon;

const SURFACE_DAY_LIGHT: ReadonlyArray<readonly [number, number]> = [
  [0, DAY_PHASE_PROGRESS.dawn],
  [0.25, DAY_PHASE_PROGRESS.morning],
  [0.5, DAY_PHASE_PROGRESS.afternoon],
  [0.75, DAY_PHASE_PROGRESS.lateAfternoon],
  [0.85, DAY_PHASE_PROGRESS.dusk],
  [0.93, DAY_PHASE_PROGRESS.evening],
  [1, DAY_PHASE_PROGRESS.night],
];

export function dayLightProgress(daySpent: number): number {
  const spent = Math.min(1, Math.max(0, daySpent));
  const upper = SURFACE_DAY_LIGHT.findIndex(([share]) => share >= spent);
  if (upper <= 0) return SURFACE_DAY_LIGHT[0][1];
  const [lowShare, lowProgress] = SURFACE_DAY_LIGHT[upper - 1];
  const [highShare, highProgress] = SURFACE_DAY_LIGHT[upper];
  return lowProgress + ((spent - lowShare) / (highShare - lowShare)) * (highProgress - lowProgress);
}

export function hearthStrength(cycleProgress: number): number {
  const midday = DAY_PHASE_PROGRESS.afternoon;
  if (cycleProgress <= midday)
    return 0.8 - ((cycleProgress - DAY_PHASE_PROGRESS.morning) / (midday - DAY_PHASE_PROGRESS.morning)) * 0.2;
  return 0.6 + Math.min(1, (cycleProgress - midday) / (DAY_PHASE_PROGRESS.dusk - midday)) * 0.6;
}

export function groundLightStrength(onSurface: boolean, cycleProgress: number): number {
  return hearthStrength(onSurface ? cycleProgress : DAY_PHASE_PROGRESS.afternoon);
}

/** The renderer's day: six phases, one per army tick, so a phase's length is the tick length. */
const DAY_PHASES = [
  { name: "Night", start: 0 },
  { name: "Dawn", start: DAY_PHASE_PROGRESS.dawn },
  { name: "Morning", start: DAY_PHASE_PROGRESS.morning },
  { name: "Day", start: DAY_PHASE_PROGRESS.afternoon },
  { name: "Dusk", start: DAY_PHASE_PROGRESS.dusk },
  { name: "Evening", start: DAY_PHASE_PROGRESS.evening },
] as const;
type DayPhaseName = (typeof DAY_PHASES)[number]["name"];
export function resolveDayPhase(cycleProgress: number): { name: DayPhaseName; index: number; progress: number } {
  const cycle = clampCycleProgress(cycleProgress) % 100;
  const index = DAY_PHASES.findLastIndex((phase) => cycle >= phase.start);
  const phase = DAY_PHASES[index];
  const end = DAY_PHASES[index + 1]?.start ?? 100;
  return { name: phase.name, index, progress: ((cycle - phase.start) / (end - phase.start)) * 100 };
}
