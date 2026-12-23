import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { keepDeepPaid } from "./deep-upkeep";

const calls = vi.hoisted(() => ({ pay: vi.fn() }));
vi.mock("@realms-world/value-ledger/shard", async (original) => ({
  ...(await original<typeof import("@realms-world/value-ledger/shard")>()),
  ShardOperator: class {
    payDeep = calls.pay;
  },
}));
vi.mock("./shard-rpc", async (original) => ({
  ...(await original<typeof import("./shard-rpc")>()),
  ShardReader: class {
    head = async () => 10;
    header = async () => ({ timestamp: 60_000 });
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
const game = (game_id: number, status = "Live", end_at = 90_000) => ({
  game_id,
  mode: "frontier",
  status,
  clock: { end_at },
});
const paid: Record<number, { tick: string; seconds: string }> = {
  1: { tick: "0x3e3", seconds: "0x3c" },
  2: { tick: "0x3e2", seconds: "0x3c" },
  3: { tick: "0x2ea4", seconds: "0x5" },
  4: { tick: "0x2ea3", seconds: "0x5" },
};
const snapshotOf = (gameId: number) => ({
  confirmed_block: 10,
  game_id: String(gameId),
  models: [
    { model: "DeepTick", rows: [{ key: "0x1", value: { game_id: gameId, paid_tick: paid[gameId]!.tick } }] },
    {
      model: "SliceRules",
      rows: [
        { key: "0x1", value: { game_id: gameId, tick_config: { armies_tick_in_seconds: paid[gameId]!.seconds } } },
      ],
    },
  ],
});
const snapshotsRead: number[] = [];
const keep = (...games: ReturnType<typeof game>[]) => {
  vi.stubGlobal("fetch", async (address: string | URL) => {
    const snapshot = new URL(address).pathname.match(/^\/games\/(\d+)\/snapshot$/);
    if (!snapshot) return Response.json({ chain: "0x1", world_address: "0x10", confirmed_block: 10, games });
    snapshotsRead.push(Number(snapshot[1]));
    return Response.json(snapshotOf(Number(snapshot[1])));
  });
  return keepDeepPaid(target, "https://herald.test");
};

beforeEach(() => {
  calls.pay.mockReset();
  snapshotsRead.length = 0;
});
afterEach(() => vi.unstubAllGlobals());

it("pays once each Deep more than five minutes behind, at the season's own speed and at a faster one", async () => {
  expect(await keep(game(1), game(2), game(3), game(4))).toEqual([]);
  expect(calls.pay.mock.calls).toEqual([[2], [4]]);
});

it("leaves alone a game that has not started, one past its end and one already settled", async () => {
  expect(await keep(game(2, "Registration"), game(4, "Live", 60_000), game(3, "Settled"))).toEqual([]);
  expect(snapshotsRead).toEqual([]);
  expect(calls.pay).not.toHaveBeenCalled();
});

it("pays the other games when one fails, and names the failed game", async () => {
  const error = new Error("shard_receipt_unavailable");
  calls.pay.mockRejectedValueOnce(error);
  expect(await keep(game(2), game(4))).toEqual([{ game: 2, error }]);
  expect(calls.pay.mock.calls).toEqual([[2], [4]]);
});
