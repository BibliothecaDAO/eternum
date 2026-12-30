import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { realmsAccountAddress, SEASON_ONE_ACCOUNT_CLASS_HASH } from "@realms-world/identity/account";
import { seasonGameName, testnetGameName } from "@bibliothecadao/types";

import { readEnrolledAccounts } from "./day-open";
import type { IdentityEnv } from "./env";
import { DAY_UNIT_SECONDS, GAME_ID, HOME, RELEASE, SEASON_START, snapshot, TODAY } from "./fixtures/shard-world";
import { enteredGamesOf, namedGame, shopAccessOf, shopEntitlementsOf, shopStandingOf } from "./shop-game";
import bindings from "../../../contracts/l3/world-native/schema/bindings.json";
import { nativeIdentifiers } from "../../../contracts/l3/world-native/schema/client.gen";
import { dayAtIndex } from "../../../packages/core/src/utils/days";
import { releaseLine } from "../../../packages/core/src/test-support/releases";
import { createTestD1 } from "../../../packages/value-ledger/test-support/d1";
import { migrationStatements } from "./workerd-harness";

vi.mock("./day-open", async (original) => ({
  ...(await original<typeof import("./day-open")>()),
  readEnrolledAccounts: vi.fn(),
}));

/** The shop's rule, read from a shard's games directory and its confirmed enrollment. Times are seconds. */
const CHAIN = "0x1";
const GUARDIAN_KEY = "0x123";
const UNIT = 7_200;
const START = 1_900_000_000;
const calendar = {
  seed: 0x5eedn,
  startMainAt: START,
  scheduledEndAt: START + 40 * UNIT,
  endAt: START + 40 * UNIT,
  dayUnitSeconds: UNIT,
};
const gameOf = (id: number, status = "Live", mode = "frontier") => ({
  game_id: id,
  name: seasonGameName(START),
  mode,
  status,
  clock: { start_main_at: START, scheduled_end_at: calendar.scheduledEndAt, end_at: calendar.endAt },
  expedition: { seed: calendar.seed.toString(), day_unit_seconds: UNIT },
});
const NOW = START + UNIT * 4;
const accountOf = (realmsId: string) => realmsAccountAddress(realmsId, SEASON_ONE_ACCOUNT_CLASS_HASH, GUARDIAN_KEY);

afterEach(() => vi.unstubAllGlobals());

beforeEach(() => {
  vi.mocked(readEnrolledAccounts).mockReset();
});

const envOn = async (games: unknown[], enrolled: string[] | Error) => {
  const db = createTestD1();
  await db.batch(migrationStatements().map((sql) => db.prepare(sql)));
  await db
    .prepare(`INSERT INTO "shards" ("slot", "url", "chainId") VALUES (1, 'https://shard.test', '${CHAIN}')`)
    .run();
  vi.mocked(readEnrolledAccounts).mockImplementation(async () => {
    if (enrolled instanceof Error) throw enrolled;
    return enrolled;
  });
  const fetchShard = (async () => Response.json({ chain: CHAIN, games })) as typeof fetch;
  const env = {
    ENVIRONMENT: "staging",
    DB: db,
    GUARDIAN: { devicePublicKey: async () => GUARDIAN_KEY },
  } as unknown as IdentityEnv;
  return { env, fetchShard };
};

const shopOn = async (games: unknown[], enrolled: string[] | Error, now = NOW) => {
  const { env, fetchShard } = await envOn(games, enrolled);
  return shopAccessOf(env, fetchShard, () => now);
};

it("lists every running Season game the account is enrolled in, and none it is not, nor a testnet game", async () => {
  const { env, fetchShard } = await envOn(
    [
      gameOf(1),
      gameOf(2),
      gameOf(3, "Ended"),
      gameOf(4, "Live", "blitz"),
      { ...gameOf(7), name: testnetGameName(START) },
    ],
    [accountOf("0xa1")],
  );
  const entered = enteredGamesOf(env, fetchShard, () => NOW);
  expect(await entered("0xa1")).toEqual([
    { chainId: CHAIN, gameId: 1 },
    { chainId: CHAIN, gameId: 2 },
  ]);
  expect(await entered("0xb2")).toEqual([]);
});

it("lists a Frontier game the account entered before its first day, and none that has ended", async () => {
  const settling = { ...gameOf(5), clock: { ...gameOf(5).clock, start_main_at: NOW + UNIT } };
  const ended = { ...gameOf(6), clock: { ...gameOf(6).clock, end_at: NOW - 1 } };
  const { env, fetchShard } = await envOn([settling, ended], [accountOf("0xa1")]);
  expect(await enteredGamesOf(env, fetchShard, () => NOW)("0xa1")).toEqual([{ chainId: CHAIN, gameId: 5 }]);
});

it("opens production purchases for an enrolled player exactly at season start", async () => {
  const { env, fetchShard } = await envOn([gameOf(1, "Registration")], [accountOf("0xa1")]);
  const game = { chainId: CHAIN, gameId: 1 };
  let now = START - 1;
  const access = shopAccessOf({ ...env, ENVIRONMENT: "production" }, fetchShard, () => now);
  expect(await access("0xa1", game)).toBe(false);
  now = START;
  expect(await access("0xa1", game)).toBe(true);
});

it("seats an enrolled player of an open season game on dev from before its first day until its end, and not after", async () => {
  const game = { chainId: CHAIN, gameId: 1 };
  for (const now of [START - UNIT, START, calendar.endAt - 1])
    expect(await (await shopOn([gameOf(1, "Registration")], [accountOf("0xa1")], now))("0xa1", game)).toBe(true);
  expect(await (await shopOn([gameOf(1)], [accountOf("0xa1")], calendar.endAt))("0xa1", game)).toBe(false);
});

it("seats no one who is not enrolled in that game, and no one in a game that is not an open season game", async () => {
  const access = await shopOn(
    [gameOf(1), gameOf(2, "Ended"), gameOf(3, "Live", "blitz"), { ...gameOf(4), name: testnetGameName(START) }],
    [accountOf("0xa1")],
  );
  expect(await access("0xb2", { chainId: CHAIN, gameId: 1 })).toBe(false);
  for (const gameId of [2, 3, 4, 9]) expect(await access("0xa1", { chainId: CHAIN, gameId })).toBe(false);
  expect(await access("0xa1", { chainId: "0x2", gameId: 1 })).toBe(false);
});

it("throws while the shard's enrollment cannot be read, never seating on a guess", async () => {
  const access = await shopOn([gameOf(1)], new Error("Herald 503"));
  await expect(access("0xa1", { chainId: CHAIN, gameId: 1 })).rejects.toThrow("Herald 503");
});

it("seats no one in a game the shard does not list, though its enrollment cannot be read", async () => {
  const access = await shopOn([gameOf(1)], new Error("Herald 404"));
  expect(await access("0xa1", { chainId: CHAIN, gameId: 9 })).toBe(false);
});

it("names a game by its chain and a positive whole id, or by nothing", () => {
  expect(namedGame("0x01", "7")).toEqual({ chainId: "0x1", gameId: 7 });
  expect(namedGame("0x1", 7)).toEqual({ chainId: "0x1", gameId: 7 });
  for (const [chain, game] of [
    [null, "1"],
    ["0x1", null],
    ["0x1", "0"],
    ["0x1", "zero"],
    ["0x1", true],
    ["not hex", "1"],
  ])
    expect(namedGame(chain, game)).toBeNull();
});

it("refuses to read entitlements in a game on a shard the directory does not list, instead of reading none held", async () => {
  const { env } = await envOn([gameOf(1)], [accountOf("0xa1")]);
  const read = shopEntitlementsOf(env, () => NOW);
  await expect(read("0xa1", { chainId: "0x2", gameId: 1 })).rejects.toThrow("shard_not_listed");
});

const HOME_ASPECT = 1;
const RIVAL_ASPECT = 2;
const boonOf = (aspect: number, day: number, boon: string | null, banes: Record<string, unknown>[] = []) => ({
  game_id: GAME_ID,
  aspect,
  day: String(day),
  boon,
  banes,
});
const seasonDay = (index: number) =>
  dayAtIndex(
    {
      seed: 1n,
      startMainAt: SEASON_START,
      scheduledEndAt: SEASON_START + 40 * DAY_UNIT_SECONDS,
      endAt: SEASON_START + 40 * DAY_UNIT_SECONDS,
      dayUnitSeconds: DAY_UNIT_SECONDS,
    },
    index,
  );

const heraldOf = (
  level: number,
  bosses: Record<string, unknown>[],
  claims: Record<string, unknown>[] = [],
  boons: Record<string, unknown>[] = [],
  blitzSeason: number | null = null,
) => {
  const { models, ...read } = snapshot(null, null, null, [], null);
  const own = models
    .find(({ model }) => model === "Structure")!
    .rows.filter(({ value }) => value.entity_id === HOME)
    .map((row) => ({
      ...row,
      value: { ...row.value, owner: accountOf("0xa1"), base: { ...(row.value.base as object), level } },
    }));
  const rows = {
    GameRelease: models.find(({ model }) => model === "GameRelease")!.rows,
    GameRegistry: models.find(({ model }) => model === "GameRegistry")!.rows,
    Structure: own,
    CurrentSeason:
      blitzSeason === null
        ? []
        : [{ key: "0x1", value: { family: nativeIdentifiers.family.BLITZ, season_game_id: blitzSeason } }],
    SliceRules: models.find(({ model }) => model === "SliceRules")!.rows,
    HomeAspect: [{ key: "0x1", value: { game_id: GAME_ID, home: HOME, aspect: HOME_ASPECT } }],
    BoonDay: boons.map((value, index) => ({ key: `0x${index + 1}`, value })),
    VeilBoss: bosses.map((value, index) => ({ key: `0x${index + 1}`, value })),
    BoonPackClaimed: claims.map((value, index) => ({ key: `0x${index + 1}`, value })),
    PackClaimed: [
      { key: "0x1", value: { game_id: GAME_ID, account: accountOf("0xa1"), pack_id: "City", claimed: true } },
    ],
    Seal: [],
  };
  return (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    if (url.pathname === "/manifest")
      return Response.json({ version: 1, releases: releaseLine(bindings.schemaIdentity, [RELEASE]) });
    const asked = url.searchParams.get("models")!.split(",") as (keyof typeof rows)[];
    return Response.json({ ...read, models: asked.map((model) => ({ model, rows: rows[model] })) });
  }) as typeof fetch;
};

const bossOf = (home: number, epoch: number, beaten: boolean) => ({
  game_id: GAME_ID,
  structure_id: String(home),
  epoch: String(epoch),
  kind: "Hydra",
  points: 12,
  troops_counted: "0",
  site_id: "0",
  beaten,
});

it("reads the Realm's castle level, and a Veil boss it beat on any day but none another Realm beat", async () => {
  const { env } = await envOn([], []);
  const standingWith = async (bosses: Record<string, unknown>[]) => {
    const herald = heraldOf(2, bosses);
    vi.stubGlobal("fetch", herald);
    return shopStandingOf(env, herald, () => NOW)("0xa1", { chainId: CHAIN, gameId: GAME_ID });
  };
  expect(await standingWith([bossOf(HOME, 3, false), bossOf(HOME + 1, 3, true)])).toEqual({
    castleLevel: 2,
    veilBossBeaten: false,
    boonDay: null,
    sellsSeasonItems: false,
  });
  expect(await standingWith([bossOf(HOME, 3, true), bossOf(HOME, 4, false)])).toMatchObject({ veilBossBeaten: true });
});

it.each([
  [GAME_ID, true],
  [GAME_ID + 1, false],
])("sells season items only in the game the open Blitz season names: season %s", async (season, sold) => {
  const { env } = await envOn([], []);
  const herald = heraldOf(1, [], [], [], season);
  vi.stubGlobal("fetch", herald);
  const standing = await shopStandingOf(env, herald, () => NOW)("0xa1", { chainId: CHAIN, gameId: GAME_ID });
  expect(standing.sellsSeasonItems).toBe(sold);
});

it("reads the Boon of the Realm's own Aspect for that game day alone, whatever Banes lie on it", async () => {
  const { env } = await envOn([], []);
  const boonDayAt = async (now: number, boons: Record<string, unknown>[]) => {
    const herald = heraldOf(1, [], [], boons);
    vi.stubGlobal("fetch", herald);
    return (await shopStandingOf(env, herald, () => now)("0xa1", { chainId: CHAIN, gameId: GAME_ID })).boonDay;
  };
  const today = seasonDay(TODAY);
  const won = [boonOf(HOME_ASPECT, TODAY, "Hunter")];
  const sameKindBane = [{ kind: "Hunter", sender: RIVAL_ASPECT }];
  expect(await boonDayAt(today.start - 1, won)).toBeNull();
  expect(await boonDayAt(today.start, won)).toBe(TODAY);
  expect(await boonDayAt(today.end - 1, won)).toBe(TODAY);
  expect(await boonDayAt(today.end, won)).toBeNull();
  expect(await boonDayAt(today.start, [boonOf(RIVAL_ASPECT, TODAY, "Hunter")])).toBeNull();
  expect(await boonDayAt(today.start, [boonOf(HOME_ASPECT, TODAY, null, sameKindBane)])).toBeNull();
  expect(await boonDayAt(today.start, [boonOf(HOME_ASPECT, TODAY, "Hunter", sameKindBane)])).toBe(TODAY);
  expect(await boonDayAt(SEASON_START - 1, won)).toBeNull();
});

it("reads what the account already took, a Boon's pack with its day", async () => {
  const { env } = await envOn([], []);
  const claim = { game_id: GAME_ID, account: accountOf("0xa1"), pack_id: "Boon", day: "12", claimed: true };
  vi.stubGlobal("fetch", heraldOf(1, [], [claim]));
  const read = shopEntitlementsOf(env, () => NOW);
  expect(await read("0xa1", { chainId: CHAIN, gameId: GAME_ID })).toEqual({
    sealHeld: false,
    claimedPacks: new Set(["City", "Boon:12"]),
  });
});
