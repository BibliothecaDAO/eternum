import { readUntil } from "./client-playtest/wait.mjs";

export { readUntil, readUntilStill, watchFor } from "./client-playtest/wait.mjs";

/** Polls `js` in the page until it holds or the time runs out; whether it held. */
export const waitFor = async (b, js, timeoutMs) =>
  (await readUntil(async () => (await b.evaluate(`Boolean(${js})`)) === true, Boolean, timeoutMs, { everyMs: 300 })) ===
  true;

export const SETTLE_RESET = "delete window.__framesDrawn";

const FRAMES_DRAWN = `(() => {
  if (window.__framesDrawn === undefined) {
    window.__framesDrawn = false;
    requestAnimationFrame(() => requestAnimationFrame(() => { window.__framesDrawn = true; }));
  }
  return window.__framesDrawn;
})()`;

const stillAround = (around) => `(() => {
  const panels = ${around ? `[...document.querySelectorAll(${JSON.stringify(around)})]` : "null"};
  const moves = (target) => panels === null || (Boolean(target) && panels.some((panel) => panel.contains(target) || target.contains(panel)));
  return document.fonts.status === "loaded" && document.getAnimations().every((animation) =>
    !moves(animation.effect?.target) || animation.playState !== "running" || animation.effect.getComputedTiming().iterations === Infinity);
})()`;

export const settledPage = (shows = "true", around = null) => `(${shows}) && ${stillAround(around)} && ${FRAMES_DRAWN}`;

export const settle = (b, shows = "true", timeoutMs = 5_000) => {
  b.evaluate(SETTLE_RESET);
  return waitFor(b, settledPage(shows), timeoutMs);
};

export const PAGE_AT_REST = `document.querySelector('.ui-loading, [role="status"] .animate-spin') === null && ${stillAround(null)}`;

export const WORLD_INTERACTIVE = `(window.__eternumGameEntryTimeline ?? []).some((milestone) => milestone.name === "world-interactive")`;

export const MAP_CAMERA = `JSON.stringify(window.__eternumMapSelection?.camera ?? null)`;

export const sameCameraHex = (now, last) => Boolean(now && last) && now.col === last.col && now.row === last.row;
