import { setTimeout as sleep } from "node:timers/promises";

export const pauseIn = (signal: AbortSignal) => (ms: number) =>
  sleep(Math.max(0, ms), undefined, { signal }).catch(() => undefined);
