interface LongFrameScript {
  duration: number;
  invoker: string;
  sourceCharPosition: number;
  sourceFunctionName: string;
  sourceURL: string;
}

interface LongFrame {
  duration: number;
  scripts: readonly LongFrameScript[];
  startTime: number;
}

const LONG_FRAME_TYPE = "long-animation-frame";
const LONG_FRAME_LIMIT = 256;
const longFrames: LongFrame[] = [];
let isInstalled = false;

export const observesLongFrames = (): boolean => isInstalled;

export function installLongFrameObserver(): void {
  if (isInstalled || typeof PerformanceObserver === "undefined") return;
  if (!PerformanceObserver.supportedEntryTypes?.includes(LONG_FRAME_TYPE)) return;
  isInstalled = true;
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) longFrames.push(entry as unknown as LongFrame);
    longFrames.splice(0, Math.max(0, longFrames.length - LONG_FRAME_LIMIT));
  }).observe({ type: LONG_FRAME_TYPE });
}

export function findLongFrameOverlapping(startedAt: number, endedAt: number): LongFrame | null {
  const overlapOf = (frame: LongFrame) =>
    Math.min(endedAt, frame.startTime + frame.duration) - Math.max(startedAt, frame.startTime);
  let found: LongFrame | null = null;
  for (const frame of longFrames) if (overlapOf(frame) > (found ? overlapOf(found) : 0)) found = frame;
  return found;
}

export function describeLongestScript(scripts: readonly LongFrameScript[]): string {
  const script = scripts.reduce<LongFrameScript | null>(
    (longest, each) => (!longest || each.duration > longest.duration ? each : longest),
    null,
  );
  if (!script) return "none";
  const source = `${script.sourceFunctionName || "anonymous"}:${script.sourceURL.split("/").pop()}:${script.sourceCharPosition}`;
  return `${script.invoker}=${Math.round(script.duration)}ms@${source}`;
}
