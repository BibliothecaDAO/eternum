const settleEnded = vi.hoisted(() => vi.fn(async (): Promise<{ game: number; error: unknown }[]> => []));
vi.mock("./game-end", () => ({ settleEndedGames: settleEnded }));
const races = vi.hoisted(() => vi.fn(async (): Promise<{ game: number; error: unknown }[]> => []));
const settledRace = vi.hoisted(() => vi.fn());
vi.mock("./race-rewards", async (original) => ({
  ...(await original<typeof import("./race-rewards")>()),
  settleFinishedRaces: races,
  settleRace: settledRace,
}));
const revoked = vi.hoisted(() => vi.fn(async (..._sent: unknown[]) => "0xabc"));
const joined = vi.hoisted(() => vi.fn(async (..._sent: unknown[]) => "0xabc"));
vi.mock("@realms-world/value-ledger/shard", async (original) => ({
  ...(await original<typeof import("@realms-world/value-ledger/shard")>()),
  ShardOperator: class {
    constructor(private target: { accountAddress: string; rpcUrl: string }) {}
    revokeDevice = (...call: unknown[]) => revoked(this.target.accountAddress, this.target.rpcUrl, ...call);
    isDeployed = async () => true;
    joinDevice = (...call: unknown[]) => joined(this.target.accountAddress, this.target.rpcUrl, ...call);
  },
}));
const address = vi.hoisted(() => vi.fn(() => "0x10"));
vi.mock("./environment", async (original) => ({
  ...(await original<typeof import("./environment")>()),
  ledgerAddress: address,
  ledgerContractOf: () => ({ contractAddress: address(), deploymentBlock: 1 }),
}));
import { Effect } from "effect";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ValuePlaneAddressMissingError } from "@realms-world/chain";
import worker, { ValueOperator, ValueRelay } from "./worker";
import { RelayFailure } from "./ports";
import { SHARD_PAGE_BLOCKS } from "./shard-page";
import { releaseLine } from "../../../packages/core/src/test-support/releases";

vi.mock("cloudflare:workers", () => ({
  WorkerEntrypoint: class {
    constructor(
      public ctx: unknown,
      public env: unknown,
    ) {}
  },
  DurableObject: class {
    constructor(
      public ctx: unknown,
      public env: unknown,
    ) {}
  },
}));
const manifestRead = vi.hoisted(() => vi.fn());
vi.mock("@realms-world/value-ledger", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@realms-world/value-ledger")>()),
  rpcAt: () => ({ getChainId: async () => "0x1" }),
  requireActiveChain: async () => ({ chainId: "0x1", url: "https://herald.test" }),
  relayAccountAddress: () => "0x5",
  officialChain: async () => ({ chainId: "0x1" }),
  readRegisteredShard: manifestRead,
}));
const runRelayCalls = vi.hoisted(() => vi.fn());
const runRelayOutcome = vi.hoisted(() => ({ next: undefined as undefined | (() => unknown) }));
vi.mock("./relay", async (original) => {
  const real = await original<typeof import("./relay")>();
  return {
    ...real,
    runRelay: (...args: Parameters<typeof real.runRelay>) => {
      runRelayCalls(...args);
      return runRelayOutcome.next
        ? (runRelayOutcome.next() as ReturnType<typeof real.runRelay>)
        : real.runRelay(...args);
    },
  };
});
const finish = vi.hoisted(() => vi.fn());
vi.mock("./chests", () => ({ DurableChestStore: class {}, finishRequestedChests: finish }));
it("runs ledger-wide chest work independently of any configured shard", async () => {
  const data = new Map<string, unknown>();
  const ctx = {
    blockConcurrencyWhile: async (run: () => Promise<unknown>) => run(),
    storage: {
      setAlarm: async () => {},
      get: async (key: string) => data.get(key),
      list: async () => new Map(),
      put: async (key: string, value: unknown) => {
        data.set(key, value);
      },
    },
  };
  finish.mockReturnValue(Effect.succeed({ finished: 1, failed: 0, pending: 0 }));
  const relay = new ValueRelay(
    ctx as unknown as DurableObjectState,
    { SHARD_CHAIN_ID: "0x1", IDENTITY: { l2ChainId: async () => "0x1" } } as never,
  );
  const observation = await relay.ledgerTick();
  expect(observation.chests).toEqual({ finished: 1, failed: 0, pending: 0 });
  expect(finish).toHaveBeenCalledOnce();
  expect((await relay.ledgerHealth()).success).toBe(true);
  expect(data.has("lastTick")).toBe(true);
});

const shard = vi.hoisted(() => ({ head: vi.fn(), page: vi.fn(), header: vi.fn(), register: vi.fn() }));
vi.mock("./shard-rpc", async (original) => ({
  ...(await original<typeof import("./shard-rpc")>()),
  ShardReader: class {
    constructor(public connection: unknown) {}
    head = shard.head;
    header = shard.header;
    page = shard.page;
  },
}));
vi.mock("./realm-entry", async (original) => ({
  ...(await original<typeof import("./realm-entry")>()),
  registerHomeSource: shard.register,
}));
vi.mock("./shard-account", () => ({ joinShardOperator: vi.fn(async () => "0x5") }));
const herald = vi.fn();
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
beforeEach(() => {
  vi.stubGlobal("fetch", herald);
  herald.mockImplementation(async () =>
    Response.json({ chain: "0x1", world_address: "0x2", confirmed_block: 0, games: [] }),
  );
  shard.header.mockResolvedValue({ timestamp: 100 });
  manifestRead.mockResolvedValue({
    url: "https://herald.test",
    chainId: "0x1",
    rpcUrl: "https://shard.test",
    contracts: { games: "0x2" },
    releases: releaseLine("0xs", [1]),
  });
  vi.clearAllMocks();
  runRelayOutcome.next = undefined;
  address.mockReturnValue("0x10");
});
const memoryStorage = (held: Record<string, unknown>) => {
  const data = new Map(Object.entries(held));
  const storage = {
    get: async (key: string) => data.get(key),
    put: async (key: string, value: unknown) => void data.set(key, value),
    list: async ({ prefix }: { prefix: string }) => new Map([...data].filter(([key]) => key.startsWith(prefix))),
    delete: async (key: string) => data.delete(key),
    setAlarm: async () => undefined,
    transaction: async (run: (tx: unknown) => Promise<unknown>): Promise<unknown> => run(storage),
  };
  return storage;
};
it("records unavailable ledger work while shard ingestion and home registration continue", async () => {
  address.mockImplementation(() => {
    throw new ValuePlaneAddressMissingError("ledger", "production");
  });
  const data = new Map<string, unknown>();
  const storage = {
    get: async (key: string) => data.get(key),
    put: async (key: string, value: unknown) => {
      data.set(key, value);
    },
    list: async ({ prefix, end }: { prefix: string; end?: string }) =>
      new Map([...data].filter(([key]) => key.startsWith(prefix) && (!end || key < end))),
    delete: async (key: string) => data.delete(key),
    transaction: async (run: (tx: unknown) => Promise<unknown>): Promise<unknown> => run(storage),
  };
  const relay = new ValueRelay(
    { storage } as unknown as DurableObjectState,
    {
      IDENTITY: {
        l2ChainId: async () => "0x1",
        accountForRealmsId: async () => "0x3",
        linkedWallet: async () => "0x4",
        holdsRealm: async () => true,
      },
    } as never,
  );
  const observation = await relay.ledgerTick();
  expect(observation).toMatchObject({ chests: null, chest_error: "ledger chests unavailable" });
  expect((await relay.ledgerHealth()).success).toBe(false);
  shard.head.mockResolvedValue(0);
  shard.page.mockResolvedValue({
    block: { block_number: 0, block_hash: "0x1", status: "ACCEPTED_ON_L2" },
    first: { parent_hash: "0x0" },
    anchors: [{ number: 0, hash: "0x1" }],
    rows: [],
  });
  expect(await relay.tick("0x1")).toMatchObject({ value: { status: "ready" } });
  expect(data.get("progress")).toMatchObject({ nextBlock: 1 });
  expect((await relay.shardHealth()).success).toBe(true);
  shard.register.mockResolvedValue({ realmId: 711 });
  const claim = { gameId: 7, chainId: "0x1", realmId: 711, realmsId: "0x2", account: "0x3" };
  expect(await relay.realmEntry(claim)).toEqual({ entry: { realmId: 711 } });
  expect(shard.register).toHaveBeenCalledWith(expect.anything(), claim);
  const tick = vi.fn();
  await worker.scheduled(
    { scheduledTime: 0 } as ScheduledController,
    {
      ENVIRONMENT: "staging",
      BASE_URL: "https://app.test",
      L2_RPC_URL: "https://ledger.test",
      OPERATOR_TOKEN: "test",
      SHARD_LEDGER_OPERATOR_PRIVATE_KEY: "0x1",
      COSIGNER_URL: "https://cosigner.test",
      COSIGNER_TOKEN: "test-cosigner-token",
      LEDGER_OPERATOR_ADDRESS: "0x2",
      LEDGER_OPERATOR_PRIVATE_KEY: "0x3",
      RELAY: { idFromName: (id: string) => id, get: () => ({ ledgerTickIfDue: () => relay.ledgerTick(), tick }) },
      IDENTITY: {},
    } as never,
  );
  expect(tick).toHaveBeenCalledWith("0x1", true);
});

/** Dies after its `n`th write (n = 0: never), and stays dead: a worker that was killed does nothing more. */
interface Kill {
  n: number;
  writes: number;
  dead: boolean;
}
class Died extends Error {}
const shardRelay = (data = new Map<string, unknown>(), kill: Kill = { n: 0, writes: 0, dead: false }) => {
  const alive = () => {
    if (kill.dead) throw new Died();
  };
  const wrote = () => {
    kill.writes++;
    if (kill.n > 0 && kill.writes === kill.n) {
      kill.dead = true;
      throw new Died();
    }
  };
  const storage = {
    get: async (key: string) => (alive(), data.get(key)),
    put: async (key: string, value: unknown) => {
      alive();
      data.set(key, value);
      wrote();
    },
    setAlarm: async () => {},
    list: async ({ prefix, end }: { prefix: string; end?: string }) => (
      alive(),
      new Map([...data].filter(([key]) => key.startsWith(prefix) && (!end || key < end)))
    ),
    delete: async (key: string) => {
      alive();
      const had = data.delete(key);
      wrote();
      return had;
    },
    transaction: async (run: (tx: unknown) => Promise<unknown>): Promise<unknown> => run(storage),
  };
  shard.head.mockResolvedValue(0);
  shard.page.mockResolvedValue({
    block: { block_number: 0, block_hash: "0x1", status: "ACCEPTED_ON_L2" },
    first: { parent_hash: "0x0" },
    anchors: [{ number: 0, hash: "0x1" }],
    rows: [],
  });
  return new ValueRelay(
    { storage } as unknown as DurableObjectState,
    {
      ENVIRONMENT: "staging",
      L2_RPC_URL: "https://ledger.test",
      SHARD_LEDGER_OPERATOR_PRIVATE_KEY: "0x1",
      COSIGNER_URL: "https://cosigner.test",
      COSIGNER_TOKEN: "test-cosigner-token",
      IDENTITY: {
        l2ChainId: async () => "0x1",
        accountForRealmsId: async () => "0x3",
        linkedWallet: async () => "0x4",
        holdsRealm: async () => true,
      },
    } as never,
  );
};
it("asks the ledger about held claims on the next tick after an operator's request, and otherwise on the hour", async () => {
  const relay = shardRelay();
  const reconciling = () => runRelayCalls.mock.calls.map((call) => call[3]);
  await relay.tick("0x1");
  await relay.tick("0x1");
  await relay.requestReconcile();
  await relay.tick("0x1");
  await relay.tick("0x1");
  await relay.tick("0x1", true);
  expect(reconciling()).toEqual([false, false, true, false, true]);
});
it.each([
  [
    "a recovery read that failed",
    () => Effect.succeed({ status: "ready", more: false, deferred: [], reconciled: false }),
  ],
  ["a tick that failed before the recovery", () => Effect.fail(new RelayFailure({ operation: "shard unavailable" }))],
])(
  "keeps an operator's request after %s, and a healthy tick a minute later completes it without another request",
  async (_, outcome) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-14T12:00:30Z"));
    const relay = shardRelay();
    await relay.tick("0x1");
    runRelayCalls.mockClear();
    runRelayOutcome.next = outcome;
    await relay.requestReconcile();
    await relay.tick("0x1");
    runRelayOutcome.next = () => Effect.succeed({ status: "ready", more: false, deferred: [], reconciled: true });
    await relay.tick("0x1");
    expect(runRelayCalls.mock.calls.map((call) => call[3])).toEqual([true, false]);
    vi.setSystemTime(new Date(Date.now() + 60_000));
    await relay.tick("0x1");
    await relay.tick("0x1");
    expect(runRelayCalls.mock.calls.map((call) => call[3])).toEqual([true, false, true, false]);
  },
);
/** Kills a worker after each state write of `work`; a new worker over the same storage must finish it by itself. */
async function everyKill(
  work: (relay: ReturnType<typeof shardRelay>) => Promise<unknown>,
  finish: (data: Map<string, unknown>) => Promise<void>,
) {
  const writes = await (async () => {
    const kill = { n: 0, writes: 0, dead: false };
    await work(
      shardRelay(new Map([["shardTick", { checked_at: 1, job_failures: [], value: { status: "ready" } }]]), kill),
    );
    return kill.writes;
  })();
  expect(writes).toBeGreaterThan(0);
  for (let at = 1; at <= writes; at++) {
    // The worker has already published a settled observation: the reviewer's starting state.
    const data = new Map<string, unknown>([
      ["shardTick", { checked_at: 1, job_failures: [], value: { status: "ready" } }],
    ]);
    const kill = { n: at, writes: 0, dead: false };
    runRelayCalls.mockClear();
    await work(shardRelay(data, kill)).catch((error) => {
      if (!kill.dead) throw error;
    });
    await finish(data);
  }
}
it("completes an operator's request for held claims after the worker dies after any state write", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-14T12:00:30Z"));
  runRelayOutcome.next = () => Effect.succeed({ status: "ready", more: false, deferred: [], reconciled: true });
  await everyKill(
    async (relay) => {
      await relay.requestReconcile();
      await relay.tick("0x1");
    },
    async (data) => {
      const next = shardRelay(data);
      vi.setSystemTime(new Date(Date.now() + 120_000));
      await next.tick("0x1");
      await next.tick("0x1");
      expect(runRelayCalls.mock.calls.map((call) => call[3])).toContain(true);
      expect(data.get("reconcile:due")).toBeUndefined();
    },
  );
});
it.each([
  [
    "one game's settlement",
    () => settleEnded.mockResolvedValueOnce([{ game: 7, error: new Error("shard_receipt_unavailable") }]),
  ],
  ["the race rewards", () => races.mockRejectedValueOnce(new Error("herald unavailable"))],
])(
  "keeps an operator's request while %s failed in the same pass, and completes it once they are healthy",
  async (_, fail) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-14T12:00:30Z"));
    runRelayOutcome.next = () => Effect.succeed({ status: "ready", more: false, deferred: [], reconciled: true });
    const data = new Map<string, unknown>();
    const relay = shardRelay(data);
    await relay.tick("0x1");
    await relay.requestReconcile();
    fail();
    await relay.tick("0x1");
    // The withdrawal reconciliation succeeded, but another kind of work in the same pass did not: the request stays.
    expect(data.get("reconcile:due")).toMatchObject({ at: Math.floor(Date.now() / 1000) + 60 });
    vi.setSystemTime(new Date(Date.now() + 60_000));
    await relay.tick("0x1");
    expect(data.get("reconcile:due")).toBeUndefined();
  },
);

it("answers its health with every unpaid payout of the chain's relay and of the race settlement, and none once paid", async () => {
  const chainRelay = shardRelay();
  const ledgerRelay = shardRelay();
  const env = {
    ENVIRONMENT: "staging",
    BASE_URL: "https://app.test",
    L2_RPC_URL: "https://ledger.test",
    OPERATOR_TOKEN: "test",
    SHARD_LEDGER_OPERATOR_PRIVATE_KEY: "0x1",
    COSIGNER_URL: "https://cosigner.test",
    COSIGNER_TOKEN: "test-cosigner-token",
    LEDGER_OPERATOR_ADDRESS: "0x2",
    LEDGER_OPERATOR_PRIVATE_KEY: "0x3",
    RELAY: { idFromName: (id: string) => id, get: (id: string) => (id === "0x1" ? chainRelay : ledgerRelay) },
    IDENTITY: {},
  } as never;
  const waiting = async () => {
    const reply = await worker.fetch(new Request("https://app.test/api/value/health"), env);
    const health = (await reply.json()) as { waiting: { payout: string; reason: string; needsPerson: boolean }[] };
    return health.waiting.map(({ payout, reason, needsPerson }) => [payout, reason, needsPerson]);
  };
  const raceAnswers = (reason: string | null) =>
    settledRace.mockImplementationOnce(async (_ledger, _settlement, ports) =>
      ports.noteAnswers([{ payout: "a prize", reason }]),
    );
  raceAnswers("cosigner_wallet_differs");
  await ledgerRelay.settleRace({ chainId: "0x1" } as never);
  runRelayOutcome.next = () => Effect.fail(new RelayFailure({ operation: "shard unavailable" }));
  settleEnded.mockResolvedValueOnce([{ game: 7, error: new Error("shard_receipt_unavailable") }]);
  races.mockRejectedValueOnce(new Error("herald unavailable"));
  await chainRelay.tick("0x1");
  expect(await waiting()).toEqual([
    ["a prize", "cosigner_wallet_differs", true],
    ["every withdrawal", "shard unavailable", false],
    ["settle ended games", "shard_receipt_unavailable", false],
    ["pay race rewards", "herald unavailable", false],
  ]);
  raceAnswers(null);
  await ledgerRelay.settleRace({ chainId: "0x1" } as never);
  runRelayOutcome.next = undefined;
  await chainRelay.tick("0x1");
  expect(await waiting()).toEqual([]);
});

it("settles games and pays races before the Deep, and reports their failures beside the Deep's own", async () => {
  const ran: string[] = [];
  settleEnded.mockImplementationOnce(async () => {
    ran.push("settle");
    return [{ game: 7, error: new Error("shard_receipt_unavailable") }];
  });
  races.mockImplementationOnce(async () => {
    ran.push("races");
    throw new Error("herald unavailable");
  });
  herald.mockImplementation(async () => {
    ran.push("deep");
    return new Response(null, { status: 503 });
  });
  const data = new Map<string, unknown>();
  await shardRelay(data).tick("0x1");
  expect(ran).toEqual(["settle", "races", "deep"]);
  expect(data.get("shardTick")).toMatchObject({
    job_failures: [
      { job: "settle ended games", game: 7 },
      { job: "pay race rewards", game: null },
      { job: "keep the Deep paid", game: null, cause: "https://herald.test/[redacted] answered 503" },
    ],
  });
});

it("asks again after an hourly reconciliation whose recovery read failed", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-14T12:00:30Z"));
  const relay = shardRelay();
  await relay.tick("0x1");
  runRelayCalls.mockClear();
  runRelayOutcome.next = () => Effect.succeed({ status: "ready", more: false, deferred: [], reconciled: false });
  await relay.tick("0x1", true);
  runRelayOutcome.next = () => Effect.succeed({ status: "ready", more: false, deferred: [], reconciled: true });
  await relay.tick("0x1");
  expect(runRelayCalls.mock.calls.map((call) => call[3])).toEqual([true, false]);
  vi.setSystemTime(new Date(Date.now() + 60_000));
  await relay.tick("0x1");
  await relay.tick("0x1");
  expect(runRelayCalls.mock.calls.map((call) => call[3])).toEqual([true, false, true, false]);
});
it.each([
  ["a chest still pending", Effect.succeed({ finished: 0, failed: 0, pending: 1 })],
  ["a failed chest", Effect.succeed({ finished: 0, failed: 1, pending: 0 })],
  ["an unavailable chest read", Effect.fail(new RelayFailure({ operation: "ledger chests unavailable" }))],
])("asks the ledger tick again in five minutes, without a new write, after %s", async (_, outcome) => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-14T12:00:30Z"));
  try {
    const data = new Map<string, unknown>();
    const ctx = {
      blockConcurrencyWhile: async (run: () => Promise<unknown>) => run(),
      storage: {
        setAlarm: async () => {},
        get: async (key: string) => data.get(key),
        list: async () => new Map(),
        put: async (key: string, value: unknown) => void data.set(key, value),
        delete: async (key: string) => data.delete(key),
      },
    };
    finish.mockReturnValue(outcome);
    const relay = new ValueRelay(
      ctx as unknown as DurableObjectState,
      { IDENTITY: { l2ChainId: async () => "0x1" }, ROSTER_MONITOR: { ledgerWritten: async () => {} } } as never,
    );
    await (relay as unknown as { ledgerWritten(): Promise<void> }).ledgerWritten();
    await relay.ledgerTickIfDue(false);
    expect(finish).toHaveBeenCalledTimes(1);
    for (let minute = 1; minute < 5; minute++) {
      vi.advanceTimersByTime(60_000);
      expect(await relay.ledgerTickIfDue(false)).toBeNull();
    }
    expect(finish).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_000);
    finish.mockReturnValue(Effect.succeed({ finished: 1, failed: 0, pending: 0 }));
    await relay.ledgerTickIfDue(false);
    expect(finish).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(600_000);
    expect(await relay.ledgerTickIfDue(false)).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});
it("asks the ledger side to read once an hour while shards tick every minute", async () => {
  const ledgerTickIfDue = vi.fn();
  const tick = vi.fn();
  const env = {
    ENVIRONMENT: "staging",
    BASE_URL: "https://app.test",
    L2_RPC_URL: "https://ledger.test",
    OPERATOR_TOKEN: "test",
    SHARD_LEDGER_OPERATOR_PRIVATE_KEY: "0x1",
    COSIGNER_URL: "https://cosigner.test",
    COSIGNER_TOKEN: "test-cosigner-token",
    LEDGER_OPERATOR_ADDRESS: "0x2",
    LEDGER_OPERATOR_PRIVATE_KEY: "0x3",
    RELAY: { idFromName: (id: string) => id, get: () => ({ ledgerTickIfDue, tick }) },
    IDENTITY: {},
  } as never;
  const minute = 60_000;
  for (let elapsed = 0; elapsed < 120; elapsed++)
    await worker.scheduled({ scheduledTime: elapsed * minute } as ScheduledController, env);
  expect(ledgerTickIfDue).toHaveBeenCalledTimes(120);
  expect(ledgerTickIfDue.mock.calls.filter(([hourly]) => hourly)).toHaveLength(2);
  expect(tick).toHaveBeenCalledTimes(120);
  expect(tick.mock.calls.filter(([, reconcile]) => reconcile)).toHaveLength(2);
});

it("reads the ledger between hours only after the relay wrote to it", async () => {
  const data = new Map<string, unknown>();
  const ctx = {
    blockConcurrencyWhile: async (run: () => Promise<unknown>) => run(),
    storage: {
      setAlarm: async () => {},
      get: async (key: string) => data.get(key),
      list: async () => new Map(),
      put: async (key: string, value: unknown) => {
        data.set(key, value);
      },
      delete: async (key: string) => data.delete(key),
    },
  };
  finish.mockReturnValue(Effect.succeed({ finished: 0, failed: 0, pending: 0 }));
  const announced = vi.fn(async () => {});
  const relay = new ValueRelay(
    ctx as unknown as DurableObjectState,
    { IDENTITY: { l2ChainId: async () => "0x1" }, ROSTER_MONITOR: { ledgerWritten: announced } } as never,
  );
  const written = () => (relay as unknown as { ledgerWritten(): Promise<void> }).ledgerWritten();
  expect(await relay.ledgerTickIfDue(false)).toBeNull();
  expect(finish).not.toHaveBeenCalled();
  await written();
  expect(announced).toHaveBeenCalledTimes(1);
  expect(await relay.ledgerTickIfDue(false)).not.toBeNull();
  expect(await relay.ledgerTickIfDue(false)).toBeNull();
  expect(finish).toHaveBeenCalledTimes(1);
  expect(await relay.ledgerTickIfDue(true)).not.toBeNull();
  expect(finish).toHaveBeenCalledTimes(2);
});

it("continues a backlog longer than one page through its alarm and stops when caught up", async () => {
  const data = new Map<string, unknown>();
  const storage = {
    get: async (key: string) => data.get(key),
    put: async (key: string, value: unknown) => {
      data.set(key, value);
    },
    list: async () => new Map(),
    setAlarm: vi.fn(async () => {}),
    transaction: async (run: (tx: unknown) => Promise<unknown>): Promise<unknown> => run(storage),
  };
  const relay = new ValueRelay(
    { storage } as unknown as DurableObjectState,
    { IDENTITY: { l2ChainId: async () => "0x1" } } as never,
  );
  const hashOf = (number: number) => `0x${(number + 1).toString(16)}`;
  shard.head.mockResolvedValue(SHARD_PAGE_BLOCKS);
  shard.header.mockImplementation(async (number: number) => ({ block_hash: hashOf(number) }));
  shard.page.mockImplementation(async (from: number, to: number) => ({
    block: { block_number: to, block_hash: hashOf(to), status: "ACCEPTED_ON_L2" },
    first: { parent_hash: hashOf(from - 1) },
    anchors: Array.from({ length: to - from + 1 }, (_, index) => ({
      number: from + index,
      hash: hashOf(from + index),
    })),
    rows: [],
  }));
  expect(await relay.tick("0x1")).toMatchObject({ value: { status: "ready", more: true } });
  expect(storage.setAlarm).toHaveBeenCalledOnce();
  expect(settleEnded).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ chainId: "0x1", accountAddress: "0x5" }),
    "https://herald.test",
  );
  expect(races).toHaveBeenCalledWith(
    expect.objectContaining({ chainId: "0x1", accountAddress: "0x5" }),
    "https://herald.test",
    expect.objectContaining({ has: expect.any(Function), mark: expect.any(Function) }),
    expect.any(Function),
  );
  await relay.alarm();
  expect(shard.page.mock.calls).toEqual([
    [0, SHARD_PAGE_BLOCKS - 1],
    [SHARD_PAGE_BLOCKS, SHARD_PAGE_BLOCKS],
  ]);
  expect(storage.setAlarm).toHaveBeenCalledOnce();
  expect(data.get("progress")).toEqual({
    nextBlock: SHARD_PAGE_BLOCKS + 1,
    lastHash: hashOf(SHARD_PAGE_BLOCKS),
    halted: null,
  });
});

it("registers a home while a slow shard job is still reading, holding no permit beyond the signer's transaction", async () => {
  let release!: () => void;
  let entered!: () => void;
  const holding = new Promise<void>((resolve) => {
    release = resolve;
  });
  const started = new Promise<void>((resolve) => {
    entered = resolve;
  });
  settleEnded.mockImplementationOnce(async () => {
    entered();
    await holding;
    return [];
  });
  const data = new Map<string, unknown>();
  const storage = {
    get: async (key: string) => data.get(key),
    put: async (key: string, value: unknown) => {
      data.set(key, value);
    },
    list: async () => new Map(),
    transaction: async (run: (tx: unknown) => Promise<unknown>): Promise<unknown> => run(storage),
  };
  const relay = new ValueRelay(
    { storage } as unknown as DurableObjectState,
    {
      IDENTITY: {
        l2ChainId: async () => "0x1",
        accountForRealmsId: async () => "0x3",
        linkedWallet: async () => "0x4",
        holdsRealm: async () => true,
      },
    } as never,
  );
  shard.head.mockResolvedValue(0);
  shard.page.mockResolvedValue({
    block: { block_number: 0, block_hash: "0x1", status: "ACCEPTED_ON_L2" },
    first: { parent_hash: "0x0" },
    anchors: [{ number: 0, hash: "0x1" }],
    rows: [],
  });
  shard.register.mockResolvedValue({ realmId: 711 });
  const ticking = relay.tick("0x1");
  await started;
  try {
    expect(
      await relay.realmEntry({ gameId: 7, chainId: "0x1", realmId: 711, realmsId: "0x2", account: "0x3" }),
    ).toEqual({ entry: { realmId: 711 } });
    expect(shard.register).toHaveBeenCalledOnce();
  } finally {
    release();
  }
  await ticking;
});

it("preserves player-facing registration errors across the shard object's RPC boundary", async () => {
  const response = await worker.fetch(
    new Request("https://app.test/api/value/realm-entry?chainId=0x1", {
      method: "POST",
      headers: { origin: "https://app.test", "content-type": "application/json" },
      body: JSON.stringify({ gameId: 7, realmId: 711 }),
    }),
    {
      ENVIRONMENT: "staging",
      BASE_URL: "https://app.test",
      L2_RPC_URL: "https://ledger.test",
      OPERATOR_TOKEN: "test",
      SHARD_LEDGER_OPERATOR_PRIVATE_KEY: "0x1",
      COSIGNER_URL: "https://cosigner.test",
      COSIGNER_TOKEN: "test-cosigner-token",
      LEDGER_OPERATOR_ADDRESS: "0x2",
      LEDGER_OPERATOR_PRIVATE_KEY: "0x3",
      RELAY: {
        idFromName: (id: string) => id,
        get: () => ({ realmEntry: async () => structuredClone({ error: { status: 409, code: "realm_not_owned" } }) }),
      },
      IDENTITY: { authenticate: async () => ({ realmsId: "0x2" }), accountForRealmsId: async () => "0x3" },
    } as never,
  );
  expect(response.status).toBe(409);
  expect(await response.json()).toEqual({ error: "realm_not_owned" });
});

const operatorEnv = (relay: Record<string, unknown>) => ({
  ENVIRONMENT: "staging",
  BASE_URL: "https://app.test",
  L2_RPC_URL: "https://ledger.test",
  OPERATOR_TOKEN: "test",
  SHARD_LEDGER_OPERATOR_PRIVATE_KEY: "0x1",
  COSIGNER_URL: "https://cosigner.test",
  COSIGNER_TOKEN: "test-cosigner-token",
  LEDGER_OPERATOR_ADDRESS: "0x2",
  LEDGER_OPERATOR_PRIVATE_KEY: "0x3",
  RELAY: { idFromName: (id: string) => id, get: () => relay },
  IDENTITY: { accountForRealmsId: vi.fn(async () => "0x3") },
});
const operatorOf = (relay: Record<string, unknown>) =>
  new ValueOperator({} as ExecutionContext, operatorEnv(relay) as never);

it("answers no operator credit on the public route: credits arrive only through the service binding", async () => {
  for (const path of ["seal", "direct-seal", "fragments", "pack"]) {
    const response = await worker.fetch(
      new Request(`https://app.test/api/value/operator/${path}`, {
        method: "POST",
        headers: { authorization: "Bearer test", "content-type": "application/json" },
        body: JSON.stringify({ chainId: "0x1", gameId: 7, realmsId: "0x2", id: "friend:1", amount: 1 }),
      }),
      operatorEnv({}) as never,
    );
    expect(response.status).toBe(404);
  }
});

it("credits a friend's Fragments and passes its id through unchanged", async () => {
  const credit = vi.fn(async () => ({ entry: { id: "0x77" } }));
  const operator = operatorOf({ creditFragments: credit });
  const body = { chainId: "0x1", gameId: 7, realmsId: "0x2", id: "friend:0x1:7:0xabc", amount: 100 };
  const invalid = { error: { status: 400, code: "invalid_fragment_credit" } };
  expect(await operator.creditFragments({ ...body, account: "0x9" })).toEqual(invalid);
  expect(await operator.creditFragments({ ...body, amount: 0 })).toEqual(invalid);
  expect(await operator.creditFragments({ ...body, id: "" })).toEqual(invalid);
  expect(credit).not.toHaveBeenCalled();
  expect(await operator.creditFragments(body)).toEqual({ entry: { id: "0x77" } });
  expect(credit).toHaveBeenCalledExactlyOnceWith(body);
});

it("removes a device while the relay's value stream is halted, and refuses a removal it cannot read", async () => {
  const data = new Map<string, unknown>();
  const storage = { get: async (key: string) => data.get(key), list: async () => new Map() };
  const relay = new ValueRelay(
    { storage } as unknown as DurableObjectState,
    { ...operatorEnv({}), IDENTITY: {} } as never,
  );
  data.set("progress", { nextBlock: 1, halted: "0xfault", reason: "test" });
  const operator = operatorOf(relay as never);
  const removal = { chainId: "0x1", account: "0x123", deviceKey: "0xdead", signature: ["0x5", "0x6"] };
  expect(
    await operator.creditFragments({ chainId: "0x1", gameId: 7, realmsId: "0x2", id: "friend:1", amount: 1 }),
  ).toEqual({ error: { status: 503, code: "value_service_unavailable" } });
  expect(await operator.removeDevice(removal)).toEqual({ entry: { deviceKey: "0xdead" } });
  expect(revoked.mock.calls).toEqual([["0x5", "https://shard.test", "0x123", "0xdead", ["0x5", "0x6"]]]);
  expect(await operator.removeDevice({ ...removal, signature: ["0x5"] })).toEqual({
    error: { status: 400, code: "invalid_device_removal" },
  });
});

it("joins devices while the value stream is halted, reading the chain's manifest once until a send fails", async () => {
  const storage = memoryStorage({ progress: { nextBlock: 1, halted: "0xfault", reason: "test" } });
  const relay = new ValueRelay(
    { storage } as unknown as DurableObjectState,
    { ...operatorEnv({}), IDENTITY: {} } as never,
  );
  const operator = operatorOf(relay as never);
  const join = { chainId: "0x1", realmsId: "0x4dcc", deviceKey: "0xdead", signature: ["0x5", "0x6"] };
  manifestRead.mockClear();

  expect(await operator.joinDevice(join)).toEqual({ entry: { deviceKey: "0xdead" } });
  expect(await operator.joinDevice(join)).toEqual({ entry: { deviceKey: "0xdead" } });
  expect(joined.mock.calls).toEqual(
    Array.from({ length: 2 }, () => ["0x5", "https://shard.test", "0x4dcc", "0xdead", ["0x5", "0x6"]]),
  );
  expect(manifestRead).toHaveBeenCalledTimes(1);

  joined.mockRejectedValueOnce(new Error("shard_receipt_unavailable"));
  expect(await operator.joinDevice(join)).toEqual({ error: { status: 503, code: "value_service_unavailable" } });
  expect(await operator.joinDevice(join)).toEqual({ entry: { deviceKey: "0xdead" } });
  expect(manifestRead).toHaveBeenCalledTimes(2);
  expect(await operator.joinDevice({ ...join, account: "0x1" })).toEqual({
    error: { status: 400, code: "invalid_device_join" },
  });
});

it("sends one join for a player who asks again while it waits, and a new one once it has ended", async () => {
  const relay = new ValueRelay(
    { storage: memoryStorage({}) } as unknown as DurableObjectState,
    { ...operatorEnv({}), IDENTITY: {} } as never,
  );
  const operator = operatorOf(relay as never);
  const join = { chainId: "0x1", realmsId: "0x4dcc", deviceKey: "0xdead", signature: ["0x5", "0x6"] };
  const failed = { error: { status: 503, code: "value_service_unavailable" } };
  const entered = { entry: { deviceKey: "0xdead" } };
  const heldJoin = () => {
    let end!: { land: (transaction: string) => void; fail: (error: Error) => void };
    const held = new Promise<string>((land, fail) => {
      end = { land, fail };
    });
    joined.mockImplementationOnce(() => held);
    return end;
  };
  joined.mockClear();

  const first = heldJoin();
  const failing = [operator.joinDevice(join), operator.joinDevice(join)];
  await vi.waitFor(() => expect(joined).toHaveBeenCalledTimes(1));
  first.fail(new Error("shard_receipt_unavailable"));
  expect(await Promise.all(failing)).toEqual([failed, failed]);
  expect(joined).toHaveBeenCalledTimes(1);

  const second = heldJoin();
  const entering = [operator.joinDevice(join), operator.joinDevice({ ...join, signature: ["0x7", "0x8"] })];
  await vi.waitFor(() => expect(joined).toHaveBeenCalledTimes(2));
  second.land("0xabc");
  expect(await Promise.all(entering)).toEqual([entered, entered]);
  expect(joined).toHaveBeenCalledTimes(2);

  expect(await operator.joinDevice(join)).toEqual(entered);
  expect(joined).toHaveBeenCalledTimes(3);
});

it("sends the joins of two players who use one device each on their own", async () => {
  const relay = new ValueRelay(
    { storage: memoryStorage({}) } as unknown as DurableObjectState,
    { ...operatorEnv({}), IDENTITY: {} } as never,
  );
  const operator = operatorOf(relay as never);
  const join = { chainId: "0x1", realmsId: "0x4dcc", deviceKey: "0xdead", signature: ["0x5", "0x6"] };
  joined.mockClear();
  await Promise.all([operator.joinDevice(join), operator.joinDevice({ ...join, realmsId: "0x4dcd" })]);
  expect(joined.mock.calls.map(([, , realmsId]) => realmsId).sort()).toEqual(["0x4dcc", "0x4dcd"]);
});

it("takes devices while its own was seen on the chain and no change failed since the last that passed", async () => {
  vi.useFakeTimers({ now: 1_000_000_000 });
  try {
    const storage = memoryStorage({});
    const relay = new ValueRelay(
      { storage } as unknown as DurableObjectState,
      { ...operatorEnv({}), IDENTITY: {} } as never,
    );
    const operator = operatorOf(relay as never);
    const join = { chainId: "0x1", realmsId: "0x4dcc", deviceKey: "0xdead", signature: ["0x5", "0x6"] };
    expect(await operator.takesDevices("0x1")).toBe(false);
    await relay.tick("0x1");
    expect(await operator.takesDevices("0x1")).toBe(true);

    const reverted = (reason: string) => new Error("shard_invoke_reverted", { cause: reason });
    const moved = { error: { status: 409, code: "device_counter_moved" } };
    joined.mockRejectedValueOnce(reverted("invalid guardian signature"));
    expect(await operator.joinDevice(join)).toEqual(moved);
    revoked.mockRejectedValueOnce(reverted("invalid guardian signature"));
    const removal = { chainId: "0x1", account: "0x123", deviceKey: "0xdead", signature: ["0x5", "0x6"] };
    expect(await operator.removeDevice(removal)).toEqual(moved);
    expect(await operator.takesDevices("0x1")).toBe(true);

    joined.mockRejectedValueOnce(new Error("shard_receipt_unavailable"));
    await operator.joinDevice(join);
    expect(await operator.takesDevices("0x1")).toBe(false);
    await operator.joinDevice(join);
    expect(await operator.takesDevices("0x1")).toBe(true);

    joined.mockRejectedValueOnce(new Error("shard_receipt_unavailable"));
    await operator.joinDevice(join);
    vi.advanceTimersByTime(301_000);
    expect(await operator.takesDevices("0x1")).toBe(false);
    await relay.tick("0x1");
    expect(await operator.takesDevices("0x1")).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

it("answers chain refusals with their codes, and a relay that cannot be reached as unavailable", async () => {
  const refusal = (status: number, code: string) => ({ error: { status, code } });
  const operator = operatorOf({
    grantDirectSeal: vi.fn().mockResolvedValueOnce(refusal(409, "seal_already_held")),
    creditPack: vi.fn().mockResolvedValueOnce(refusal(409, "pack_already_claimed")),
    creditFragments: vi.fn().mockRejectedValueOnce(new Error("durable object reset")),
  });
  const owner = { chainId: "0x1", gameId: 7, realmsId: "0x2" };
  expect(await operator.grantDirectSeal({ ...owner, id: "stripe:pi_seal_2" })).toEqual(
    refusal(409, "seal_already_held"),
  );
  expect(await operator.creditPack({ ...owner, id: "stripe:pi_pack_2", packId: "Welcome" })).toEqual(
    refusal(409, "pack_already_claimed"),
  );
  expect(await operator.creditFragments({ ...owner, id: "lords:0xabc", amount: 100 })).toEqual(
    refusal(503, "value_service_unavailable"),
  );
});

it.each([[[]], [[{ job: "pay race rewards", game: 7, code: "race_unfunded", cause: "race_unfunded" }]], [undefined]])(
  "shard health is green only after a tick whose shard jobs all succeeded: %j",
  async (job_failures) => {
    const data = new Map<string, unknown>([
      ["shardTick", { checked_at: Math.floor(Date.now() / 1000), value: { status: "ready" }, job_failures }],
    ]);
    const relay = new ValueRelay(
      {
        storage: { get: async (key: string) => data.get(key), list: async () => new Map() },
      } as unknown as DurableObjectState,
      {} as never,
    );
    expect((await relay.shardHealth()).success).toBe(job_failures?.length === 0);
  },
);
