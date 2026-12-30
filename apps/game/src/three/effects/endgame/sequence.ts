import { useSeasonEndingStore } from "@/hooks/store/use-season-ending-store";

export const ENDGAME_SEQUENCE = {
  label: "Fractured veil",
  duration: 9,
  materialise: 0.8,
  contractAt: 1,
  burstAt: 2,
  settle: 1.5,
  width: 3.2,
  turbulence: 2.4,
  opacity: 0.84,
  endOpacity: 0.86,
  shadowLead: 3.5,
  shadowOpacity: 0.55,
  domeRadius: 1.05,
  domeLead: 1,
  domeHeight: 1.3,
} as const;

/** How long before an end the veil's model and shaders load, so it plays on time without costing every boot. */
const VEIL_PRELOAD_SECONDS = 600;

/**
 * Whether an end at `endAt` (chain seconds; 0 when there is none), the game's or a Frontier day's, is within the veil's
 * preload window at `now`.
 */
export const veilIsNear = (endAt: number, now: number): boolean => endAt > 0 && endAt - now <= VEIL_PRELOAD_SECONDS;

export function endgameFrame(elapsed: number | null) {
  const sequence = ENDGAME_SEQUENCE;
  const seconds = elapsed === null ? 0 : Math.max(0, Math.min(sequence.duration, elapsed));
  const materialisation = elapsed === null ? 0 : Math.min(1, seconds / sequence.materialise);
  const contraction = Math.max(
    0,
    Math.min(1, (seconds - sequence.contractAt) / (sequence.burstAt - sequence.contractAt)),
  );
  const burst = Math.max(0, Math.min(1, (seconds - sequence.burstAt) / 1.4));
  const spread = Math.max(
    0,
    Math.min(1, (seconds - sequence.burstAt) / (sequence.duration - sequence.burstAt - sequence.settle)),
  );
  const settle = Math.max(0, Math.min(1, (seconds - sequence.duration + sequence.settle) / sequence.settle));
  const orbScale =
    seconds < sequence.burstAt
      ? 1 - contraction * 0.94
      : 0.06 + Math.min(1, (seconds - sequence.burstAt) / 0.25) * 0.94;
  const phase =
    elapsed === null
      ? "live"
      : seconds >= sequence.duration
        ? "frozen"
        : seconds < sequence.contractAt
          ? "materialising"
          : seconds < sequence.burstAt
            ? "contracting"
            : seconds < sequence.burstAt + 0.4
              ? "bursting"
              : "spreading";
  return {
    phase,
    seconds,
    materialisation,
    contraction,
    orbScale,
    burst,
    spread,
    settle,
    finished: phase === "frozen",
  };
}

/** Ephemeral presentation time follows the native game-end fact; opening an ended game shows its final state. */
class GameEndTimeline {
  private gameId: number | null = null;
  private elapsed: number | null = null;
  private readonly listeners = new Set<() => void>();
  observe(gameId: number, ended: boolean, deltaSeconds: number) {
    const played = this.frame.finished;
    const entering = this.gameId !== gameId;
    this.gameId = gameId;
    if (!ended) this.elapsed = null;
    else if (entering) this.elapsed = ENDGAME_SEQUENCE.duration;
    else this.elapsed = Math.min(ENDGAME_SEQUENCE.duration, (this.elapsed ?? 0) + Math.max(0, deltaSeconds));
    this.tellIfChanged(played);
    return this.frame;
  }
  skip(): boolean {
    if (this.elapsed === null || this.frame.finished) return false;
    this.elapsed = ENDGAME_SEQUENCE.duration;
    this.tellIfChanged(false);
    return true;
  }
  reset(): void {
    const played = this.frame.finished;
    this.gameId = null;
    this.elapsed = null;
    this.tellIfChanged(played);
  }
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  private tellIfChanged(played: boolean) {
    if (played !== this.frame.finished) for (const listener of this.listeners) listener();
  }
  get frame() {
    return endgameFrame(this.elapsed);
  }
}

export const gameEndTimeline = new GameEndTimeline();
export const skipGameEnd = () => useSeasonEndingStore.getState().finish() || gameEndTimeline.skip();
