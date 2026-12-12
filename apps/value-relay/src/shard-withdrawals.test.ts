const testSignature = { r: "0x123", s: "0x456" };
import { hash, shortString } from "starknet";
import { ledgerCall } from "../../../packages/value-ledger/test-support/ledger-abi";
import { gamesAbi, gamesEventAbi as abi, withdrawalEvent } from "../../../packages/value-ledger/test-support/abi";
import { Effect } from "effect";
import { beforeEach, expect, it, vi } from "vitest";
import { ShardReader, shardConnection } from "./shard-rpc";
import { shardWithdrawalPorts } from "./shard-withdrawals";
import { RelayFailure } from "./ports";
import { SHARD_PAGE_BLOCKS } from "./shard-page";
import { frontierPayment } from "./adapters";
import { releaseLine } from "../../../packages/core/src/test-support/releases";

const rpc = vi.hoisted(() => ({
  classHash: vi.fn(),
  chain: vi.fn(),
  header: vi.fn(),
  block: vi.fn(),
  hashes: vi.fn(),
  events: vi.fn(),
  contract: vi.fn(),
  receipt: vi.fn(),
  call: vi.fn(),
  batch: vi.fn(),
}));
vi.mock("../../../packages/value-ledger/src/rpc", async (original) => ({
  ...(await original<typeof import("../../../packages/value-ledger/src/rpc")>()),
  // A batch of header reads answers each call as the node's single read would.
  rpcBatch: async (url: string, method: string, calls: { block_id: { block_number: number } }[]) => {
    rpc.batch(url, method, calls.length);
    return Promise.all(calls.map(({ block_id }) => rpc.header(block_id.block_number)));
  },
  rpcAt: () => ({
    getEvents: rpc.events,
    getChainId: rpc.chain,
    getBlock: rpc.header,
    getBlockWithReceipts: rpc.block,
    getBlockWithTxHashes: rpc.hashes,
    getClassHashAt: rpc.classHash,
    getClassByHash: rpc.contract,
    getTransactionReceipt: rpc.receipt,
    callContract: rpc.call,
  }),
}));
const address = "0x10";
const event = () => ({ from_address: address, ...withdrawalEvent(7, "0xabc", "0x123", 17) });
const receipt = () => ({
  transaction_hash: "0xabc",
  block_number: 10,
  block_hash: "0xa",
  execution_status: "SUCCEEDED",
  finality_status: "ACCEPTED_ON_L2",
  events: [event()],
});
const emitted = () => ({ ...event(), transaction_hash: "0xabc", block_number: 10, block_hash: "0xa" });
const header = { block_number: 10, block_hash: "0xa", parent_hash: "0x9", timestamp: 1000, status: "ACCEPTED_ON_L2" };
const fixture = () => {
  const reader = new ShardReader({
    chainId: "0x1",
    rpcUrl: "https://shard.test/rpc",
    gamesAddress: address,
    firstRelease: 1,
  });
  const bindings = {
    realmsIdForAccount: vi.fn(async (_account: string): Promise<string | null> => "0x2"),
    frontierSeason: vi.fn(() => Effect.succeed(3)),
  };
  return { reader, bindings, ports: shardWithdrawalPorts(reader, bindings) };
};
let classVersion = 0;
beforeEach(() => {
  vi.clearAllMocks();
  rpc.classHash.mockResolvedValue(`0x${(++classVersion).toString(16)}`);
  rpc.chain.mockResolvedValue("0x1");
  rpc.header.mockResolvedValue(header);
  rpc.contract.mockResolvedValue({ abi });
  rpc.receipt.mockResolvedValue(receipt());
  rpc.events.mockResolvedValue({ events: [emitted()] });
  // A shard with no release registered: the Games class alone declares its events.
  rpc.call.mockResolvedValue(["0x0"]);
});
it("reads a confirmed debit receipt and pays exact wei to the resolved account's wallet", async () => {
  const f = fixture();
  const block = await Effect.runPromise(f.ports.eventsPage(10, 10));
  expect(block.withdrawals).toEqual([
    {
      prizeRank: 0,
      prizeCount: 0,
      blockNumber: 10,
      chainId: "0x1",
      seasonId: 3,
      transactionHash: "0xabc",
      realmsId: "0x2",
      amount: "17000000000000000000",
      confirmedAt: 1000,
    },
  ]);
  const submit = vi.fn(async (_entrypoint: string, _calldata: readonly string[]) => {});
  await Effect.runPromise(frontierPayment(submit)(block.withdrawals[0]!, "0x456", testSignature));
  expect(submit).toHaveBeenCalledWith("pay", [
    "0x1",
    "3",
    "0xabc",
    "0x456",
    "17000000000000000000",
    "0",
    testSignature.r,
    testSignature.s,
  ]);
  expect(submit.mock.calls[0]![1].map(BigInt)).toEqual(
    ledgerCall("pay", {
      shard: 1,
      season_id: 3,
      claim_id: "0xabc",
      wallet: "0x456",
      amount: { low: "17000000000000000000", high: 0 },
      signature_r: testSignature.r,
      signature_s: testSignature.s,
    }).map(BigInt),
  );
  expect(rpc.classHash).toHaveBeenCalledWith(address, 10);
  expect(f.bindings.realmsIdForAccount).toHaveBeenCalledWith("0x123");
});
it("does not infer a season when its funding binding is unavailable", async () => {
  const f = fixture();
  f.bindings.frontierSeason.mockReturnValue(Effect.fail(new RelayFailure({ operation: "binding_missing" })) as never);
  expect(await Effect.runPromise(f.ports.eventsPage(10, 10))).toMatchObject({
    withdrawals: [],
    held: [{ reason: "binding_missing" }],
  });
});
it("rejects unconfirmed blocks, wrong chain and transaction/claim mismatches", async () => {
  const f = fixture();
  rpc.header.mockResolvedValueOnce({ ...header, status: "PRE_CONFIRMED" });
  await expect(Effect.runPromise(f.ports.eventsPage(10, 10))).rejects.toThrow();
  rpc.events.mockResolvedValueOnce({ events: [{ ...emitted(), block_hash: "0xb" }] });
  await expect(Effect.runPromise(f.ports.eventsPage(10, 10))).rejects.toThrow();
  const forged = emitted();
  forged.data[2] = "0xdef";
  rpc.events.mockResolvedValue({ events: [forged] });
  expect(await Effect.runPromise(f.ports.eventsPage(10, 10))).toMatchObject({
    withdrawals: [],
    held: [{ reason: "decode withdrawal receipt" }],
  });
  rpc.chain.mockResolvedValue("0x2");
  await expect(Effect.runPromise(f.ports.confirmedHead())).rejects.toThrow();
});
it("only a missing confirmed receipt is null; transport faults and pending receipts fail closed", async () => {
  const f = fixture();
  rpc.receipt.mockRejectedValueOnce({ code: 29 });
  expect(await Effect.runPromise(f.ports.withdrawal("0x1", "0xabc"))).toBeNull();
  rpc.receipt.mockRejectedValueOnce(new Error("network offline"));
  await expect(Effect.runPromise(f.ports.withdrawal("0x1", "0xabc"))).rejects.toThrow();
  rpc.receipt.mockResolvedValue({ ...receipt(), block_number: undefined, finality_status: "PRE_CONFIRMED" });
  await expect(Effect.runPromise(f.ports.withdrawal("0x1", "0xabc"))).rejects.toThrow();
});
it("refuses old receipt layouts rather than applying the new interpretation", async () => {
  const old = receipt();
  old.events[0]!.data = ["3", "7", "8", "9", "3", "0x123", "5", "17"];
  rpc.events.mockResolvedValue({
    events: old.events.map((event) => ({ ...event, transaction_hash: "0xabc", block_number: 10, block_hash: "0xa" })),
  });
  expect(await Effect.runPromise(fixture().ports.eventsPage(10, 10))).toMatchObject({
    withdrawals: [],
    held: [{ reason: "decode withdrawal receipt" }],
  });
});

it("reads an accepted hash anchor without loading the ABI or resolving a receipt binding", async () => {
  const f = fixture();
  expect(await Effect.runPromise(f.ports.blockHash(10))).toBe("0xa");
  expect(rpc.contract).not.toHaveBeenCalled();
  expect(f.bindings.frontierSeason).not.toHaveBeenCalled();
  rpc.header.mockResolvedValue({ ...header, status: "PRE_CONFIRMED" });
  await expect(Effect.runPromise(f.ports.blockHash(10))).rejects.toThrow();
});

it("reads confirmed rows when the public proxy refuses block-with-receipts", async () => {
  rpc.block.mockRejectedValue({ code: -32601, message: "Method not public" });
  rpc.events.mockResolvedValue({ events: [emitted()] });
  const rows = await fixture().reader.page(10, 10);
  expect(rows.rows[0]).toMatchObject({ model: "LordsWithdrawal", transactionHash: "0xabc" });
  expect(rpc.block).not.toHaveBeenCalled();
  expect(rpc.hashes).not.toHaveBeenCalled();
  expect(rpc.receipt).not.toHaveBeenCalled();
  expect(rpc.events).toHaveBeenCalledWith(expect.objectContaining({ address, chunk_size: 100 }));
});

it("sets aside a bot receipt with no Realms id while still decoding the next player's receipt", async () => {
  const f = fixture();
  f.bindings.realmsIdForAccount.mockImplementation(async (account) => (account === "0x123" ? (null as never) : "0x2"));
  rpc.events.mockResolvedValue({
    events: ["0xabc", "0xdef"].map((hash) => {
      const row = emitted();
      row.transaction_hash = hash;
      row.data[2] = hash;
      row.data[4] = hash === "0xabc" ? "0x123" : "0x456";
      return row;
    }),
  });
  expect(await Effect.runPromise(f.ports.eventsPage(10, 10))).toMatchObject({
    withdrawals: [{ transactionHash: "0xdef" }],
    held: [{ kind: "receipt", reason: "withdrawal_account_unknown", receipt: { transactionHash: "0xabc" } }],
  });
});

it("reads one Games event page without reading 2000 unrelated transaction receipts", async () => {
  rpc.hashes.mockResolvedValue({ ...header, transactions: Array(2000).fill("0xabc") });
  const page = await fixture().reader.page(10, 10);
  expect(page.rows.map((row) => row.transactionHash)).toEqual(["0xabc"]);
  expect(rpc.events).toHaveBeenCalledTimes(1);
  expect(rpc.receipt).not.toHaveBeenCalled();
  expect(rpc.hashes).not.toHaveBeenCalled();
});

it("refuses a node that answers the same event page again instead of reading it forever", async () => {
  rpc.events.mockResolvedValue({ events: [emitted()], continuation_token: "more" });
  await expect(fixture().reader.page(10, 10)).rejects.toThrow("invalid_shard_event_page");
  expect(rpc.events).toHaveBeenCalledTimes(2);
});

it("keeps every header in a bounded event range, including blocks with no value rows", async () => {
  rpc.events.mockResolvedValue({ events: [] });
  rpc.header.mockImplementation(async (number: number) => ({
    ...header,
    block_number: number,
    block_hash: `0x${number + 1}`,
    parent_hash: `0x${number}`,
  }));
  const page = await Effect.runPromise(fixture().ports.eventsPage(10, 14));
  expect(page.anchors).toEqual([10, 11, 12, 13, 14].map((number) => ({ number, hash: `0x${number + 1}` })));
  expect(page.withdrawals).toEqual([]);
});
it("refuses a mixed-fork header range before persisting any receipts", async () => {
  rpc.events.mockResolvedValue({ events: [] });
  rpc.header.mockImplementation(async (number: number) => ({
    ...header,
    block_number: number,
    block_hash: `0x${number + 1}`,
    parent_hash: number === 12 ? "0xff" : `0x${number}`,
  }));
  await expect(Effect.runPromise(fixture().ports.eventsPage(10, 14))).rejects.toMatchObject({
    operation: "confirmed_block_changed:11",
  });
});

it("searches every deployed RowSet depth, and every page of each, in one pass without gameplay traffic", async () => {
  const nested = JSON.parse(JSON.stringify(abi));
  nested[0].variants.push({ name: "Nested", type: "fixture::Nested", kind: "nested" });
  nested.push({
    type: "event",
    name: "fixture::Nested",
    kind: "enum",
    variants: [{ name: "RowSet", type: "fixture::RowSet", kind: "nested" }],
  });
  rpc.contract.mockResolvedValue({ abi: nested });
  const direct = { ...emitted(), ...withdrawalEvent(7, "0xdef", "0x123", 18), transaction_hash: "0xdef" };
  const deep = { ...emitted(), ...withdrawalEvent(7, "0xbeef", "0x123", 19), transaction_hash: "0xbeef" };
  deep.keys = [hash.getSelectorFromName("Nested"), ...deep.keys];
  rpc.events.mockImplementation(
    async ({ keys, continuation_token }: { keys: string[][]; continuation_token?: string }) => {
      if (keys.length === 4) return { events: [deep] };
      return continuation_token ? { events: [direct] } : { events: [emitted()], continuation_token: "more" };
    },
  );
  const page = await Effect.runPromise(fixture().ports.eventsPage(10, 10));
  expect(page.withdrawals.map((row) => [row.transactionHash, row.amount])).toEqual([
    ["0xabc", "17000000000000000000"],
    ["0xdef", "18000000000000000000"],
    ["0xbeef", "19000000000000000000"],
  ]);
  expect(page.held).toEqual([]);
  const calls = rpc.events.mock.calls.map(([query]) => query);
  expect(calls.map((query) => [query.keys.length, query.continuation_token])).toEqual([
    [3, undefined],
    [3, "more"],
    [4, undefined],
  ]);
  for (const query of calls)
    expect(query.keys.slice(-2)).toEqual([["0x1"], ["LordsWithdrawal"].map(shortString.encodeShortString)]);
});

it("does not fetch the full class again when the next alarm creates another reader", async () => {
  for (let alarm = 0; alarm < 3; alarm++) await fixture().reader.page(10, 10);
  expect(rpc.classHash).toHaveBeenCalledTimes(3);
  expect(rpc.contract).toHaveBeenCalledOnce();
  rpc.classHash.mockResolvedValue("0xfff");
  await fixture().reader.page(10, 10);
  expect(rpc.contract).toHaveBeenCalledTimes(2);
});

it("reads each release class once for a relay that leaves memory between ticks", async () => {
  const kept = new Map<string, string[][]>();
  const storage = {
    get: async (key: string) => structuredClone(kept.get(key)),
    put: async (key: string, paths: string[][]) => void kept.set(key, structuredClone(paths)),
  };
  shardWithLogicWithdrawal([...abi, ...gamesAbi], ["0x66", "0x67", RELICS_LOGIC_CLASS]);
  const restarted = async () => {
    vi.resetModules();
    const { ShardReader: FreshReader } = await import("./shard-rpc");
    rpc.contract.mockClear();
    const connection = {
      chainId: DEV_CHAIN,
      rpcUrl: "https://shard.test/rpc",
      gamesAddress: address,
      firstRelease: 1,
    };
    const { rows } = await new FreshReader(connection, storage).page(10, 10);
    return {
      withdrawals: rows.map((row) => row.transactionHash),
      logicClassesRead: rpc.contract.mock.calls.filter(([classHash]) => Number(classHash) >= 0x66).length,
    };
  };
  rpc.classHash.mockResolvedValue("0x5");
  expect(await restarted()).toEqual({ withdrawals: ["0xbeef"], logicClassesRead: 3 });
  expect(await restarted()).toEqual({ withdrawals: ["0xbeef"], logicClassesRead: 0 });
});

const DEV_CHAIN = "0x4445565f31386466613766326234373566303833";
const logicDebit = withdrawalEvent(7, "0xbeef", "0x123", 17);
const logicWithdrawal = {
  from_address: address,
  ...logicDebit,
  keys: [hash.getSelectorFromName("RelicEvent"), ...logicDebit.keys],
  transaction_hash: "0xbeef",
  block_number: 10,
  block_hash: "0xa",
};
const RELICS_LOGIC_CLASS = "0x77";
const relicsLogicAbi = () => [
  {
    type: "event",
    name: "relics::Event",
    kind: "enum",
    variants: [{ name: "RelicEvent", type: "relics::RelicState::Event", kind: "nested" }],
  },
  {
    type: "event",
    name: "relics::RelicState::Event",
    kind: "enum",
    variants: [{ name: "RowSet", type: "fixture::RowSet", kind: "nested" }],
  },
  (abi as { name: string }[]).find((item) => item.name === "fixture::RowSet")!,
];

const shardWithLogicWithdrawal = (gamesClass: unknown[], classes: string[]) => {
  rpc.chain.mockResolvedValue(DEV_CHAIN);
  rpc.contract.mockImplementation(async (classHash: string) => ({
    abi: BigInt(classHash) === BigInt(RELICS_LOGIC_CLASS) ? relicsLogicAbi() : gamesClass,
  }));
  rpc.call.mockImplementation(async ({ entrypoint, calldata }: { entrypoint: string; calldata: string[] }) => {
    if (entrypoint === "open_release_of") return ["0x1"];
    if (entrypoint === "release_registered") return [calldata[0] === "1" ? "0x1" : "0x0"];
    return releaseAnswer(entrypoint, classes);
  });
  rpc.events.mockImplementation(async ({ keys }: { keys: string[][] }) => ({
    events: keys.every(
      (allowed, index) =>
        !allowed.length || allowed.some((key) => BigInt(key) === BigInt(logicWithdrawal.keys[index] ?? "0x-1")),
    )
      ? [logicWithdrawal]
      : [],
  }));
};

const withdrawalsAtBlockTen = async (firstRelease = 1) => {
  const reader = new ShardReader({
    chainId: DEV_CHAIN,
    rpcUrl: "https://shard.test/rpc",
    gamesAddress: address,
    firstRelease,
  });
  const ports = shardWithdrawalPorts(reader, fixture().bindings);
  return (await Effect.runPromise(ports.eventsPage(10, 10))).withdrawals;
};

const LOGIC_CLASSES = 16;
const releaseAnswer = (entrypoint: string, classes: string[]) =>
  entrypoint === "release_classes"
    ? [String(classes.length), ...classes]
    : ["0x1", "0x0", String(classes.length), "0x0"];

const LOGIC_WITHDRAWAL = [
  {
    prizeRank: 0,
    prizeCount: 0,
    blockNumber: 10,
    chainId: DEV_CHAIN,
    seasonId: 3,
    transactionHash: "0xbeef",
    realmsId: "0x2",
    amount: "17000000000000000000",
    confirmedAt: 1000,
  },
];

it("reads a withdrawal that a release's logic class emits under its own event enum", async () => {
  // The Games class: its events, and the committed release entrypoints and types its Release layout is read from.
  shardWithLogicWithdrawal([...abi, ...gamesAbi], Array(LOGIC_CLASSES).fill(RELICS_LOGIC_CLASS));
  expect(await withdrawalsAtBlockTen()).toEqual(LOGIC_WITHDRAWAL);
});

it("reads a release with one more logic slot than today, from its class list alone", async () => {
  shardWithLogicWithdrawal([...abi, ...gamesAbi], [...Array(LOGIC_CLASSES).fill("0x66"), RELICS_LOGIC_CLASS]);
  expect(await withdrawalsAtBlockTen()).toEqual(LOGIC_WITHDRAWAL);
});

it("reads a fresh chain from the release it began at, never asking for releases it does not hold", async () => {
  // A chain deployed at release 5 holds release 5 alone: its Games contract reverts "unknown release" below it.
  shardWithLogicWithdrawal([...abi, ...gamesAbi], []);
  const asked: string[] = [];
  rpc.call.mockImplementation(async ({ entrypoint, calldata }: { entrypoint: string; calldata: string[] }) => {
    if (entrypoint === "open_release_of") return ["0x5"];
    if (entrypoint === "release_registered") return [calldata[0] === "5" || calldata[0] === "6" ? "0x1" : "0x0"];
    asked.push(calldata[0]!);
    if (BigInt(calldata[0]!) < 5n) throw new Error("unknown release");
    return releaseAnswer(entrypoint, Array(LOGIC_CLASSES).fill(RELICS_LOGIC_CLASS));
  });
  expect(await withdrawalsAtBlockTen(5)).toEqual(LOGIC_WITHDRAWAL);
  expect(new Set(asked)).toEqual(new Set(["5", "6"]));
});

it("refuses a chain whose current release is older than the first its manifest names", async () => {
  shardWithLogicWithdrawal([...abi, ...gamesAbi], Array(LOGIC_CLASSES).fill(RELICS_LOGIC_CLASS));
  const reader = new ShardReader({
    chainId: DEV_CHAIN,
    rpcUrl: "https://shard.test/rpc",
    gamesAddress: address,
    firstRelease: 6,
  });
  await expect(reader.page(10, 10)).rejects.toThrow("shard_release_before_manifest");
});

it("connects to a registered shard from the first release its manifest maps", () => {
  const manifest = { rpcUrl: "https://shard.test/rpc", chainId: DEV_CHAIN, contracts: { games: address } };
  expect(shardConnection({ ...manifest, releases: releaseLine("0xs", [5]) })).toEqual({
    rpcUrl: "https://shard.test/rpc",
    chainId: DEV_CHAIN,
    gamesAddress: address,
    firstRelease: 5,
  });
  expect(shardConnection({ ...manifest, releases: releaseLine("0xs", [3, 1, 4, 2]) }).firstRelease).toBe(1);
  expect(() => shardConnection({ ...manifest, releases: {} })).toThrow("invalid_shard_manifest_releases");
  expect(() => shardConnection({ ...manifest } as unknown as Parameters<typeof shardConnection>[0])).toThrow(
    "invalid_shard_manifest_releases",
  );
  expect(() =>
    shardConnection({ ...manifest, releases: { latest: { schema: "0xs", family: 1, previous: 0 } } }),
  ).toThrow("invalid_shard_manifest_releases");
});

it("pays a withdrawal the relics logic emits under its own event enum, read from its transaction receipt", async () => {
  // The relics logic runs by library call and writes LordsWithdrawal rows under RelicEvent, as the committed schema
  // lists ([RelicEvent, RowSet]); the Games class itself declares only the direct RowSet path the base fixture uses.
  const RELICS_LOGIC = "0x88";
  const debit = event();
  const relicDebit = { ...debit, keys: [hash.getSelectorFromName("RelicEvent"), ...debit.keys] };
  rpc.receipt.mockResolvedValue({ ...receipt(), events: [relicDebit] });
  rpc.contract.mockImplementation(async (classHash: string) => ({
    abi:
      BigInt(classHash) === BigInt(RELICS_LOGIC)
        ? [
            {
              type: "event",
              name: "relics::Event",
              kind: "enum",
              variants: [{ name: "RelicEvent", type: "relics::RelicState::Event", kind: "nested" }],
            },
            {
              type: "event",
              name: "relics::RelicState::Event",
              kind: "enum",
              variants: [{ name: "RowSet", type: "fixture::RowSet", kind: "nested" }],
            },
            (abi as { name: string }[]).find((item) => item.name === "fixture::RowSet")!,
          ]
        : [...abi, ...gamesAbi],
  }));
  rpc.call.mockImplementation(async ({ entrypoint, calldata }: { entrypoint: string; calldata: string[] }) => {
    if (entrypoint === "open_release_of") return ["0x1"];
    if (entrypoint === "release_registered") return [calldata[0] === "1" ? "0x1" : "0x0"];
    return releaseAnswer(entrypoint, Array(LOGIC_CLASSES).fill(RELICS_LOGIC));
  });
  const withdrawal = await Effect.runPromise(fixture().ports.withdrawal("0x1", "0xabc"));
  expect(withdrawal).toEqual({
    prizeRank: 0,
    prizeCount: 0,
    blockNumber: 10,
    chainId: "0x1",
    seasonId: 3,
    transactionHash: "0xabc",
    realmsId: "0x2",
    amount: "17000000000000000000",
    confirmedAt: 1000,
  });
});

it("reads a full page's headers in batches the shard RPC accepts, checking each against its parent", async () => {
  rpc.events.mockResolvedValue({ events: [] });
  rpc.header.mockImplementation(async (number: number) => ({
    ...header,
    block_number: number,
    block_hash: `0x${(number + 1).toString(16)}`,
    parent_hash: `0x${number.toString(16)}`,
  }));
  const from = 1_000;
  const page = await Effect.runPromise(fixture().ports.eventsPage(from, from + SHARD_PAGE_BLOCKS - 1));
  expect(page.anchors).toHaveLength(SHARD_PAGE_BLOCKS);
  // The 498 headers between the page's ends go in batches of at most 32, never one round trip each.
  const batches = rpc.batch.mock.calls.map(([, method, size]) => [method, size]);
  expect(batches.every(([method, size]) => method === "starknet_getBlockWithTxHashes" && size <= 32)).toBe(true);
  expect(batches.reduce((total, [, size]) => total + (size as number), 0)).toBe(SHARD_PAGE_BLOCKS - 2);
  expect(batches).toHaveLength(Math.ceil((SHARD_PAGE_BLOCKS - 2) / 32));
});

it.each([false, true])(
  "pauses a forged report through the real reader even with an unknown account (leading honest report=%s)",
  async (leading) => {
    const { runMonitor } = await import("./monitor");
    const f = fixture();
    f.bindings.realmsIdForAccount.mockResolvedValue(null);
    rpc.receipt.mockImplementation(async (transactionHash: string) => ({
      ...receipt(),
      transaction_hash: transactionHash,
      events: [{ from_address: address, ...withdrawalEvent(7, transactionHash, "0x123", 17) }],
    }));
    const report = (transactionHash: string, amount: bigint) => ({
      chainId: "0x1",
      seasonId: 3,
      transactionHash,
      amount: String(amount * 10n ** 18n),
      prizeRank: 0,
      prizeCount: 0,
      wallet: "0x0",
      reportTransactionHash: "0x999",
    });
    const page = { next: null, head: 10, anchor: { number: 10, hash: "0xa" }, rewind: false, fromBlock: 1 };
    let progress: import("./monitor").MonitorProgress = { halted: null };
    const pause = vi.fn(() => Effect.void),
      approvePayment = vi.fn(() => Effect.void);
    const ports: import("./ports").MonitorPorts = {
      identity: { matchesPayDecision: () => Effect.succeed(false) },
      shard: {
        ...f.ports,
        conservation: () => Effect.succeed([]),
      },
      ledger: {
        pause,
        frontierPool: () => Effect.succeed("0"),
        finalFrontierPool: () => Effect.succeed(null),
        reportedClaims: () =>
          Effect.succeed({ ...page, rows: [...(leading ? [report("0xabc", 17n)] : []), report("0xdef", 6000n)] }),
        postedResults: () => Effect.succeed({ ...page, rows: [] }),
        paidClaims: () => Effect.succeed({ ...page, rows: [] }),
      },
    };
    const store = {
      load: async () => progress,
      save: async (next: typeof progress) => {
        progress = next;
      },
    };
    await Effect.runPromise(runMonitor(ports, store));
    expect(progress.halted).toBe("reported_claim_mismatch:0xdef");
    expect(pause).toHaveBeenCalledOnce();
    expect(f.bindings.realmsIdForAccount).not.toHaveBeenCalled();
    for (let tick = 0; tick < 61; tick++) await Effect.runPromise(runMonitor(ports, store));
    expect(pause).toHaveBeenCalledTimes(62);
  },
);
