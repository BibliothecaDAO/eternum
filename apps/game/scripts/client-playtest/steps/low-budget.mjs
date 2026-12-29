import { ACHIEVEMENT_PLACES } from "@bibliothecadao/eternum/game-client";

import { completed, failed } from "../evidence.mjs";
import { wordAt, wordGroupAt } from "../../words-table.mjs";
import { NAMEPLATE } from "../player-entry.mjs";
import { DOORS, pressAndArrive, pressDrawn, standsAt, wayHome } from "./launcher.mjs";
import { goTo, inScene } from "./shared.mjs";
import { readUntil } from "../wait.mjs";

const REST_MS = 4_000;
const HOME = "home";

export const LOW_BUDGET = {
  map: { triangles: 100_000, draws: 60 },
  realm: { triangles: 50_000, draws: 30 },
  home: { triangles: 200_000, draws: 120 },
  games: { triangles: 210_000, draws: 140 },
  season: { triangles: 120_000, draws: 70 },
  hall: { triangles: 100_000, draws: 84 },
  skins: { triangles: 250_000, draws: 120 },
  shop: { triangles: 130_000, draws: 90 },
};

const middleOf = (values) => values.toSorted((one, other) => one - other)[Math.floor(values.length / 2)];

export function drawnWithin(budget, { probe, window: { to } }) {
  const from = to - REST_MS;
  const resting = probe.frames.flatMap((at, index) =>
    at >= from && at <= to && probe.draws[index] > 0 ? [index] : [],
  );
  if (resting.length === 0) return failed("no frame was drawn at rest");
  const drawn = {
    triangles: Math.round(middleOf(resting.map((index) => probe.vertices[index])) / 3),
    draws: middleOf(resting.map((index) => probe.draws[index])),
  };
  return drawn.triangles <= budget.triangles && drawn.draws <= budget.draws
    ? completed(drawn)
    : failed(`a resting frame draws ${drawn.triangles} triangles in ${drawn.draws} draws`, { ...drawn, budget });
}

const restIn = (place, play) => ({
  name: `low-budget-${place}`,
  play,
  watchMs: REST_MS,
  verify: (context) => drawnWithin(LOW_BUDGET[place], context),
});

const REALM_AT_REST = {
  ...restIn("realm", goTo("Realm", "hex")),
  verify: (context) => {
    const stands = inScene("hex")(context);
    return stands.status === "completed" ? drawnWithin(LOW_BUDGET.realm, context) : stands;
  },
};

const HOME_AT_REST = restIn(HOME, async ({ browser }) => {
  await standsAt(browser, HOME);
  return {};
});

const HALL = "hall";
const HALL_THINGS = [...Object.keys(ACHIEVEMENT_PLACES), "seasons"];
const HALL_TABS = wordGroupAt("hall.tabs").filter((tab) => tab !== "achievements");

const backToTheTrophies = {
  play: pressAndArrive(wordAt("hall.tabs.achievements"), HALL),
  watchMs: 0,
  verify: () => completed({}),
};

const HALL_ADDRESS = { friends: "/referrals" };

const restInTheHall = (state, press) => ({
  ...restIn(HALL, async (context) => {
    const wanted = HALL_ADDRESS[state] ?? `/profile#${state}`;
    await press(context);
    const opened = await readUntil(
      () => context.browser.read("JSON.stringify(location.pathname + location.hash)"),
      (address) => address === wanted,
      REST_MS,
    );
    if (opened !== wanted) throw new Error(`${state} was pressed, ${opened} stands`);
    return {};
  }),
  name: `low-budget-hall-${state}`,
});

const HALL_AT_REST = [
  restIn(HALL, pressDrawn(NAMEPLATE, HALL)),
  ...HALL_THINGS.flatMap((thing) => [
    restInTheHall(thing, pressDrawn(`[data-trophy="${thing}"]`, HALL)),
    { name: `hall-from-${thing}`, ...backToTheTrophies },
  ]),
  ...HALL_TABS.map((tab) => restInTheHall(tab, pressAndArrive(wordAt(`hall.tabs.${tab}`), HALL))),
  { name: "home-from-hall", play: wayHome, watchMs: 0, verify: () => completed({}) },
];

const REALMS_SHOWN = 'JSON.stringify(performance.getEntriesByName("scene:hex:presentable").length)';
const REALM_WAIT_MS = 30_000;

const restWithTheRealmInTheGate = restIn("games", async (context) => {
  const realmsShown = () => context.browser.read(REALMS_SHOWN);
  const before = await realmsShown();
  await pressAndArrive(DOORS.games, "gate")(context);
  const after = await readUntil(realmsShown, (shown) => shown > before, REALM_WAIT_MS);
  if (!(after > before)) throw new Error("The Realm was never shown in Frontier's gate");
  return {};
});

const restBehindDoor = (place, label) =>
  place === "games" ? restWithTheRealmInTheGate : restIn(place, pressAndArrive(label, place));

const mapAtRest = (openTheMatch) =>
  restIn("map", async (context) => {
    if (!(await openTheMatch(context)).onMap) throw new Error("The match's map was never drawn");
    return {};
  });

export const lowFloorSteps = (openTheMatch, backHome) => [mapAtRest(openTheMatch), backHome, HOME_AT_REST];

export const lowBudgetSteps = (openTheMatch, backHome) => [
  mapAtRest(openTheMatch),
  REALM_AT_REST,
  { name: "map-from-realm", play: goTo("Map", "map"), watchMs: 0, verify: inScene("map") },
  backHome,
  HOME_AT_REST,
  ...HALL_AT_REST,
  ...Object.entries(DOORS).flatMap(([place, label]) => [
    restBehindDoor(place, label),
    { name: `home-from-${place}`, play: wayHome, watchMs: 0, verify: () => completed({}) },
  ]),
];
