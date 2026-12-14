import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { seatBlitzGames } from "./blitz-seating";

const io = vi.hoisted(() => ({ storage: vi.fn(), seat: vi.fn() }));
vi.mock("@realms-world/value-ledger/shard", async (original) => ({
  ...(await original<typeof import("@realms-world/value-ledger/shard")>()),
  ShardOperator: class {
    seatBlitzRoster = io.seat;
  },
}));
vi.mock("./shard-rpc", async (original) => ({
  ...(await original<typeof import("./shard-rpc")>()),
  ShardReader: class {
    head = async () => 10;
    header = async () => ({ timestamp: 100 });
    provider = () => ({ getStorageAt: io.storage });
  },
}));

const target = {
  chainId: "0x1",
  rpcUrl: "https://shard.test",
  gamesAddress: "0x10",
  firstRelease: 1,
  accountAddress: "0x20",
  privateKey: "0x1",
};
const game = (game_id: number, end_at = 900, mode = "blitz") => ({
  game_id,
  mode,
  clock: { end_at },
});

const herald = { games: [] as object[], seated: 0 };
const heraldAnswer = (url: URL) => {
  const [, , gameId] = url.pathname.split("/");
  if (!gameId)
    return { chain: target.chainId, world_address: target.gamesAddress, confirmed_block: 10, games: herald.games };
  const rows = (values: object[]) => values.map((value) => ({ key: "", value: { game_id: gameId, ...value } }));
  return {
    confirmed_block: 10,
    game_id: gameId,
    models: [{ model: "PlayerEntry", rows: rows(Array.from({ length: herald.seated }, () => ({}))) }],
  };
};
const run = () => seatBlitzGames(target, "https://herald.test");

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("fetch", async (url: string | URL) => Response.json(heraldAnswer(new URL(url))));
  Object.assign(herald, { games: [game(1)], seated: 0 });
  io.storage.mockResolvedValue("0x3");
});
afterEach(() => vi.unstubAllGlobals());

it("seats the recorded players without waiting for the start", async () => {
  expect(await run()).toEqual([]);
  expect(io.seat.mock.calls).toEqual([[1]]);
});

it("goes on with the players an earlier tick left, and sends nothing once everyone is seated", async () => {
  herald.seated = 2;
  await run();
  expect(io.seat.mock.calls).toEqual([[1]]);
  io.seat.mockClear();
  herald.seated = 3;
  await run();
  expect(io.seat).not.toHaveBeenCalled();
});

it("leaves a game that ended, one with no roster and a Frontier game", async () => {
  herald.games = [game(2, 100), game(3), game(4, 900, "frontier")];
  io.storage.mockResolvedValue("0x0");
  expect(await run()).toEqual([]);
  expect(io.storage).toHaveBeenCalledOnce();
  expect(io.seat).not.toHaveBeenCalled();
});

it("seats the other games when one fails or has no readable clock, and names each failed game", async () => {
  herald.games = [game(1, Number.NaN), game(2), game(3)];
  const error = new Error("shard_receipt_unavailable");
  io.seat.mockRejectedValueOnce(error);
  expect(await run()).toEqual([
    { game: 1, error: new Error("game_clock_missing") },
    { game: 2, error },
  ]);
  expect(io.seat.mock.calls).toEqual([[2], [3]]);
});
