import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createBlitzRoutes } from "./blitz-routes";
import { D1LaunchStore } from "./store";
import { blitzQueueFixture, createLaunchTestDatabase, testChain, TEST_CHAIN } from "./test-database";

const ORIGIN = "https://play.realms.party";
const OPERATOR = { authorization: "Bearer operator-test-token", "content-type": "application/json" };
const START = Date.UTC(2026, 11, 20, 18, 30);
const MINUTE = 60_000;
const SIX = ["1", "2", "3", "4", "5", "6"];

let database: Awaited<ReturnType<typeof createLaunchTestDatabase>>;
beforeEach(async () => {
  database = await createLaunchTestDatabase();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(START);
});
afterEach(async () => {
  vi.useRealTimers();
  await database.close();
});

const identity = {
  origin: ORIGIN,
  authenticate: async (cookie: string) => (cookie.startsWith("player=") ? { realmsId: cookie.slice(7) } : null),
  accountForRealmsId: async (realmsId: string) => `0xa${realmsId}`,
};

const setup = (environment: "staging" | "production" = "staging", ratings: Record<string, number> = {}) => {
  const launches = new D1LaunchStore(database.db, testChain());
  const blitz = blitzQueueFixture(database.db, launches, environment, TEST_CHAIN, ratings);
  const app = createBlitzRoutes(blitz.queue, identity, "operator-test-token");
  const as = (player: string, method = "GET") =>
    app.request("/queue", { method, headers: { cookie: `player=${player}`, origin: ORIGIN } });
  const read = async (player: string, method = "GET") => {
    const response = await as(player, method);
    return { status: response.status, body: (await response.json()) as Record<string, any> };
  };
  const openWindow = (closesAt = START + 4 * 60 * MINUTE) =>
    app.request("/window", {
      method: "POST",
      headers: OPERATOR,
      body: JSON.stringify({ closesAt: new Date(closesAt).toISOString() }),
    });
  const pass = (at: number) => {
    vi.setSystemTime(at);
    return blitz.queue.runPass(at);
  };
  const rosters = async () => (await launches.list("madara.blitz")).map((run) => run.request.roster);
  return { ...blitz, app, launches, read, openWindow, pass, rosters };
};

const iso = (time: number) => new Date(time).toISOString();

test("a closed window refuses a join and names the next daily opening on dev, none on production", async () => {
  const dev = setup();
  vi.setSystemTime(Date.UTC(2026, 11, 20, 12));
  expect(await dev.read("1", "POST")).toEqual({ status: 409, body: { error: "window_closed" } });
  expect((await dev.read("1")).body).toEqual({
    window: { open: false, opensAt: iso(Date.UTC(2026, 11, 20, 18)), closesAt: null },
    place: null,
    match: null,
  });
  const production = setup("production");
  expect((await production.read("1")).body.window).toEqual({ open: false, opensAt: null, closesAt: null });
});

test("a player signed out, or posting from another site, is refused", async () => {
  const { app, openWindow } = setup();
  await openWindow();
  expect((await app.request("/queue")).status).toBe(401);
  const foreign = await app.request("/queue", {
    method: "POST",
    headers: { cookie: "player=1", origin: "https://x.example" },
  });
  expect(foreign.status).toBe(403);
});

test("joining puts the player in the queue once", async () => {
  const { read, openWindow, wakeMatcher } = setup();
  await openWindow();
  const place = { joinedAt: iso(START), found: 1, noMatch: false };
  expect((await read("1", "POST")).body.place).toEqual(place);
  vi.setSystemTime(START + MINUTE);
  expect((await read("1", "POST")).body.place).toEqual(place);
  expect(wakeMatcher).toHaveBeenCalledWith(START);
});

test("six people make a match and its game is queued with them, while a seventh waits however long it takes", async () => {
  const { read, openWindow, pass, rosters, armRegistrar } = setup();
  await openWindow();
  for (const player of [...SIX, "7"]) await read(player, "POST");
  expect(await pass(START)).toBe(START + 1_000);
  await pass(START);
  const startsAt = START + MINUTE;
  expect((await read("1")).body).toMatchObject({
    place: null,
    match: { chainId: TEST_CHAIN, gameId: null, startsAt: iso(startsAt) },
  });
  expect(await rosters()).toEqual([["0xa1", "0xa2", "0xa3", "0xa4", "0xa5", "0xa6"]]);
  expect(armRegistrar).toHaveBeenCalledWith(START);
  await pass(START + 10 * MINUTE);
  expect(await rosters()).toHaveLength(1);
  expect((await read("7")).body.place).toEqual({ joinedAt: iso(START), found: 1, noMatch: false });
});

test("players far apart in rating wait apart while the allowed gap widens, and from 3 minutes any gap matches", async () => {
  const ratings = { "0xa1": 1_000, "0xa2": 1_300, "0xa3": 1_600, "0xa4": 1_900, "0xa5": 2_200, "0xa6": 3_000 };
  const { read, openWindow, pass, rosters } = setup("staging", ratings);
  await openWindow();
  for (const player of SIX) await read(player, "POST");
  vi.setSystemTime(START + 29_000);
  expect((await read("1")).body.place.found).toBe(1);
  vi.setSystemTime(START + 30_000);
  expect((await read("1")).body.place.found).toBe(2);
  vi.setSystemTime(START + 2 * MINUTE);
  expect((await read("1")).body.place.found).toBe(3);
  await pass(START + 3 * MINUTE - 1_000);
  expect(await rosters()).toEqual([]);
  await pass(START + 3 * MINUTE);
  expect(await rosters()).toEqual([["0xa1", "0xa2", "0xa3", "0xa4", "0xa5", "0xa6"]]);
});

test("a player stops looking before a match, but not once matched, and cannot queue again while the match lasts", async () => {
  const { read, openWindow, pass } = setup();
  await openWindow();
  await read("1", "POST");
  expect((await read("1", "DELETE")).body.place).toBeNull();
  for (const player of SIX) await read(player, "POST");
  await pass(START);
  expect(await read("1", "DELETE")).toEqual({ status: 409, body: { error: "matched" } });
  expect(await read("1", "POST")).toEqual({ status: 409, body: { error: "in_match" } });
  vi.setSystemTime(START + 65 * MINUTE);
  expect((await read("1", "POST")).status).toBe(200);
});

test("at window close everyone still waiting is told no match was found", async () => {
  const { read, openWindow, pass, rosters } = setup();
  await openWindow(START + 10 * MINUTE);
  for (const player of ["1", "2", "3", "4", "5"]) await read(player, "POST");
  expect(await pass(START + 10 * MINUTE)).toBeNull();
  expect(await rosters()).toEqual([]);
  expect((await read("5")).body).toEqual({
    window: { open: false, opensAt: iso(Date.UTC(2026, 11, 21, 18)), closesAt: null },
    place: { joinedAt: iso(START), found: 0, noMatch: true },
    match: null,
  });
});

test("the game id shows once the launch Worker has created the game", async () => {
  const { read, openWindow, pass, launches } = setup();
  await openWindow();
  for (const player of SIX) await read(player, "POST");
  await pass(START);
  const [run] = await launches.list("madara.blitz");
  await database.db
    .prepare("UPDATE launch_runs SET status = 'complete', summary = ? WHERE id = ?")
    .bind(JSON.stringify({ gameId: 12 }), run!.id)
    .run();
  expect((await read("1")).body.match.gameId).toBe(12);
});

test("on dev the operator queues five test accounts, so one player alone makes a full match through the queue", async () => {
  const { app, read, openWindow, pass, rosters } = setup();
  const queueTestAccounts = () => app.request("/test-accounts", { method: "POST", headers: OPERATOR });
  expect(await (await queueTestAccounts()).json()).toEqual({ error: "window_closed" });
  expect((await app.request("/test-accounts", { method: "POST" })).status).toBe(403);
  await openWindow();
  expect(await (await queueTestAccounts()).json()).toEqual({ queued: true });
  expect((await read("1", "POST")).body.place.found).toBe(6);
  await pass(START);
  expect((await rosters()).map((roster) => roster?.toSorted())).toEqual([
    ["0xa1", "0xe51", "0xe52", "0xe53", "0xe54", "0xe55"],
  ]);
  expect((await queueTestAccounts()).status).toBe(409);

  const production = setup("production");
  const refused = await production.app.request("/test-accounts", { method: "POST", headers: OPERATOR });
  expect([refused.status, await refused.json()]).toEqual([404, { error: "dev_only" }]);
});

test("dev opens its window every day from 18:00 to 22:00 UTC, once, so an operator's early close holds", async () => {
  const dev = setup();
  await dev.queue.openDevWindow(Date.UTC(2026, 11, 20, 17, 59));
  expect((await dev.read("1")).body.window.open).toBe(false);
  await dev.queue.openDevWindow(START);
  expect((await dev.read("1")).body.window).toEqual({
    open: true,
    opensAt: null,
    closesAt: iso(Date.UTC(2026, 11, 20, 22)),
  });
  await dev.app.request("/window", { method: "DELETE", headers: OPERATOR });
  await dev.queue.openDevWindow(START + MINUTE);
  expect((await dev.read("1")).body.window.open).toBe(false);
  vi.setSystemTime(Date.UTC(2026, 11, 21, 18, 1));
  await dev.queue.openDevWindow(Date.now());
  expect((await dev.read("1")).body.window.open).toBe(true);

  const production = setup("production");
  await database.db.prepare("DELETE FROM blitz_window").run();
  await production.queue.openDevWindow(START);
  expect((await production.read("1")).body.window.open).toBe(false);
});
