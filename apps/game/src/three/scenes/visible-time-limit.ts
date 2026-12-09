export async function settledWithinVisibleTime(work: Promise<void>, atMostMs: number, what: string): Promise<void> {
  const page = globalThis.document;
  let left = atMostMs;
  let countingSince = 0;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let fail: (error: Error) => void = () => {};
  const limit = new Promise<never>((_, reject) => {
    fail = reject;
  });
  const count = () => {
    if (timeout !== undefined) return;
    countingSince = Date.now();
    timeout = setTimeout(() => fail(new Error(`${what} did not end in ${atMostMs}ms`)), left);
  };
  const pause = () => {
    if (timeout === undefined) return;
    clearTimeout(timeout);
    timeout = undefined;
    left -= Date.now() - countingSince;
  };
  const followVisibility = () => (page?.hidden ? pause() : count());
  if (!page?.hidden) count();
  page?.addEventListener("visibilitychange", followVisibility);
  try {
    await Promise.race([work, limit]);
  } finally {
    clearTimeout(timeout);
    page?.removeEventListener("visibilitychange", followVisibility);
  }
}
