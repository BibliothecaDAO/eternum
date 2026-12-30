export interface WorldmapChunkTransitionRuntimeState {
  activePromise: Promise<void> | null;
  isTransitioning: boolean;
}

interface WorldmapChunkTransitionTimeoutRecoveryInput {
  currentTransitionToken: number;
  timedOutTransitionToken: number;
}

interface WorldmapChunkTransitionTimeoutRecoveryDecision {
  recoveryTransitionToken: number;
  shouldInvalidateTimedOutTransition: boolean;
}

interface RunWorldmapChunkTransitionInput<TResult> {
  onTransitionStart?: () => void | Promise<void>;
  yieldFrame?: () => Promise<void>;
  state: WorldmapChunkTransitionRuntimeState;
  transitionPromise: Promise<TResult>;
}

export function createWorldmapChunkTransitionRuntimeState(): WorldmapChunkTransitionRuntimeState {
  return {
    activePromise: null,
    isTransitioning: false,
  };
}

export function resolveWorldmapChunkTransitionTimeoutRecovery(
  input: WorldmapChunkTransitionTimeoutRecoveryInput,
): WorldmapChunkTransitionTimeoutRecoveryDecision {
  if (input.currentTransitionToken !== input.timedOutTransitionToken) {
    return {
      recoveryTransitionToken: input.currentTransitionToken,
      shouldInvalidateTimedOutTransition: false,
    };
  }

  return {
    recoveryTransitionToken: input.currentTransitionToken + 1,
    shouldInvalidateTimedOutTransition: true,
  };
}

export async function runWorldmapChunkTransition<TResult>(
  input: RunWorldmapChunkTransitionInput<TResult>,
): Promise<TResult> {
  input.state.isTransitioning = true;
  let ownershipPromise: Promise<void> | null = null;
  const transitionRunPromise = runOwnedWorldmapChunkTransition(input, () => ownershipPromise);
  ownershipPromise = transitionRunPromise.then(() => undefined);
  ownershipPromise.catch(() => undefined);
  input.state.activePromise = ownershipPromise;

  return await transitionRunPromise;
}

async function runOwnedWorldmapChunkTransition<TResult>(
  input: RunWorldmapChunkTransitionInput<TResult>,
  getOwnershipPromise: () => Promise<void> | null,
): Promise<TResult> {
  await input.onTransitionStart?.();
  if (input.yieldFrame) {
    await input.yieldFrame();
  } else if (typeof requestAnimationFrame !== "undefined") {
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  }

  try {
    return await input.transitionPromise;
  } finally {
    if (input.state.activePromise === getOwnershipPromise()) {
      input.state.activePromise = null;
      input.state.isTransitioning = false;
    }
  }
}
