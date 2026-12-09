import { reportSceneFailure } from "@/three/scene-manager";
import { SceneName } from "@/three/types";

import { settledWithinVisibleTime } from "./visible-time-limit";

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

export async function startWorldmapEntryReadiness(input: StartWorldmapEntryReadinessInput): Promise<void> {
  try {
    await settledWithinVisibleTime(input.commitCriticalPass(), CRITICAL_PASS_LIMIT_MS, "The world map's critical pass");
  } catch (error) {
    if (input.isCurrent()) reportSceneFailure(SceneName.WorldMap);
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
