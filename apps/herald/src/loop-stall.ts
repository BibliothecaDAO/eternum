export const LOOP_SAMPLE_MS = 100;
const LOOP_STALL_MS = 500;
const MIB = 1024 * 1024;

interface MemorySample {
  heapUsed: number;
  rss: number;
}

interface LoopSample {
  at: number;
  memory: MemorySample;
}

const mib = (bytes: number): number => Math.round(bytes / MIB);

export class LoopStallWatch {
  private last: LoopSample;

  public constructor(
    private readonly now: () => number = () => performance.now(),
    private readonly memory: () => MemorySample = () => process.memoryUsage(),
    private readonly log: Pick<Console, "warn"> = console,
  ) {
    this.last = this.sample();
  }

  public tick(): void {
    const current = this.sample();
    const lagMs = current.at - this.last.at - LOOP_SAMPLE_MS;
    if (lagMs > LOOP_STALL_MS) this.reportStall(lagMs, this.last.memory, current.memory);
    this.last = current;
  }

  private sample(): LoopSample {
    return { at: this.now(), memory: this.memory() };
  }

  private reportStall(lagMs: number, before: MemorySample, after: MemorySample): void {
    this.log.warn(
      JSON.stringify({
        event: "herald_loop_stall",
        heapAfterMib: mib(after.heapUsed),
        heapBeforeMib: mib(before.heapUsed),
        lagMs: Math.round(lagMs),
        rssAfterMib: mib(after.rss),
        rssBeforeMib: mib(before.rss),
      }),
    );
  }
}
