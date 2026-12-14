import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NativeTileOccupier } from "../../../contracts/l3/world-native/schema/client.gen";
import { seatBlitzGames } from "./blitz-seating";

const io = vi.hoisted(() => ({ storage: vi.fn(), seat: vi.fn(), raise: vi.fn() }));
vi.mock("@realms-world/value-ledger/shard", async (original) => ({
  ...(await original<typeof import("@realms-world/value-ledger/shard")>()),
  ShardOperator: class {
    seatBlitzRoster = io.seat;
    raiseHyperstructure = io.raise;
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
const game = (game_id: number, start_settling_at: number, end_at = 900, mode = "blitz") => ({
  game_id,
  mode,
  clock: { start_settling_at, end_at },
});
const tile = (col: string, category: NativeTileOccupier) => ({ alt: false, col, row: "0x6", category });

const herald = { games: [] as object[], seated: 0, tiles: [] as object[] };
const heraldAnswer = (url: URL) => {
  const [, , gameId] = url.pathname.split("/");
  if (!gameId)
    return { chain: target.chainId, world_address: target.gamesAddress, confirmed_block: 10, games: herald.games };
  const rows = (values: object[]) => values.map((value) => ({ key: "", value: { game_id: gameId, ...value } }));
  return {
    confirmed_block: 10,
    game_id: gameId,
    models: [
      { model: "PlayerEntry", rows: rows(Array.from({ length: herald.seated }, () => ({}))) },
      { model: "TileOccupancy", rows: rows(herald.tiles) },
    ],
  };
};
const RESERVED = [
  tile("0x5", NativeTileOccupier.ReservedHyperstructure),
  tile("0x7", NativeTileOccupier.ReservedHyperstructure),
];
const run = () => seatBlitzGames(target, "https://herald.test");

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("fetch", async (url: string | URL) => Response.json(heraldAnswer(new URL(url))));
  Object.assign(herald, { games: [game(1, 100)], seated: 0, tiles: RESERVED });
  io.storage.mockResolvedValue("0x3");
});
afterEach(() => vi.unstubAllGlobals());

it("seats the recorded players once settling opens, then raises every reserved site", async () => {
  expect(await run()).toEqual([]);
  expect(io.seat.mock.calls).toEqual([[1]]);
  expect(io.raise.mock.calls).toEqual([
    [1, { alt: false, x: 5, y: 6 }],
    [1, { alt: false, x: 7, y: 6 }],
  ]);
  expect(io.seat.mock.invocationCallOrder[0]).toBeLessThan(io.raise.mock.invocationCallOrder[0]!);
});

it("sends only what an earlier tick left, and nothing once the board is ready", async () => {
  Object.assign(herald, { seated: 3, tiles: [tile("0x5", NativeTileOccupier.Hyperstructure), RESERVED[1]!] });
  await run();
  expect(io.seat).not.toHaveBeenCalled();
  expect(io.raise.mock.calls).toEqual([[1, { alt: false, x: 7, y: 6 }]]);
  io.raise.mockClear();
  herald.tiles = [tile("0x5", NativeTileOccupier.Hyperstructure)];
  await run();
  expect(io.raise).not.toHaveBeenCalled();
});

it("leaves a game whose settling is not open, one that ended, one with no roster and a Frontier game", async () => {
  herald.games = [game(1, 101), game(2, 50, 100), game(3, 100), game(4, 100, 900, "frontier")];
  io.storage.mockResolvedValue("0x0");
  expect(await run()).toEqual([]);
  expect(io.storage).toHaveBeenCalledOnce();
  expect(io.seat).not.toHaveBeenCalled();
});

it("seats the other games when one fails or has no readable clock, and names each failed game", async () => {
  herald.games = [game(1, Number.NaN), game(2, 100), game(3, 100)];
  const error = new Error("shard_receipt_unavailable");
  io.seat.mockRejectedValueOnce(error);
  expect(await run()).toEqual([
    { game: 1, error: new Error("game_clock_missing") },
    { game: 2, error },
  ]);
  expect(io.seat.mock.calls).toEqual([[2], [3]]);
});
