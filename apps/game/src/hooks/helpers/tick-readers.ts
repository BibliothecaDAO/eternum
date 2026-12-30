import { useBlockTimestampStore } from "@/hooks/store/use-block-timestamp-store";
import { requestFrameOrTimeout } from "@/utils/frame-or-timeout";

const READING_MS_A_FRAME = 4;

const readers = new Set<() => void>();
const waiting = new Set<() => void>();
let isNextFrameAsked = false;
let stopTicks: (() => void) | null = null;

export function readOnTicks(reader: () => void): () => void {
  readers.add(reader);
  stopTicks ??= useBlockTimestampStore.subscribe(() => {
    readers.forEach((waits) => waiting.add(waits));
    if (!isNextFrameAsked) readThoseWaiting();
  });
  return () => {
    readers.delete(reader);
    waiting.delete(reader);
    if (readers.size > 0) return;
    stopTicks?.();
    stopTicks = null;
  };
}

function readThoseWaiting(): void {
  isNextFrameAsked = false;
  const until = performance.now() + READING_MS_A_FRAME;
  for (const reader of waiting) {
    waiting.delete(reader);
    reader();
    if (performance.now() >= until) break;
  }
  if (waiting.size === 0) return;
  isNextFrameAsked = true;
  requestFrameOrTimeout(readThoseWaiting);
}
