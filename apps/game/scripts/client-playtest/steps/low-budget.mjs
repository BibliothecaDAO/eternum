import { completed, failed } from "../evidence.mjs";
import { BACK, DOORS, pressAndArrive, standsAt } from "./launcher.mjs";
import { goTo, inScene } from "./shared.mjs";

const REST_MS = 4_000;
const HOME = "home";

const LOW_BUDGET = {
  map: { triangles: 100_000, draws: 60 },
  realm: { triangles: 50_000, draws: 30 },
  home: { triangles: 200_000, draws: 120 },
  islands: { triangles: 210_000, draws: 140 },
  season: { triangles: 120_000, draws: 70 },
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

export const lowBudgetSteps = (openTheMatch, backHome) => [
  restIn("map", async (context) => {
    if (!(await openTheMatch(context)).onMap) throw new Error("The match's map was never drawn");
    return {};
  }),
  REALM_AT_REST,
  { name: "map-from-realm", play: goTo("Map", "map"), watchMs: 0, verify: inScene("map") },
  backHome,
  HOME_AT_REST,
  ...Object.entries(DOORS).flatMap(([place, label]) => [
    restIn(place, pressAndArrive(label, place)),
    { name: `home-from-${place}`, play: pressAndArrive(BACK, HOME), watchMs: 0, verify: () => completed({}) },
  ]),
];
