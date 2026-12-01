export type IdleJob = () => Promise<unknown> | void;

export interface IdleFrames {
  run(job: IdleJob): void;
  markInput(): void;
  dispose(): void;
}

const INPUT_EVENTS = ["pointerdown", "pointermove", "wheel", "keydown", "touchstart"] as const;

export function createIdleFrames({
  quietMs = 1_000,
  isBusy,
  now = () => performance.now(),
  requestFrame = (callback: () => void) => requestAnimationFrame(callback),
  target = typeof window === "undefined" ? undefined : window,
}: {
  quietMs?: number;
  isBusy: () => boolean;
  now?: () => number;
  requestFrame?: (callback: () => void) => void;
  target?: Pick<Window, "addEventListener" | "removeEventListener">;
}): IdleFrames {
  const queue: IdleJob[] = [];
  let lastInputAt = now();
  let looping = false;
  let disposed = false;
  const markInput = () => {
    lastInputAt = now();
  };
  INPUT_EVENTS.forEach((type) => target?.addEventListener(type, markInput, { passive: true }));

  const isIdle = () => now() - lastInputAt >= quietMs && !isBusy();
  const nextFrame = () => {
    if (disposed || queue.length === 0) {
      looping = false;
      return;
    }
    requestFrame(() => void step());
  };
  const step = async () => {
    if (disposed) return;
    if (isIdle()) {
      const job = queue.shift()!;
      try {
        await job();
      } catch (error) {
        console.warn("[IdleFrames] An idle job failed", error);
      }
    }
    nextFrame();
  };

  return {
    run(job) {
      if (disposed) return;
      queue.push(job);
      if (looping) return;
      looping = true;
      nextFrame();
    },
    markInput,
    dispose() {
      disposed = true;
      queue.length = 0;
      INPUT_EVENTS.forEach((type) => target?.removeEventListener(type, markInput));
    },
  };
}
