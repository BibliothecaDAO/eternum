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

const ZOOM_WAIT_MS = 10_000;

export async function untilTheMapStopsZooming(read, options) {
  const zooming = await readUntil(
    () => read("window.__eternumMapSelection?.zooming ?? false"),
    (stillZooming) => !stillZooming,
    ZOOM_WAIT_MS,
    options,
  );
  if (zooming) throw new Error(`The map still zooms ${ZOOM_WAIT_MS} ms after the wheel stopped`);
}
