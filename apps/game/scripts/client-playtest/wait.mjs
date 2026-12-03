const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms));

export async function readUntil(read, done, timeoutMs, { everyMs = 500, pause = sleep } = {}) {
  const startedAt = Date.now();
  let shown = await read();
  while (!done(shown) && Date.now() - startedAt < timeoutMs) {
    await pause(everyMs);
    shown = await read();
  }
  return shown;
}

const sameReading = (now, last) => JSON.stringify(now) === JSON.stringify(last);

export async function readUntilStill(read, timeoutMs, { same = sameReading, everyMs = 100, pause = sleep } = {}) {
  let last;
  let reads = 0;
  const reading = await readUntil(
    async () => {
      const now = await read();
      const still = reads > 0 && same(now, last);
      reads += 1;
      last = now;
      return { now, still };
    },
    ({ still }) => still,
    timeoutMs,
    { everyMs, pause },
  );
  return reading.now;
}

export const watchFor = (ms, { pause = sleep } = {}) => pause(ms);

export const backOffSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
