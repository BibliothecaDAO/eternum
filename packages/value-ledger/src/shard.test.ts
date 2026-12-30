import { gameRegistryRow } from "../../core/src/test-support/game-registry";
import { gamesAbi as abi, gamesEvent, response } from "../test-support/abi";
import { beforeEach, expect, it, vi } from "vitest";
import { shortString, ec, CallData } from "starknet";
import { ShardOperator } from "./shard";
import bindings from "../../../contracts/l3/world-native/schema/bindings.json";
import { encodeNativeCommand } from "@bibliothecadao/provider";

const rpc = vi.hoisted(() => ({
  chain: vi.fn(),
  block: vi.fn(),
  call: vi.fn(),
  receipt: vi.fn(),
  nonce: vi.fn(),
  execute: vi.fn(),
  signer: null as unknown,
}));
vi.mock("./rpc", () => ({
  rpcAt: () => ({
    getChainId: rpc.chain,
    getBlock: rpc.block,
    callContract: rpc.call,
    getTransactionReceipt: rpc.receipt,
    getNonceForAddress: rpc.nonce,
    getClassHashAt: async () => "0xabc",
    getClassByHash: async () => ({ abi }),
  }),
}));
vi.mock("starknet", async (original) => ({
  ...(await original<typeof import("starknet")>()),
  Account: vi.fn(function (options: { signer: unknown }) {
    rpc.signer = options.signer;
    return { execute: rpc.execute };
  }),
}));
const seatedAll = () => ({
  from_address: "0x10",
  ...gamesEvent("BatchProgress", { game_id: 7, actor: "0x20", tx_hash: "0xabc", remaining: 0 }),
});
beforeEach(() => {
  vi.clearAllMocks();
  rpc.chain.mockResolvedValue("0x1");
  rpc.block.mockResolvedValue({
    block_number: 10,
    block_hash: "0xa",
    timestamp: 100,
    status: "ACCEPTED_ON_L2",
  });
  rpc.call.mockImplementation(async (query) =>
    query.entrypoint === "l2_gas_bound"
      ? ["1000000"]
      : query.entrypoint === "game"
        ? response(
            abi,
            "game",
            gameRegistryRow({
              name: "0",
              start_settling_at: "0",
              start_main_at: "0",
              scheduled_end_at: "0",
              end_at: "0",
              seed: "0",
            }),
          )
        : ["2"],
  );
  rpc.execute.mockResolvedValue({ transaction_hash: "0xabc" });
  rpc.nonce.mockResolvedValue("0x7");
  rpc.receipt.mockResolvedValue({
    block_number: 11,
    block_hash: "0xb",
    finality_status: "ACCEPTED_ON_L2",
    isReverted: () => false,
    events: [seatedAll()],
  });
});
it("uses the fixed ordinary v3 play frame and a native three-felt device signature", async () => {
  const device = `0x${Buffer.from(crypto.getRandomValues(new Uint8Array(31))).toString("hex")}`;
  const operator = new ShardOperator({
    chainId: "0x1",
    rpcUrl: "https://shard.test",
    gamesAddress: "0x10",
    accountAddress: "0x20",
    privateKey: device,
  });
  await operator.seatBlitzRoster(7);
  expect(rpc.execute).toHaveBeenCalledWith(
    {
      contractAddress: "0x10",
      entrypoint: "play",
      calldata: ["7", "2", "1", "77"],
    },
    expect.objectContaining({
      tip: 0,
      paymasterData: [],
      accountDeploymentData: [],
      resourceBounds: {
        l1_gas: { max_amount: 0n, max_price_per_unit: 0n },
        l1_data_gas: { max_amount: 0n, max_price_per_unit: 0n },
        l2_gas: { max_amount: 1000000n, max_price_per_unit: 0n },
      },
    }),
  );
  expect(rpc.execute.mock.calls[0]![0].calldata).toEqual(
    new CallData(abi).compile("play", {
      game_id: 7,
      release_id: 2,
      command: ["77"],
    }),
  );
  const signed = await (rpc.signer as { signRaw(hash: string): Promise<string[]> }).signRaw("0x123");
  expect(signed).toHaveLength(3);
  expect(signed[0]).toBe(ec.starkCurve.getStarkKey(device));
});

it("rejects a successful invoke carrying the generated GameplayRejected event", async () => {
  rpc.receipt.mockResolvedValue({
    block_number: 11,
    finality_status: "ACCEPTED_ON_L2",
    isReverted: () => false,
    events: [
      {
        from_address: "0x10",
        ...gamesEvent("GameplayRejected", {
          version: 1,
          game_id: 7,
          actor: "0x20",
          tx_hash: "0xabc",
          status_class: shortString.encodeShortString("domain"),
          reason: "game not ended",
        }),
      },
    ],
  });
  const operator = new ShardOperator({
    chainId: "0x1",
    rpcUrl: "https://shard.test",
    gamesAddress: "0x10",
    accountAddress: "0x20",
    privateKey: "0x1",
  });
  await expect(operator.seatBlitzRoster(7)).rejects.toThrow("gameplay_refused:game not ended");
});

it.each([
  ["game has not ended", "resolves"],
  ["game not found", "gameplay_refused:game not found"],
])("pays the Deep of a running game with one play, and answers a refusal '%s' with %s", async (reason, outcome) => {
  rpc.receipt.mockResolvedValue({
    block_number: 11,
    finality_status: "ACCEPTED_ON_L2",
    isReverted: () => false,
    events: [
      {
        from_address: "0x10",
        ...gamesEvent("GameplayRejected", {
          version: 1,
          game_id: 7,
          actor: "0x20",
          tx_hash: "0xabc",
          status_class: shortString.encodeShortString("GAMEPLAY_REJECTED"),
          reason,
        }),
      },
    ],
  });
  const operator = new ShardOperator({
    chainId: "0x1",
    rpcUrl: "https://shard.test",
    gamesAddress: "0x10",
    accountAddress: "0x20",
    privateKey: "0x1",
  });
  const answer = await operator.payDeep(7).then(
    () => "resolves",
    (error: Error) => error.message,
  );
  expect(answer).toBe(outcome);
  expect(rpc.execute.mock.calls.map(([call]) => call.calldata.slice(3))).toEqual([
    encodeNativeCommand(bindings.commandAbi, { kind: "MarkGameSettled", value: undefined }),
  ]);
});

it("waits past a pre-confirmed receipt for the closed block", async () => {
  const preConfirmed = { finality_status: "PRE_CONFIRMED", isReverted: () => false, events: [] };
  const accepted = {
    block_number: 11,
    finality_status: "ACCEPTED_ON_L2",
    isReverted: () => false,
    events: [seatedAll()],
  };
  const operator = new ShardOperator({
    chainId: "0x1",
    rpcUrl: "https://shard.test",
    gamesAddress: "0x10",
    accountAddress: "0x20",
    privateKey: "0x1",
  });
  rpc.receipt.mockResolvedValueOnce(preConfirmed).mockResolvedValueOnce(accepted);
  await operator.seatBlitzRoster(7);
  expect(rpc.receipt).toHaveBeenCalledTimes(2);
});

it("credits a Seal through the generated Games ABI", async () => {
  const operator = new ShardOperator({
    chainId: "0x1",
    rpcUrl: "https://shard.test",
    gamesAddress: "0x10",
    accountAddress: "0x20",
    privateKey: "0x1",
  });
  await operator.admin("credit_seal", { game_id: 7, credit: { id: "0x5", account: "0x123" } });
  expect(rpc.execute).toHaveBeenCalledTimes(1);
  expect(rpc.execute.mock.calls[0]![0]).toEqual({
    contractAddress: "0x10",
    entrypoint: "credit_seal",
    calldata: ["7", "5", "291"],
  });
});

it("sends a player account its guardian-signed device removal under the shard's fixed gas bound", async () => {
  const operator = new ShardOperator({
    chainId: "0x1",
    rpcUrl: "https://shard.test",
    gamesAddress: "0x10",
    accountAddress: "0x20",
    privateKey: "0x1",
  });
  await operator.revokeDevice("0x123", "0xdead", ["0x5", "0x6"]);
  expect(rpc.execute).toHaveBeenCalledExactlyOnceWith(
    { contractAddress: "0x123", entrypoint: "revoke_device", calldata: ["0xdead", "0x5", "0x6"] },
    expect.objectContaining({
      tip: 0,
      resourceBounds: expect.objectContaining({ l2_gas: { max_amount: 1000000n, max_price_per_unit: 0n } }),
    }),
  );
});

it("joins a player's device through Games as soon as it is executed, and a join lost for 5 s leaves its place to the next", async () => {
  vi.useFakeTimers();
  try {
    const operator = new ShardOperator({
      chainId: "0x1",
      rpcUrl: "https://shard.test",
      gamesAddress: "0x10",
      accountAddress: "0x80",
      privateKey: "0x1",
    });
    rpc.receipt.mockRejectedValue(new Error("transaction_not_found"));
    const lost = expect(operator.joinDevice("0x4dcc", "0xdead", ["0x5", "0x6"])).rejects.toThrow(
      "shard_receipt_unavailable",
    );
    await vi.advanceTimersByTimeAsync(5_000);
    await lost;
    rpc.receipt.mockResolvedValue({ finality_status: "PRE_CONFIRMED", isReverted: () => false, events: [] });
    await operator.joinDevice("0x4dcc", "0xdead", ["0x5", "0x6"]);
    const join = { contractAddress: "0x10", entrypoint: "join", calldata: ["0x4dcc", "0xdead", "0x5", "0x6"] };
    expect(rpc.execute.mock.calls.map(([call, { nonce }]) => [call, nonce])).toEqual([
      [join, 7n],
      [join, 7n],
    ]);
  } finally {
    vi.useRealTimers();
  }
});

it("credits a direct shop pack through the generated Games ABI", async () => {
  const operator = new ShardOperator({
    chainId: "0x1",
    rpcUrl: "https://shard.test",
    gamesAddress: "0x10",
    accountAddress: "0x20",
    privateKey: "0x1",
  });
  await operator.admin("credit_pack", {
    game_id: 7,
    credit: {
      id: "0x99",
      account: "0x123",
      pack_id: 4,
    },
  });
  expect(rpc.execute).toHaveBeenCalledTimes(1);
  expect(rpc.execute.mock.calls[0]![0]).toEqual({
    contractAddress: "0x10",
    entrypoint: "credit_pack",
    calldata: ["7", "153", "291", "4"],
  });
  await operator.admin("credit_seal", {
    game_id: 7,
    credit: {
      id: "0xaa",
      account: "0x123",
    },
  });
  expect(rpc.execute).toHaveBeenCalledTimes(2);
  expect(rpc.execute.mock.calls[1]![0]).toEqual({
    contractAddress: "0x10",
    entrypoint: "credit_seal",
    calldata: ["7", "170", "291"],
  });
});

it("settles an ended game one batch at a time until it reads settled, and sends nothing for a settled game", async () => {
  const batches = [3, 0];
  let settled = false;
  const game = () =>
    response(
      abi,
      "game",
      gameRegistryRow({
        name: "0",
        settled,
        start_settling_at: "0",
        start_main_at: "0",
        scheduled_end_at: "0",
        end_at: "0",
        seed: "0",
      }),
    );
  const views = rpc.call.getMockImplementation()!;
  rpc.call.mockImplementation(async (query) => (query.entrypoint === "game" ? game() : views(query)));
  rpc.receipt.mockImplementation(async () => {
    const remaining = batches.shift()!;
    settled = remaining === 0;
    return {
      block_number: 11,
      finality_status: "ACCEPTED_ON_L2",
      isReverted: () => false,
      events: [
        {
          from_address: "0x10",
          ...gamesEvent("BatchProgress", { game_id: 7, actor: "0x20", tx_hash: "0xabc", remaining }),
        },
      ],
    };
  });
  const operator = new ShardOperator({
    chainId: "0x1",
    rpcUrl: "https://shard.test",
    gamesAddress: "0x10",
    accountAddress: "0x20",
    privateKey: "0x1",
  });
  await operator.settleGame(7);
  expect(rpc.execute).toHaveBeenCalledTimes(2);
  for (const [call] of rpc.execute.mock.calls)
    expect(call.calldata.slice(3)).toEqual(
      encodeNativeCommand(bindings.commandAbi, { kind: "MarkGameSettled", value: undefined }),
    );
  await operator.settleGame(7);
  expect(rpc.execute).toHaveBeenCalledTimes(2);
});

it("seats a Blitz roster batch after batch until none is left", async () => {
  const batches = [2, 1, 0];
  rpc.receipt.mockImplementation(async () => ({
    block_number: 11,
    finality_status: "ACCEPTED_ON_L2",
    isReverted: () => false,
    events: [
      {
        from_address: "0x10",
        ...gamesEvent("BatchProgress", { game_id: 7, actor: "0x20", tx_hash: "0xabc", remaining: batches.shift()! }),
      },
    ],
  }));
  const operator = new ShardOperator({
    chainId: "0x1",
    rpcUrl: "https://shard.test",
    gamesAddress: "0x10",
    accountAddress: "0x20",
    privateKey: "0x1",
  });
  await operator.seatBlitzRoster(7);
  expect(rpc.execute.mock.calls.map(([call]) => call.calldata)).toEqual(Array(3).fill(["7", "2", "1", "77"]));
});

it("refuses a settlement batch that reports nothing left while the game still reads unsettled", async () => {
  rpc.receipt.mockResolvedValue({
    block_number: 11,
    finality_status: "ACCEPTED_ON_L2",
    isReverted: () => false,
    events: [
      {
        from_address: "0x10",
        ...gamesEvent("BatchProgress", { game_id: 7, actor: "0x20", tx_hash: "0xabc", remaining: 0 }),
      },
    ],
  });
  const operator = new ShardOperator({
    chainId: "0x1",
    rpcUrl: "https://shard.test",
    gamesAddress: "0x10",
    accountAddress: "0x20",
    privateKey: "0x1",
  });
  await expect(operator.settleGame(7)).rejects.toThrow("point_settlement_not_complete");
});
it("refuses an administrative argument the Games ABI does not name", async () => {
  const operator = new ShardOperator({
    chainId: "0x1",
    rpcUrl: "https://shard.test",
    gamesAddress: "0x10",
    accountAddress: "0x20",
    privateKey: "0x12345",
  });
  await expect(operator.admin("apply_release", { game_id: 1, release_id: 2, preset_id: 7 })).rejects.toThrow(
    "shard_argument_unknown:preset_id",
  );
  await expect(operator.admin("create_game", { params: { name: "0x1", roster: [] } })).rejects.toThrow(
    "shard_argument_unknown:roster",
  );
  expect(rpc.execute).not.toHaveBeenCalled();
});

it("sends a signer's transactions one after another with consecutive nonces, without waiting for the one before to close", async () => {
  let confirm!: () => void;
  const confirmed = new Promise<void>((resolve) => {
    confirm = resolve;
  });
  const accepted = { block_number: 11, finality_status: "ACCEPTED_ON_L2", isReverted: () => false, events: [] };
  rpc.receipt.mockImplementationOnce(async () => {
    await confirmed;
    return accepted;
  });
  const operator = (accountAddress: string) =>
    new ShardOperator({
      chainId: "0x1",
      rpcUrl: "https://shard.test",
      gamesAddress: "0x10",
      accountAddress,
      privateKey: "0x1",
    });
  const sent = () => rpc.execute.mock.calls.map(([call, details]) => [call.calldata[1], details.nonce]);
  const first = operator("0x40").admin("credit_seal", { game_id: 7, credit: { id: "0x1", account: "0x1" } });
  await vi.waitFor(() => expect(rpc.receipt).toHaveBeenCalledTimes(1));
  const second = operator("0x40").admin("credit_seal", { game_id: 7, credit: { id: "0x2", account: "0x2" } });
  await second;
  await operator("0x50").admin("credit_seal", { game_id: 7, credit: { id: "0x3", account: "0x3" } });
  expect(await operator("0x40").view("game_release", [7])).toBe(2n);
  expect(sent()).toEqual([
    ["1", 7n],
    ["2", 8n],
    ["3", 7n],
  ]);
  confirm();
  await first;
  rpc.execute.mockRejectedValueOnce(new Error("shard_unavailable"));
  await expect(
    operator("0x40").admin("credit_seal", { game_id: 7, credit: { id: "0x4", account: "0x4" } }),
  ).rejects.toThrow("shard_unavailable");
  rpc.nonce.mockResolvedValue("0x8");
  await operator("0x40").admin("credit_seal", { game_id: 7, credit: { id: "0x5", account: "0x5" } });
  expect(sent().slice(3)).toEqual([
    ["4", 9n],
    ["5", 8n],
  ]);
});

it("reads the nonce again once a sent transaction never closes, so the next send fills its place", async () => {
  vi.useFakeTimers();
  try {
    const operator = new ShardOperator({
      chainId: "0x1",
      rpcUrl: "https://shard.test",
      gamesAddress: "0x10",
      accountAddress: "0x60",
      privateKey: "0x1",
    });
    rpc.receipt.mockRejectedValue(new Error("transaction_not_found"));
    const lost = expect(
      operator.admin("credit_seal", { game_id: 7, credit: { id: "0x1", account: "0x1" } }),
    ).rejects.toThrow("shard_receipt_unavailable");
    await vi.advanceTimersByTimeAsync(30_000);
    await lost;
    rpc.receipt.mockResolvedValue({
      block_number: 11,
      finality_status: "ACCEPTED_ON_L2",
      isReverted: () => false,
      events: [],
    });
    await operator.admin("credit_seal", { game_id: 7, credit: { id: "0x2", account: "0x2" } });
    expect(rpc.execute.mock.calls.map(([, details]) => details.nonce)).toEqual([7n, 7n]);
  } finally {
    vi.useRealTimers();
  }
});

it("keeps the nonce order past a credit the chain refuses, since its reverted transaction took its nonce", async () => {
  const operator = new ShardOperator({
    chainId: "0x1",
    rpcUrl: "https://shard.test",
    gamesAddress: "0x10",
    accountAddress: "0x70",
    privateKey: "0x1",
  });
  rpc.receipt.mockResolvedValueOnce({
    block_number: 11,
    finality_status: "ACCEPTED_ON_L2",
    isReverted: () => true,
    revert_reason: "game ended",
    events: [],
  });
  await expect(operator.admin("credit_seal", { game_id: 7, credit: { id: "0x1", account: "0x1" } })).rejects.toThrow(
    "shard_invoke_reverted",
  );
  await operator.admin("credit_seal", { game_id: 7, credit: { id: "0x2", account: "0x2" } });
  expect(rpc.execute.mock.calls.map(([, details]) => details.nonce)).toEqual([7n, 8n]);
});
