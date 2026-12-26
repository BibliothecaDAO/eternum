import { wordAt } from "../../words-table.mjs";
import { completed, failed, round } from "../evidence.mjs";
import { readUntil } from "../wait.mjs";

const ROUNDS = 5;
const REST_MS = 4_000;
const ARRIVAL_WAIT_MS = 30_000;
const SMOOTH_MS = 1000 / 30;
const STILL_MS = 1_000;
const HOME = "home";

export const DOORS = {
  islands: wordAt("app.play"),
  season: wordAt("app.season"),
  skins: wordAt("launcherHome.skins"),
  shop: wordAt("app.shop"),
};

const standingPlace = `JSON.stringify(document.documentElement.dataset.place ?? null)`;

const WATCH_PLACES = `(() => {
  if (window.__placesWatched) return;
  window.__placesWatched = true;
  new MutationObserver(() => {
    const { place } = document.documentElement.dataset;
    if (place) performance.mark("place:" + place);
  }).observe(document.documentElement, { attributeFilter: ["data-place"] });
})()`;

const PRESSED_BY_NAME = 'a, button, [role="tab"], [role="button"], [role="link"]';

const saying = (label) => `(one) => {
  const said = (one.getAttribute("aria-label") ?? one.textContent).trim();
  return said === ${JSON.stringify(label)} || said.startsWith(${JSON.stringify(`${label}, `)});
}`;

const middleOf = (selector, matches) => `JSON.stringify((() => {
  const drawn = [...document.querySelectorAll(${JSON.stringify(selector)})]
    .filter(${matches})
    .find((one) => one.getBoundingClientRect().width > 0);
  if (!drawn) return null;
  const { x, y, width, height } = drawn.getBoundingClientRect();
  return { x: Math.round(x + width / 2), y: Math.round(y + height / 2) };
})())`;

export const standsAt = async (browser, place) => {
  const standing = await readUntil(
    () => browser.read(standingPlace),
    (at) => at === place,
    ARRIVAL_WAIT_MS,
  );
  if (standing !== place) throw new Error(`${place} was never drawn, ${standing ?? "no place"} stands`);
};

const pressTo =
  (place, called, selector, matches) =>
  async ({ browser }) => {
    browser.run(["eval", WATCH_PLACES]);
    const at = await readUntil(() => browser.read(middleOf(selector, matches)), Boolean, ARRIVAL_WAIT_MS);
    if (!at) throw new Error(`No ${called} drawn to press`);
    browser.run(["batch", `mouse move ${at.x} ${at.y}`, "mouse down", "mouse up"]);
    await standsAt(browser, place);
    return {};
  };

export const pressAndArrive = (label, place) => pressTo(place, label, PRESSED_BY_NAME, saying(label));

export const pressDrawn = (selector, place) => pressTo(place, selector, selector, "() => true");

function measureSwitch({ probe, window: { from, to }, place }) {
  const pressedAt = probe.inputs.find(({ t, type }) => t >= from && (type === "pointerdown" || type === "keydown"))?.t;
  const arrivedAt = probe.marks.find(({ name, t }) => t >= (pressedAt ?? from) && name === `place:${place}`)?.t;
  if (pressedAt === undefined || arrivedAt === undefined) return null;
  const gaps = probe.frames
    .map((end, index) => ({ end, ms: end - (probe.frames[index - 1] ?? end) }))
    .filter(({ end }) => end > pressedAt && end <= to);
  const late = gaps.filter(({ ms }) => ms > SMOOTH_MS);
  const settledAt = Math.max(arrivedAt, late.at(-1)?.end ?? 0);
  const waiting = gaps.filter(({ end }) => end <= settledAt);
  return {
    arrivedMs: round(arrivedAt - pressedAt),
    settledMs: to - settledAt < STILL_MS ? null : round(settledAt - pressedAt),
    lateFrames: waiting.filter(({ ms }) => ms > SMOOTH_MS).length,
    worstFrameMs: round(Math.max(0, ...waiting.map(({ ms }) => ms))),
  };
}

const arrivedIn =
  (place) =>
  ({ probe, window }) => {
    const measured = measureSwitch({ probe, window, place });
    return measured ? completed(measured) : failed(`the page never reached ${place}`);
  };

export const wayHome = pressAndArrive(wordAt("launcherVictory.home"), HOME);

const switchTo = (name, play, place) => ({
  name,
  play,
  watchMs: REST_MS,
  verify: arrivedIn(place),
});

const restAtHome = {
  name: "home-still",
  async play({ browser }) {
    await standsAt(browser, HOME);
    return {};
  },
  watchMs: REST_MS,
  verify: () => completed({}),
};

const roundTrips = (turn) =>
  Object.entries(DOORS).flatMap(([place, label]) => [
    switchTo(`app-${place}-${turn}`, pressAndArrive(label, place), place),
    switchTo(`app-home-from-${place}-${turn}`, wayHome, HOME),
  ]);

export const LAUNCHER_SWITCH_STEPS = [
  restAtHome,
  ...Array.from({ length: ROUNDS }, (_, index) => roundTrips(index + 1)).flat(),
];
