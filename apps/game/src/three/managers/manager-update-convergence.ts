import { shouldRunManagerUpdate } from "../scenes/worldmap-chunk-transition";
import { readChunkKey } from "../utils/chunk-geometry";

export const MANAGER_UNCOMMITTED_CHUNK = "null";

export type AsyncPassSnapshot = {
  version: number;
};

export function createAsyncPassFence(): {
  capture: () => AsyncPassSnapshot;
  invalidate: () => void;
  isCurrent: (snapshot: AsyncPassSnapshot) => boolean;
} {
  let version = 0;

  return {
    capture: () => ({ version }),
    invalidate: () => {
      version += 1;
    },
    isCurrent: (snapshot) => snapshot.version === version,
  };
}

export function isCommittedManagerChunk(chunkKey: string | null | undefined): chunkKey is string {
  if (!chunkKey || chunkKey === MANAGER_UNCOMMITTED_CHUNK) {
    return false;
  }

  return readChunkKey(chunkKey) !== null;
}

export function shouldAcceptManagerChunkRequest(input: {
  chunkKey: string;
  transitionToken?: number;
  latestTransitionToken: number;
  knownChunkForToken?: string;
}): boolean {
  if (!isCommittedManagerChunk(input.chunkKey)) {
    return false;
  }

  if (input.transitionToken === undefined) {
    return true;
  }

  if (input.transitionToken < input.latestTransitionToken) {
    return false;
  }

  if (input.knownChunkForToken !== undefined && input.knownChunkForToken !== input.chunkKey) {
    return false;
  }

  return true;
}

export function shouldRunManagerChunkUpdate(input: {
  chunkKey: string;
  currentChunk: string | null | undefined;
  transitionToken?: number;
  latestTransitionToken: number;
}): boolean {
  if (!isCommittedManagerChunk(input.chunkKey) || !isCommittedManagerChunk(input.currentChunk)) {
    return false;
  }

  return shouldRunManagerUpdate({
    transitionToken: input.transitionToken,
    expectedTransitionToken: input.latestTransitionToken,
    currentChunk: input.currentChunk,
    targetChunk: input.chunkKey,
  });
}

interface CoalescedUpdateWaiter {
  reject: (reason: unknown) => void;
  resolve: () => void;
}

export function createCoalescedAsyncUpdateRunner(task: () => Promise<void>): () => Promise<void> {
  const pending: CoalescedUpdateWaiter[] = [];
  let running = false;

  const drain = async (): Promise<void> => {
    running = true;
    while (pending.length) {
      const batch = pending.splice(0);
      try {
        await task();
        for (const waiter of batch) waiter.resolve();
      } catch (error) {
        for (const waiter of batch) waiter.reject(error);
      }
    }
    running = false;
  };

  return () =>
    new Promise<void>((resolve, reject) => {
      pending.push({ resolve, reject });
      if (!running) void drain();
    });
}
