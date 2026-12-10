import { AsyncLocalStorage } from "node:async_hooks";
import { loopWork } from "./loop-stall";

type HeadPhase = "fold" | "publish" | "overlay";

export type HeadSplit = Record<`${HeadPhase}Ms` | "ioMs" | "loopMs", number>;

const headInProgress = new AsyncLocalStorage<ConfirmedHeadPhases>();

export const awaitIo = <T>(io: Promise<T>): Promise<T> => headInProgress.getStore()?.waitFor(io) ?? io;

export class ConfirmedHeadPhases {
  private readonly startedAt = performance.now();
  private readonly spentMs: Record<HeadPhase, number> = { fold: 0, publish: 0, overlay: 0 };
  private ioMs = 0;
  private ioInFlight = 0;
  private ioSince = 0;

  public run<T>(head: () => Promise<T>): Promise<T> {
    return headInProgress.run(this, head);
  }

  public async time<T>(phase: HeadPhase, run: () => T | Promise<T>): Promise<T> {
    loopWork.mark(`head:${phase}`);
    const startedAt = performance.now();
    try {
      return await run();
    } finally {
      this.spentMs[phase] += performance.now() - startedAt;
    }
  }

  public elapsedMs(): number {
    return performance.now() - this.startedAt;
  }

  public split(): HeadSplit {
    return {
      foldMs: Math.round(this.spentMs.fold),
      publishMs: Math.round(this.spentMs.publish),
      overlayMs: Math.round(this.spentMs.overlay),
      ioMs: Math.round(this.ioMs),
      loopMs: Math.round(this.elapsedMs() - this.ioMs),
    };
  }

  public async waitFor<T>(io: Promise<T>): Promise<T> {
    if (this.ioInFlight++ === 0) this.ioSince = performance.now();
    try {
      return await io;
    } finally {
      if (--this.ioInFlight === 0) this.ioMs += performance.now() - this.ioSince;
    }
  }
}
