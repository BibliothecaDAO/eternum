import { afterEach, expect, mock, setSystemTime, test } from "bun:test";
import { openGame, readOpenGames, refuseBeforeTheOpening } from "./games";
import { environments } from "./settings";
import { FRONTIER_SEASON } from "../../config/source/frontier/season";

const SAVED = {
  frontier: { startsAt: "2026-12-20T12:00:00Z", endsAt: "2026-12-21T12:00:00Z", speed: 4 },
};
const saved = (games: unknown) => ({ read: <T>() => games as T });
const run = (status: string, gameId?: number) =>
  ({ status, environment: "madara.frontier", gameName: "testnet-1", artifacts: { gameId } }) as never;

test("the saved game is read whole, and a missing date or speed stops before anything is deployed", () => {
  expect(readOpenGames(saved(SAVED), environments.dev)).toEqual(SAVED);
  expect(() => readOpenGames(saved(undefined), environments.dev)).toThrow("Frontier start and end");
  expect(() => readOpenGames(saved({ frontier: { ...SAVED.frontier, speed: undefined } }), environments.dev)).toThrow(
    "Frontier speed",
  );
});

test("a game the launch service would refuse stops before anything is deployed, and a long Frontier names its latest end", () => {
  const refusal = (changes: { frontier?: object }, target = environments.dev) => {
    const games = { frontier: { ...SAVED.frontier, speed: 1, ...changes.frontier } };
    return () => readOpenGames(saved(games), target);
  };
  expect(refusal({ frontier: { endsAt: "2027-01-22T20:00:00Z" } })).not.toThrow();
  expect(refusal({ frontier: { endsAt: "2027-01-22T20:02:00Z" } })).toThrow("it ends by 2027-01-22T20:00:00.000Z");
  expect(refusal({ frontier: { startsAt: "2026-12-20T12:00:30Z" } })).toThrow("starts on a 60 s tick");
  expect(refusal({ frontier: { speed: 5 } })).toThrow("testnet_speed_5_unknown");
  expect(refusal({ frontier: { speed: 4 } }, environments.production)).toThrow("testnet_speed_staging_only");
});

const siteFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = siteFetch;
  setSystemTime();
});

const calendarHolds = (...phases: object[]) => {
  const asked: string[] = [];
  globalThis.fetch = mock(async (url) => {
    asked.push(String(url));
    return Response.json({ phases });
  }) as unknown as typeof fetch;
  return asked;
};
const seasonBefore = { phase: "frontier", startsAt: "2026-12-02T12:00:00.000Z", endsAt: "2027-01-04T20:00:00.000Z" };
const thisSeason = {
  phase: "frontier",
  season: FRONTIER_SEASON,
  startsAt: "2027-01-07T20:00:00.000Z",
  endsAt: "2027-02-10T04:00:00.000Z",
};

test("production opens no game until its calendar's season has begun, and does from that second on", async () => {
  const asked = calendarHolds(thisSeason);
  setSystemTime(new Date("2027-01-07T19:59:59Z"));
  await expect(refuseBeforeTheOpening(environments.production)).rejects.toThrow(
    `Season ${FRONTIER_SEASON} opens 2027-01-07T20:00:00.000Z`,
  );
  setSystemTime(new Date("2027-01-07T20:00:00Z"));
  await refuseBeforeTheOpening(environments.production);
  setSystemTime(new Date("2027-02-11T00:00:00Z"));
  await refuseBeforeTheOpening(environments.production);
  expect(new Set(asked)).toEqual(new Set([`${environments.production.origin}/api/factory/calendar`]));
});

test("the season before, still in production's calendar, opens no game for the next one", async () => {
  setSystemTime(new Date("2027-01-01T12:00:00Z"));
  for (const phase of [seasonBefore, { ...seasonBefore, season: FRONTIER_SEASON - 1 }]) {
    calendarHolds(phase);
    await expect(refuseBeforeTheOpening(environments.production)).rejects.toThrow(
      `Season ${FRONTIER_SEASON} has no opening`,
    );
  }
});

test("dev opens its games at any time", async () => {
  setSystemTime(new Date("2027-01-01T12:00:00Z"));
  const asked = calendarHolds(thisSeason);
  await refuseBeforeTheOpening(environments.dev);
  expect(asked).toEqual([]);
});

test("opening a game waits for its run, and opening it again answers the same game without waiting", async () => {
  const asked: string[] = [];
  const answers = [run("queued"), run("running"), run("complete", 7)];
  const operator = async (path: string) => {
    asked.push(path);
    return answers.length > 1 ? answers.shift()! : answers[0]!;
  };
  expect(await openGame(operator, "testnet-games", {}, async () => {})).toBe(7);
  expect(await openGame(operator, "testnet-games", {}, async () => {})).toBe(7);
  expect(asked).toEqual([
    "testnet-games",
    "runs/madara.frontier/testnet-1",
    "runs/madara.frontier/testnet-1",
    "testnet-games",
  ]);
});

test("a run that failed stops the command by the game's name", async () => {
  await expect(openGame(async () => run("attention"), "testnet-games", {})).rejects.toThrow(
    "testnet-1 was not created",
  );
});
