import { beforeEach, expect, it, vi } from "vitest";
import { keepDeepPaid } from "./deep-upkeep";

const calls = vi.hoisted(() => ({ games: vi.fn(), snapshot: vi.fn(), pay: vi.fn() }));
vi.mock("@realms-world/value-ledger/shard", async (original) => ({
  ...(await original<typeof import("@realms-world/value-ledger/shard")>()),
  ShardOperator: class {
    payDeep = calls.pay;
  },
}));
vi.mock("./shard-rpc", async (original) => ({
  ...(await original<typeof import("./shard-rpc")>()),
  ShardReader: class {
    header = async () => ({ timestamp: 60_000 });
  },
}));
vi.mock("./frontier-games", () => ({ readFrontierGames: calls.games }));
vi.mock("./shard-snapshot", async (original) => ({
  ...(await original<typeof import("./shard-snapshot")>()),
  readConfirmedSnapshot: calls.snapshot,
}));

const target = {
  chainId: "0x1",
  rpcUrl: "https://shard.test",
  gamesAddress: "0x10",
  firstRelease: 1,
  accountAddress: "0x20",
  privateKey: "0x1",
};
const game = (game_id: number, status = "Live", end_at = 90_000) => ({ game_id, status, clock: { end_at } });
const paid: Record<number, { tick: string; seconds: string }> = {
  1: { tick: "0x3e3", seconds: "0x3c" },
  2: { tick: "0x3e2", seconds: "0x3c" },
  3: { tick: "0x2ea4", seconds: "0x5" },
  4: { tick: "0x2ea3", seconds: "0x5" },
};
const keep = (...games: ReturnType<typeof game>[]) => {
  calls.games.mockResolvedValue({ confirmedBlock: 10, games });
  return keepDeepPaid(target, "https://herald.test");
};

beforeEach(() => {
  vi.clearAllMocks();
  calls.snapshot.mockImplementation(async (_connection, _url, gameId: number) => ({
    models: [
      { model: "DeepTick", rows: [{ value: { paid_tick: paid[gameId]!.tick } }] },
      { model: "SliceRules", rows: [{ value: { tick_config: { armies_tick_in_seconds: paid[gameId]!.seconds } } }] },
    ],
  }));
});

it("pays once each Deep more than five minutes behind, at the season's own speed and at a faster one", async () => {
  expect(await keep(game(1), game(2), game(3), game(4))).toEqual([]);
  expect(calls.pay.mock.calls).toEqual([[2], [4]]);
});

it("leaves alone a game that has not started, one past its end and one already settled", async () => {
  expect(await keep(game(2, "Registration"), game(4, "Live", 60_000), game(2, "Settled"))).toEqual([]);
  expect(calls.snapshot).not.toHaveBeenCalled();
  expect(calls.pay).not.toHaveBeenCalled();
});

it("pays the other games when one fails, and names the failed game", async () => {
  const error = new Error("shard_receipt_unavailable");
  calls.pay.mockRejectedValueOnce(error);
  expect(await keep(game(2), game(4))).toEqual([{ game: 2, error }]);
  expect(calls.pay.mock.calls).toEqual([[2], [4]]);
});
