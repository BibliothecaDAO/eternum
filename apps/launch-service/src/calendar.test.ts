import { Effect } from "effect";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { frontierSeasonAt } from "../../../config/source/frontier/season";
import { isSeasonGame } from "../../../packages/types/src/constants/seasons";
import { D1CalendarStore } from "./calendar-store";
import { runLaunchSchedule } from "./schedule";
import { frontierSeasonRequest } from "./schemas";
import type { IsSeasonOver } from "./season-game";
import type { SeasonWait } from "./season-release";
import { D1LaunchStore } from "./store";
import { createLaunchTestDatabase, seasonStillRuns, TEST_CHAIN, testChain } from "./test-database";
import { day, frontierSeasonEnd } from "./test-dates";

let database: D1Database;
beforeEach(async () => {
  database = await createLaunchTestDatabase();
});
afterEach(() => {
  vi.restoreAllMocks();
});

const stores = ({
  isSeasonOver = seasonStillRuns,
  wait = null,
}: { isSeasonOver?: IsSeasonOver; wait?: SeasonWait | null } = {}) => {
  const launches = new D1LaunchStore(database, testChain());
  const calendar = new D1CalendarStore(database, isSeasonOver);
  const tick = (now: Date) => {
    vi.spyOn(Date, "now").mockReturnValue(now.getTime());
    return Effect.runPromise(runLaunchSchedule(launches, calendar, async () => wait));
  };
  return { launches, calendar, tick };
};

test.each([1, 2, 10])("the calendar creates a %i-bag Frontier game once with the operator’s dates", async (bags) => {
  const { launches, calendar, tick } = stores();
  const season = {
    phase: "frontier" as const,
    startsAt: day(0).toISOString(),
    endsAt: frontierSeasonEnd(day(0), bags),
  };
  await calendar.set(season, Date.now());

  await tick(day(-1, 23, 59));
  expect(await launches.list("madara.frontier")).toEqual([]);
  await tick(day(0));
  await tick(day(0, 0, 1));
  await tick(day(70, 0, 1));
  const runs = await launches.list("madara.frontier");
  expect(runs).toHaveLength(1);
  expect(runs[0]).toMatchObject({
    name: `frontier-${day(0).getTime() / 1_000}`,
    request: {
      gameStartTime: season.startsAt,
      durationSeconds: (Date.parse(season.endsAt) - Date.parse(season.startsAt)) / 1000,
    },
  });
});

test("Season 2's own dates open a game the launcher takes for the season, numbered 2", async () => {
  const { launches, calendar, tick } = stores();
  const opening = new Date("2027-01-07T20:00:00Z");
  const { season } = await calendar.set(
    { phase: "frontier", startsAt: opening.toISOString(), endsAt: "2027-02-10T04:00:00.000Z" },
    Date.parse("2027-01-02T00:00:00Z"),
  );
  expect(season).toBe(2);

  await tick(opening);
  const [game] = await launches.list("madara.frontier");
  expect(game!.name).toBe("frontier-1799352000");
  expect(isSeasonGame(game!.name)).toBe(true);
});

const seasonFrom = (startsAt: string) => ({
  phase: "frontier" as const,
  season: frontierSeasonAt(Date.parse(startsAt)),
  startsAt,
  endsAt: frontierSeasonEnd(startsAt),
});

const launchedSeason = async (options: Parameters<typeof stores>[0] = {}) => {
  const made = stores(options);
  const played = seasonFrom("2027-01-02T00:00:00.000Z");
  await made.calendar.set(played, Date.parse("2026-12-01T00:00:00Z"));
  await made.launches.schedule(frontierSeasonRequest(played));
  return { ...made, played, during: Date.parse("2027-01-15T00:00:00Z") };
};

test("a season moves until its game is launched, even once its start has come", async () => {
  const { calendar, launches } = stores();
  const first = seasonFrom("2027-01-01T00:00:00.000Z");
  await calendar.set(first, Date.parse("2026-12-01T00:00:00Z"));
  const moved = seasonFrom("2027-01-02T00:00:00.000Z");
  expect(await calendar.set(moved, Date.parse("2026-12-01T00:00:00Z"))).toEqual(moved);
  const late = seasonFrom("2027-01-04T00:00:00.000Z");
  expect(await calendar.set(late, Date.parse("2027-01-02T06:00:00Z"))).toEqual(late);
  expect(await calendar.list()).toMatchObject([late]);
  expect(await launches.list("madara.frontier")).toEqual([]);
});

test("the calendar numbers a season by its start, as the game's own list does, whatever number is sent", async () => {
  const { calendar } = stores();
  const numbered = async (startsAt: string) =>
    (await calendar.set({ ...seasonFrom(startsAt), ...{ season: 9 } }, Date.parse("2026-12-01T00:00:00Z"))).season;
  expect(await numbered("2026-12-13T00:00:00.000Z")).toBe(1);
  expect(await numbered("2026-12-14T00:00:00.000Z")).toBe(2);
  expect((await calendar.list()).map(({ season }) => season)).toEqual([2]);
});

test("a season keeps the day it was announced when its dates move, and the next season takes its own", async () => {
  const { calendar } = stores();
  const announced = async (startsAt: string, at: string) => {
    await calendar.set(seasonFrom(startsAt), Date.parse(at));
    return (await calendar.list())[0]!.announcedAt;
  };
  const first = "2026-11-20T09:00:00.000Z";
  expect(await announced("2026-12-01T00:00:00.000Z", first)).toBe(first);
  expect(await announced("2026-12-03T00:00:00.000Z", "2026-11-25T09:00:00.000Z")).toBe(first);
  const second = "2026-12-01T09:00:00.000Z";
  expect(await announced("2027-01-02T00:00:00.000Z", second)).toBe(second);
  expect(await announced("2027-01-04T00:00:00.000Z", "2026-12-21T09:00:00.000Z")).toBe(second);
});

test("a running season keeps its start and its end", async () => {
  const { calendar, played, during } = await launchedSeason();
  for (const change of [{ startsAt: "2027-01-03T00:00:00.000Z" }, { endsAt: frontierSeasonEnd(played.startsAt, 3) }])
    await expect(calendar.set({ ...played, ...change }, during)).rejects.toThrow("keeps its dates");
  expect(await calendar.set(played, during)).toEqual(played);
  expect(await calendar.list()).toMatchObject([played]);
});

test("a season won before its planned end frees the calendar for the next one", async () => {
  const asked: unknown[] = [];
  const { calendar, played, during } = await launchedSeason({
    isSeasonOver: async (season, now) => {
      asked.push([season, now]);
      return true;
    },
  });
  const next = seasonFrom("2027-02-01T00:00:00.000Z");
  expect(await calendar.set(next, during)).toEqual(next);
  expect(await calendar.list()).toMatchObject([next]);
  expect(asked).toContainEqual([
    { chainId: TEST_CHAIN, name: `frontier-${Date.parse(played.startsAt) / 1_000}` },
    during,
  ]);
});

test("a season past its planned end frees the calendar without asking its game", async () => {
  const { calendar, played } = await launchedSeason({
    isSeasonOver: async () => {
      throw new Error("not asked");
    },
  });
  const next = seasonFrom("2027-04-01T00:00:00.000Z");
  expect(await calendar.set(next, Date.parse(played.endsAt))).toEqual(next);
});

test("the calendar keeps a season whose game cannot be read", async () => {
  const { calendar, played, during } = await launchedSeason({
    isSeasonOver: async () => {
      throw new Error("herald_unavailable");
    },
  });
  await expect(calendar.set(seasonFrom("2027-02-01T00:00:00.000Z"), during)).rejects.toThrow("herald_unavailable");
  expect(await calendar.list()).toMatchObject([played]);
});

test.each(["season_rules_not_deployed", "season_release_not_open"] as const)(
  "a season whose start has come waits out loud while %s, then opens once its release is there",
  async (wait) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const waiting = stores({ wait });
    const due = seasonFrom(day(0).toISOString());
    await waiting.calendar.set(due, Date.now());
    await waiting.tick(day(0));
    await waiting.tick(day(0, 0, 1));
    expect(await waiting.launches.list("madara.frontier")).toEqual([]);
    expect(log.mock.calls).toEqual(
      Array(2).fill(["season_waits_for_its_release", expect.objectContaining({ ...due, wait })]),
    );
    await stores().tick(day(0, 0, 2));
    expect(await waiting.launches.list("madara.frontier")).toMatchObject([
      { name: `frontier-${day(0).getTime() / 1_000}` },
    ]);
  },
);

test("a season launched on one chain is never opened again on another", async () => {
  const { calendar, played, during } = await launchedSeason();
  const elsewhere = new D1LaunchStore(database, testChain("0x2"));
  vi.spyOn(Date, "now").mockReturnValue(during);
  await Effect.runPromise(runLaunchSchedule(elsewhere, calendar, async () => null));
  expect(await elsewhere.list("madara.frontier")).toEqual([]);
  expect(await calendar.list()).toMatchObject([played]);
});

test.each([0.5, 1.5, 9.3])("accepts %s bags without rounding the operator's end", async (bags) => {
  const { calendar } = stores();
  const startsAt = day(0).toISOString();
  const bagMs = Date.parse(frontierSeasonEnd(startsAt, 1)) - Date.parse(startsAt);
  const endsAt = new Date(Date.parse(startsAt) + bags * bagMs).toISOString();
  const phase = { phase: "frontier" as const, startsAt, endsAt };
  expect(await calendar.set(phase, Date.now())).toMatchObject(phase);
  expect(await calendar.list()).toMatchObject([phase]);
});

test("refuses a zero-length season without writing", async () => {
  const { calendar } = stores();
  const startsAt = day(0).toISOString();
  await expect(calendar.set({ phase: "frontier", startsAt, endsAt: startsAt }, Date.now())).rejects.toThrow(
    "end after",
  );
  expect(await calendar.list()).toEqual([]);
});

test("refuses a Frontier start off the armies tick", async () => {
  const { calendar } = stores();
  const offTick = new Date(day(0).getTime() + 1_000);
  await expect(
    calendar.set(
      { phase: "frontier", startsAt: offTick.toISOString(), endsAt: frontierSeasonEnd(offTick, 2) },
      Date.now(),
    ),
  ).rejects.toThrow("starts on a 60 s tick");
  expect(await calendar.list()).toEqual([]);
});

const enteredWindow = {
  startsAt: "2000-01-01T07:00:00.000Z",
  endsAt: frontierSeasonEnd("2000-01-01T07:00:00.000Z", 2),
};

test("opening the Frontier phase after its start schedules its season on the next tick", async () => {
  const now = Date.parse("2000-01-01T18:00:00Z");
  vi.spyOn(Date, "now").mockReturnValue(now);
  const { calendar, launches, tick } = stores();
  const entered = { phase: "frontier" as const, ...enteredWindow };
  expect(await calendar.set(entered, now)).toMatchObject(entered);
  await tick(new Date(now));
  expect(await launches.list("madara.frontier")).toMatchObject([
    { request: { gameStartTime: enteredWindow.startsAt, durationSeconds: 160 * 3600 } },
  ]);
});

test.each([0, 1000])("an unset Frontier phase refuses at or beyond its end (%i ms)", async (elapsed) => {
  const { calendar } = stores();
  await expect(
    calendar.set({ phase: "frontier", ...enteredWindow }, Date.parse(enteredWindow.endsAt) + elapsed),
  ).rejects.toThrow("A phase must end in the future");
  expect(await calendar.list()).toEqual([]);
});

test("schedule failures log the fixed underlying code", async () => {
  const { calendar, tick } = stores();
  vi.spyOn(calendar, "list").mockRejectedValue(new Error("ledger_head_unconfirmed: Bearer secret-value"));
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  await tick(day(1));
  expect(log).toHaveBeenCalledWith(
    "launch_schedule_step_failed",
    expect.objectContaining({ code: "ledger_head_unconfirmed" }),
  );
  expect(JSON.stringify(log.mock.calls)).not.toContain("secret-value");
});
