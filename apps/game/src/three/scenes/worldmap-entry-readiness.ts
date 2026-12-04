import { reportSceneFailure } from "@/three/scene-manager";
import { SceneName } from "@/three/types";

interface StartWorldmapEntryReadinessInput {
  bootToken: number;
  commitCriticalPass: () => Promise<void>;
  isCurrent: () => boolean;
  markCriticalPassReady: (bootToken: number) => void;
  markWorldmapConverged: (bootToken: number) => void;
  requiresAmbientConvergence: boolean;
  reportAmbientConvergenceError: (error: unknown) => void;
  waitForAmbientConvergence: () => Promise<void>;
}

const CRITICAL_PASS_LIMIT_MS = 120_000;

async function settledWithinVisibleTime(work: Promise<void>, atMostMs: number): Promise<void> {
  const page = globalThis.document;
  let left = atMostMs;
  let countingSince = 0;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let fail: (error: Error) => void = () => {};
  const limit = new Promise<never>((_, reject) => {
    fail = reject;
  });
  const count = () => {
    if (timeout !== undefined) return;
    countingSince = Date.now();
    timeout = setTimeout(() => fail(new Error(`The world map's critical pass did not end in ${atMostMs}ms`)), left);
  };
  const pause = () => {
    if (timeout === undefined) return;
    clearTimeout(timeout);
    timeout = undefined;
    left -= Date.now() - countingSince;
  };
  const followVisibility = () => (page?.hidden ? pause() : count());
  if (!page?.hidden) count();
  page?.addEventListener("visibilitychange", followVisibility);
  try {
    await Promise.race([work, limit]);
  } finally {
    clearTimeout(timeout);
    page?.removeEventListener("visibilitychange", followVisibility);
  }
}

export async function startWorldmapEntryReadiness(input: StartWorldmapEntryReadinessInput): Promise<void> {
  try {
    await settledWithinVisibleTime(input.commitCriticalPass(), CRITICAL_PASS_LIMIT_MS);
  } catch (error) {
    if (input.isCurrent()) reportSceneFailure(SceneName.WorldMap, error);
    throw error;
  }
  if (!input.isCurrent()) {
    return;
  }

  input.markCriticalPassReady(input.bootToken);

  if (!input.requiresAmbientConvergence) {
    input.markWorldmapConverged(input.bootToken);
    return;
  }

  void completeAmbientConvergence(input);
}

async function completeAmbientConvergence(input: StartWorldmapEntryReadinessInput): Promise<void> {
  try {
    await input.waitForAmbientConvergence();
    if (input.isCurrent()) {
      input.markWorldmapConverged(input.bootToken);
    }
  } catch (error) {
    if (input.isCurrent()) {
      input.reportAmbientConvergenceError(error);
    }
  }
}
