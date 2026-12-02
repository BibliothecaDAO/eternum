export const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms));

export async function readUntil(read, done, timeoutMs, { everyMs = 500, pause = sleep } = {}) {
  const startedAt = Date.now();
  let shown = await read();
  while (!done(shown) && Date.now() - startedAt < timeoutMs) {
    await pause(everyMs);
    shown = await read();
  }
  return shown;
}
