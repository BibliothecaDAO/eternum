import type { GameSyncScheduler } from "@bibliothecadao/eternum/game-sync";

import { runWithFrameWorkOwner } from "@/three/frame-work-owner";
import { requestFrameOrTimeout } from "@/utils/frame-or-timeout";

const SYNC_INGEST_OWNER = "sync:ingest";

/** Drains sync batches on the render frame, attributed to the frame-work owner; a timer keeps a hidden tab draining. */
export const createBrowserScheduler = (): GameSyncScheduler => ({
  runWrite: (write) => runWithFrameWorkOwner(SYNC_INGEST_OWNER, write),
  schedule(task) {
    return requestFrameOrTimeout(() => runWithFrameWorkOwner(SYNC_INGEST_OWNER, task));
  },
});
