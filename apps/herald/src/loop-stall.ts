export const LOOP_SAMPLE_MS = 100;
const LOOP_STALL_MS = 500;
const MIB = 1024 * 1024;

type MemorySample = Pick<NodeJS.MemoryUsage, "heapUsed" | "heapTotal" | "external" | "arrayBuffers" | "rss">;

interface LoopSample {
  at: number;
  memory: MemorySample;
}

const mib = (bytes: number): number => Math.round(bytes / MIB);

export class LoopWork {
  private label = "none";
  private startedAt = 0;

  public constructor(private readonly now: () => number = () => performance.now()) {}

  public mark(label: string): void {
    this.label = label;
    this.startedAt = this.now();
  }

  public last(): { label: string; startedAt: number } {
    return { label: this.label, startedAt: this.startedAt };
  }
}

export const loopWork = new LoopWork();

export const nextTurn = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

export class LoopStallWatch {
  private last: LoopSample;

  public constructor(
    private readonly now: () => number = () => performance.now(),
    private readonly memory: () => MemorySample = () => process.memoryUsage(),
    private readonly log: Pick<Console, "warn"> = console,
    private readonly work: LoopWork = loopWork,
  ) {
    this.last = this.sample();
  }

  public tick(): void {
    const current = this.sample();
    const lagMs = current.at - this.last.at - LOOP_SAMPLE_MS;
    if (lagMs > LOOP_STALL_MS) this.reportStall(lagMs, this.last, current);
    this.last = current;
  }

  private sample(): LoopSample {
    return { at: this.now(), memory: this.memory() };
  }

  private reportStall(lagMs: number, before: LoopSample, after: LoopSample): void {
    const work = this.work.last();
    this.log.warn(
      JSON.stringify({
        arrayBuffersAfterMib: mib(after.memory.arrayBuffers),
        arrayBuffersBeforeMib: mib(before.memory.arrayBuffers),
        event: "herald_loop_stall",
        externalAfterMib: mib(after.memory.external),
        externalBeforeMib: mib(before.memory.external),
        heapAfterMib: mib(after.memory.heapUsed),
        heapBeforeMib: mib(before.memory.heapUsed),
        heapTotalAfterMib: mib(after.memory.heapTotal),
        heapTotalBeforeMib: mib(before.memory.heapTotal),
        lagMs: Math.round(lagMs),
        lastWork: work.label,
        lastWorkAgoMs: Math.round(after.at - work.startedAt),
        rssAfterMib: mib(after.memory.rss),
        rssBeforeMib: mib(before.memory.rss),
      }),
    );
  }
}
