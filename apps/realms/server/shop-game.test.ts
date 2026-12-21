import { beforeEach, expect, it, vi } from "vitest";

import { realmsAccountAddress, SEASON_ONE_ACCOUNT_CLASS_HASH } from "@realms-world/identity/account";
import { seasonGameName, testnetGameName } from "@bibliothecadao/types";

import { readEnrolledAccounts } from "./day-open";
import type { IdentityEnv } from "./env";
import { enteredGamesOf, namedGame, shopAccessOf, shopEntitlementsOf } from "./shop-game";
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
  const env = { DB: db, GUARDIAN: { devicePublicKey: async () => GUARDIAN_KEY } } as unknown as IdentityEnv;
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

it("seats an enrolled player of an open season game from before its first day until its end, and not after", async () => {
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
