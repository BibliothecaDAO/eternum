import { gameRegistryRow } from "../test-support/game-registry";
// @vitest-environment node

import { PLAY_REFUSALS, TransactionType } from "@bibliothecadao/provider";
import { sharedWords, type NativeWorldBindings } from "@bibliothecadao/types";
import bindings from "../../../../contracts/l3/world-native/schema/bindings.json";
import release from "../../../../contracts/l3/world-native/schema/release-definition.json";
import { EDAMode, hash, transaction, type AccountInterface, type InvocationsSignerDetails } from "starknet";
import { afterEach, describe, expect, it, vi } from "vitest";

import { disposeActiveGameSyncRuntime, installFreshGameSyncRuntime } from "../sync/game-sync-runtime";
import type { HeraldSocket } from "../sync/herald-game-sync-transport";
import { HERALD_GAME_FINALIZED_CLOSE } from "../sync/herald-http-types";
import { createManualGameSyncScheduler } from "../sync/scheduler";
import { createGameClient, type CreateGameClientInput } from "./game-client";
import { TransactionNoAnswerError } from "./transaction-answer";
import * as shardMetadata from "./shard";
import retiredTown from "./fixtures/retired-town.json";
import { researchLevel } from "../utils/realm-research";
import { buildStoryEventPresentation } from "../systems/story-event-formatter";
import { nativeResearchConstants as research } from "../../../../contracts/l3/world-native/schema/balance.gen";
import { releaseLine } from "../test-support/releases";

vi.mock("../../../../deploy/release/native-release", async (original) => {
  const { NATIVE_RELEASES } = await original<typeof import("../../../../deploy/release/native-release")>();
  return { NATIVE_RELEASES: { frontier: { ...NATIVE_RELEASES.frontier, since: 1 } } };
});

class FakeSocket implements HeraldSocket {
  public onclose: (() => void) | null = null;
  public onerror: (() => void) | null = null;
  public onmessage: ((event: { data: unknown }) => void) | null = null;
  public onopen: (() => void) | null = null;
  public closed = false;

  public close(): void {
    if (this.closed) return;
    this.closed = true;
    this.onclose?.();
  }

  public send(): void {}

  public receive(message: unknown): void {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
}

const hello = {
  confirmed_block: 12,
  confirmed_timestamp: 1_790_000_000,
  epoch: "epoch-a",
  preconfirmed_block: null,
  seq: 0,
  type: "hello",
};
const rulesSnapshot = {
  type: "snapshot",
  epoch: "epoch-a",
  seq: 0,
  model: "SliceRules",
  rows: [
    {
      key: hash.computePoseidonHashOnElements([54]),
      value: { ...release.definition.rules, game_id: 54, day_unit_seconds: 0 },
    },
  ],
};
const releaseSnapshot = {
  type: "snapshot",
  epoch: "epoch-a",
  seq: 0,
  model: "GameRelease",
  rows: [
    {
      key: hash.computePoseidonHashOnElements([54]),
      value: { game_id: 54, release_id: 1, created_release_id: 1 },
    },
  ],
};
const registrySnapshot = {
  type: "snapshot",
  epoch: "epoch-a",
  seq: 0,
  model: "GameRegistry",
  rows: [{ key: "0x36", value: gameRegistryRow({ game_id: 54 }) }],
};
const reviewRegistry = {
  model: "GameRegistry",
  rows: [
    {
      key: "0x36",
      value: gameRegistryRow({
        name: "0x7465737432",
        seed: "0x1",
        scheduled_end_at: "0x6ad5da80",
        end_at: "0x6ad5da80",
        game_id: 54,
        settled: true,
        start_main_at: "0x6ad5cf60",
        start_settling_at: "0x6ad5ce34",
      }),
    },
  ],
};

const snapshotEnd = { epoch: "epoch-a", seq: 0, type: "snapshot_end" };

const flushMicrotasks = async (count = 8): Promise<void> => {
  for (let index = 0; index < count; index += 1) await Promise.resolve();
};

const createHarness = (overrides: Partial<CreateGameClientInput> = {}) => {
  const sockets: FakeSocket[] = [];
  const scheduler = createManualGameSyncScheduler();
  const input: CreateGameClientInput = {
    shard: {
      url: "http://herald.test",
      chainId: "0x1",
      releases: releaseLine(bindings.schemaIdentity, [1]),
      rpcUrl: "http://127.0.0.1:1",
      accountClassHash: "0x2",
      guardianPublicKey: "0x3",
      contracts: { games: "0x1" },
      worldAddress: "0x1",
      l2GasBound: 0x47868c00n,
    },
    gameId: 54,
    bindings: bindings as unknown as NativeWorldBindings,
    scheduler,
    socketFactory: () => {
      const socket = new FakeSocket();
      sockets.push(socket);
      return socket;
    },
    ...overrides,
  };

  const manifest = {
    version: 1,
    ...input.shard,
    l2GasBound: "0x47868c00",
    releases: releaseLine(bindings.schemaIdentity, [1, 2]),
  };
  const fetchManifest = vi.fn(async (_url?: string, _init?: RequestInit) => new Response(JSON.stringify(manifest)));
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) =>
    new URL(url).pathname.endsWith("/entry") ? new Response(null, { status: 503 }) : fetchManifest(url, init),
  );

  const settle = async <T>(promise: Promise<T>): Promise<T> => {
    let settled = false;
    const tracked = promise.finally(() => {
      settled = true;
    });
    for (let round = 0; round < 50 && (!settled || scheduler.pendingCount() > 0); round += 1) {
      scheduler.flushNext();
      await flushMicrotasks();
    }
    return tracked;
  };

  return { input, sockets, settle, fetchManifest, manifest, scheduler };
};

afterEach(() => {
  disposeActiveGameSyncRuntime();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** The player's own account: it signs and sends the play invoke itself, which lands in the next block. */
const playerAccount = (address = "0x111") => {
  const execute = vi.fn(async (..._args: unknown[]) => ({ transaction_hash: "0xabc" }));
  const getNonce = async () => "0x0";
  const getTransactionStatus = async () => ({ finality_status: "PRE_CONFIRMED" });
  return { account: { address, execute, getNonce, getTransactionStatus } as unknown as AccountInterface, execute };
};
const explore = { kind: "Explore", value: { explorer_id: 9, direction: 2 } } as const;
const playCalldata = (execute: ReturnType<typeof playerAccount>["execute"]) =>
  (execute.mock.calls[0]![0] as { calldata: string[] }).calldata;

const numberedAccount = (address: string) => {
  const execute = vi.fn(async (..._args: unknown[]) => ({ transaction_hash: `0xa${execute.mock.calls.length}` }));
  const getNonce = async () => "0x0";
  const getTransactionStatus = async () => ({ finality_status: "PRE_CONFIRMED" });
  return { account: { address, execute, getNonce, getTransactionStatus } as unknown as AccountInterface, execute };
};
const releaseMoves = (socket: FakeSocket, seq: number) =>
  socket.receive({
    type: "diff",
    epoch: "epoch-a",
    seq,
    block: 13,
    preconfirmed: false,
    del: [],
    set: [
      {
        model: "GameRelease",
        key: releaseSnapshot.rows[0]!.key,
        value: { game_id: 54, release_id: 2, created_release_id: 1 },
      },
    ],
  });
const staleReleaseReverted = (socket: FakeSocket, seq: number, transactionHash: string) =>
  socket.receive({
    type: "tx",
    epoch: "epoch-a",
    seq,
    hash: transactionHash,
    block: 13,
    status: "REVERTED",
    revert_reason: 'Transaction execution has failed:\n0: Error in the called contract:\n"stale release".\n',
  });

const bootClient = async (harness: ReturnType<typeof createHarness>) => {
  const creation = createGameClient(harness.input);
  await vi.waitFor(() => expect(harness.sockets).toHaveLength(1));
  harness.sockets[0]!.receive(hello);
  await flushMicrotasks();
  harness.sockets[0]!.receive(rulesSnapshot);
  harness.sockets[0]!.receive(releaseSnapshot);
  harness.sockets[0]!.receive(registrySnapshot);
  harness.sockets[0]!.receive(snapshotEnd);
  return harness.settle(creation);
};

describe("createGameClient", () => {
  it("resynchronizes the account nonce when Herald reports another tab's transaction", async () => {
    const address = "0x502002";
    const harness = createHarness({ actor: address });
    const client = await bootClient(harness);
    let nonce = 7n;
    let sequence = 0;
    const nonces: bigint[] = [];
    const report = (transactionHash: string) =>
      harness.sockets[0]!.receive({
        type: "tx",
        epoch: "epoch-a",
        seq: ++sequence,
        hash: transactionHash,
        block: null,
        status: "PRE_CONFIRMED",
      });
    const account = {
      address,
      getNonce: vi.fn(async () => `0x${nonce.toString(16)}`),
      getTransactionStatus: vi.fn(() => Promise.reject(new Error("Node read forbidden while Herald answers"))),
      execute: vi.fn(async (calls, details) => {
        nonces.push(BigInt(details.nonce));
        if (BigInt(details.nonce) !== nonce) throw Object.assign(new Error("Invalid nonce"), { code: 52 });
        nonce++;
        const transactionHash = hash.calculateInvokeTransactionHash({
          ...details,
          senderAddress: address,
          compiledCalldata: transaction.getExecuteCalldata([calls], "1"),
          chainId: "0x1" as InvocationsSignerDetails["chainId"],
          nonceDataAvailabilityMode: EDAMode.L1,
          feeDataAvailabilityMode: EDAMode.L1,
        });
        queueMicrotask(() => report(transactionHash));
        return { transaction_hash: transactionHash };
      }),
    };
    const send = () =>
      harness.settle(
        client.setup.network.provider.submitCommand(
          account as unknown as AccountInterface,
          explore,
          TransactionType.EXPLORE,
        ),
      );
    try {
      await send();
      // A second tab signs at the chain's next nonce, outside this client's local submission registry.
      nonce++;
      report("0xf002");
      await flushMicrotasks(30);
      await send();
      await send();
      expect(nonces).toEqual([7n, 9n, 10n]);
      expect(account.getNonce).toHaveBeenCalledTimes(2);
      expect(account.getTransactionStatus).not.toHaveBeenCalled();
    } finally {
      client.dispose();
    }
  });

  it("keeps every client in one process live: each owns its runtime", async () => {
    const first = createHarness({ actor: "0x111" });
    const second = createHarness({ actor: "0x222" });
    const firstClient = await bootClient(first);
    const secondClient = await bootClient(second);

    expect(first.sockets[0]!.closed).toBe(false);
    expect(firstClient.runtime.getStatus()).toBe("running");
    expect(secondClient.runtime.getStatus()).toBe("running");
    firstClient.dispose();
    expect(second.sockets[0]!.closed).toBe(false);
    secondClient.dispose();
  });

  it("sends a command as the player's own play invoke, pinned to the game's release", async () => {
    const harness = createHarness({ actor: "0x111" });
    const client = await bootClient(harness);
    const { account, execute } = playerAccount();
    void client.setup.network.provider.submitCommand(account, explore, TransactionType.EXPLORE).catch(() => undefined);
    await vi.waitFor(() => expect(execute).toHaveBeenCalledOnce());
    expect(execute.mock.calls[0]![0]).toMatchObject({ contractAddress: "0x1", entrypoint: "play" });
    expect(playCalldata(execute).slice(0, 2)).toEqual(["54", "1"]);
    client.dispose();
  });

  it("holds a woken tab's first action until the resumed stream brings the walked release, then sends at it", async () => {
    const harness = createHarness({ actor: "0x5e1" });
    const client = await bootClient(harness);
    harness.sockets[0]!.close();
    const { account, execute } = playerAccount("0x5e1");
    void client.setup.network.provider.submitCommand(account, explore, TransactionType.EXPLORE).catch(() => undefined);
    await vi.waitFor(() => expect(harness.sockets).toHaveLength(2));
    await flushMicrotasks(30);
    expect(execute).not.toHaveBeenCalled();

    const woken = harness.sockets[1]!;
    woken.receive({ ...hello, confirmed_block: 13 });
    await flushMicrotasks();
    const walked = { ...releaseSnapshot.rows[0]!, value: { game_id: 54, release_id: 2, created_release_id: 1 } };
    for (const message of [rulesSnapshot, { ...releaseSnapshot, rows: [walked] }, registrySnapshot, snapshotEnd])
      woken.receive(message);
    await vi.waitFor(() => expect(execute).toHaveBeenCalledOnce());
    expect(playCalldata(execute)[1]).toBe("2");
    client.dispose();
  });

  it("resends once, at the walked release, an action the shard refused as sent on the release before", async () => {
    const harness = createHarness({ actor: "0x5e2" });
    const client = await bootClient(harness);
    const socket = harness.sockets[0]!;
    const { account, execute } = numberedAccount("0x5e2");
    const provider = client.setup.network.provider;
    const completed: string[] = [];
    const failed: unknown[] = [];
    provider.on("transactionComplete", (payload) => completed.push(payload.details.transaction_hash));
    provider.on("transactionFailed", (payload) => failed.push(payload));
    void provider.submitCommand(account, explore, TransactionType.EXPLORE).catch(() => undefined);
    await vi.waitFor(() => expect(execute).toHaveBeenCalledOnce());

    releaseMoves(socket, 1);
    staleReleaseReverted(socket, 2, "0xa1");
    await harness.settle(Promise.resolve());
    await vi.waitFor(() => expect(execute).toHaveBeenCalledTimes(2));
    expect((execute.mock.calls[1]![0] as { calldata: string[] }).calldata[1]).toBe("2");
    socket.receive({ type: "tx", epoch: "epoch-a", seq: 3, hash: "0xa2", block: 14, status: "SUCCEEDED" });
    await harness.settle(Promise.resolve());
    await vi.waitFor(() => expect(completed).toEqual(["0xa1"]));
    await expect(client.waitForAction("0xa1")).resolves.toMatchObject({ hash: "0xa2", status: "SUCCEEDED" });
    expect(execute).toHaveBeenCalledTimes(2);
    expect(failed).toEqual([]);
    client.dispose();
  });

  it("answers a resent stale action within the first send's answer window, never a fresh one from the resend", async () => {
    const harness = createHarness({ actor: "0x5e6" });
    const client = await bootClient(harness);
    const socket = harness.sockets[0]!;
    vi.useFakeTimers();
    const { account, execute } = numberedAccount("0x5e6");
    const provider = client.setup.network.provider;
    const failed: { error?: unknown }[] = [];
    provider.on("transactionFailed", (payload) => failed.push(payload));
    void provider.submitCommand(account, explore, TransactionType.EXPLORE).catch(() => undefined);
    await vi.advanceTimersByTimeAsync(0);
    expect(execute).toHaveBeenCalledOnce();

    await vi.advanceTimersByTimeAsync(10_000);
    releaseMoves(socket, 1);
    staleReleaseReverted(socket, 2, "0xa1");
    await harness.settle(Promise.resolve());
    await vi.advanceTimersByTimeAsync(0);
    expect(execute).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(3_900);
    expect(failed).toEqual([]);
    await vi.advanceTimersByTimeAsync(200);
    expect(failed).toHaveLength(1);
    expect((failed[0]!.error as Error).message).toBe(new TransactionNoAnswerError("0xa2").message);
    client.dispose();
  });

  it("says the game was updated, without a second send, when the release never moved past a stale action", async () => {
    const harness = createHarness({ actor: "0x5e3" });
    const client = await bootClient(harness);
    const socket = harness.sockets[0]!;
    const { account, execute } = numberedAccount("0x5e3");
    const provider = client.setup.network.provider;
    const failed: { message: string }[] = [];
    provider.on("transactionFailed", (payload) => failed.push(payload));
    void provider.submitCommand(account, explore, TransactionType.EXPLORE).catch(() => undefined);
    await vi.waitFor(() => expect(execute).toHaveBeenCalledOnce());

    staleReleaseReverted(socket, 1, "0xa1");
    await harness.settle(Promise.resolve());
    await vi.waitFor(() => expect(failed).toHaveLength(1));
    expect(failed[0]!.message).toBe(sharedWords.revert.staleRelease);
    expect(execute).toHaveBeenCalledOnce();
    client.dispose();
  });

  it("says why a resend at the walked release was refused, on the first action's row, not that the game was updated", async () => {
    const harness = createHarness({ actor: "0x5e4" });
    const client = await bootClient(harness);
    const socket = harness.sockets[0]!;
    const { account, execute } = numberedAccount("0x5e4");
    execute.mockImplementationOnce(async () => ({ transaction_hash: "0xa1" }));
    execute.mockImplementationOnce(async () => {
      throw { code: -32010, data: { reason: "unavailable" } };
    });
    const provider = client.setup.network.provider;
    const failed: { message: string; transactionHash?: string; failureKind?: string }[] = [];
    provider.on("transactionFailed", (payload) => failed.push(payload));
    void provider.submitCommand(account, explore, TransactionType.EXPLORE).catch(() => undefined);
    await vi.waitFor(() => expect(execute).toHaveBeenCalledOnce());

    releaseMoves(socket, 1);
    staleReleaseReverted(socket, 2, "0xa1");
    await harness.settle(Promise.resolve());
    await vi.waitFor(() => expect(failed).toHaveLength(1));
    expect(failed[0]).toMatchObject({
      message: PLAY_REFUSALS.unavailable,
      transactionHash: "0xa1",
      failureKind: "not_sent",
    });
    expect(execute).toHaveBeenCalledTimes(2);
    client.dispose();
  });

  it("fails a command the stream holds past the send hold as not sent, in the words to try again, and sends nothing", async () => {
    const harness = createHarness({ actor: "0x5e5" });
    const client = await bootClient(harness);
    vi.useFakeTimers();
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { account, execute } = numberedAccount("0x5e5");
    const provider = client.setup.network.provider;
    const failed: { stage?: string; failureKind?: string; error?: unknown }[] = [];
    provider.on("transactionFailed", (payload) => failed.push(payload));
    harness.sockets[0]!.close();
    await vi.advanceTimersByTimeAsync(300);
    harness.sockets[1]!.receive({ ...hello, confirmed_block: 20 });
    void provider.submitCommand(account, explore, TransactionType.EXPLORE).catch(() => undefined);

    await vi.advanceTimersByTimeAsync(14_900);
    expect(failed).toEqual([]);
    await vi.advanceTimersByTimeAsync(100);
    expect(failed).toHaveLength(1);
    expect(failed[0]).toMatchObject({ stage: "submit", failureKind: "not_sent" });
    expect((failed[0]!.error as Error).message).toBe(PLAY_REFUSALS.unreached);
    expect(execute).not.toHaveBeenCalled();
    warning.mockRestore();
    client.dispose();
  });

  it("starts again by itself a stream stopped by a snapshot it could not apply, so the press after a held one sends", async () => {
    const seen: string[] = [];
    const harness = createHarness({
      actor: "0x5e6",
      observer: {
        onConnection: (reachable) => seen.push(reachable ? "connected" : "reconnecting"),
        onLiveApplyFailed: () => seen.push("failed"),
      },
    });
    const client = await bootClient(harness);
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { account, execute } = numberedAccount("0x5e6");
    const provider = client.setup.network.provider;
    const failed: { error?: unknown }[] = [];
    provider.on("transactionFailed", (payload) => failed.push(payload));
    const press = () => void provider.submitCommand(account, explore, TransactionType.EXPLORE).catch(() => undefined);
    const sendSnapshot = (socket: FakeSocket, epoch: string, registryRows = registrySnapshot.rows) => {
      for (const message of [rulesSnapshot, releaseSnapshot, { ...registrySnapshot, rows: registryRows }])
        socket.receive({ ...message, epoch, seq: 0 });
      socket.receive({ ...snapshotEnd, epoch });
    };
    const elapse = async (ms: number) => {
      for (let step = 0; step < ms / 100; step += 1) {
        await vi.advanceTimersByTimeAsync(100);
        harness.scheduler.flushNext();
      }
    };

    const retried = client.recover().catch(() => undefined);
    await elapse(500);
    const refused = harness.sockets.at(-1)!;
    refused.receive({ ...hello, epoch: "epoch-b", confirmed_block: 20 });
    sendSnapshot(refused, "epoch-b", [
      ...registrySnapshot.rows,
      { key: "not-a-felt", value: registrySnapshot.rows[0]!.value },
    ]);
    await elapse(500);
    await retried;
    expect(seen.at(-1)).toBe("failed");

    await elapse(1_000);
    const cut = harness.sockets.at(-1)!;
    expect(cut).not.toBe(refused);
    cut.receive({ ...hello, epoch: "epoch-c", confirmed_block: 25 });
    cut.receive({ ...rulesSnapshot, epoch: "epoch-c" });
    press();
    await elapse(15_100);
    expect(failed).toHaveLength(1);
    expect((failed[0]!.error as Error).message).toBe(PLAY_REFUSALS.unreached);

    const resumed = harness.sockets.at(-1)!;
    expect(resumed).not.toBe(cut);
    resumed.receive({ ...hello, epoch: "epoch-d", confirmed_block: 30 });
    sendSnapshot(resumed, "epoch-d");
    await elapse(500);
    press();
    await elapse(1_000);
    expect(execute).toHaveBeenCalledOnce();
    expect(seen.at(-1)).toBe("connected");
    client.dispose();
  });

  it("sends a player's next command at once and writes Herald facts at 300 ms despite a 19 s node visibility gap", async () => {
    const harness = createHarness({ actor: "0x303019" });
    const client = await bootClient(harness);
    vi.useFakeTimers();
    const provider = client.setup.network.provider;
    const notFound = () => Promise.reject(Object.assign(new Error("Transaction hash not found"), { code: 29 }));
    vi.spyOn(provider.provider, "getTransactionReceipt").mockImplementation(notFound);
    let sequence = 0;
    const nonces: string[] = [];
    const execute = vi.fn(async (_calls, details) => {
      nonces.push(String(details.nonce));
      const ordinal = nonces.length;
      const transactionHash = `0x${ordinal}`;
      setTimeout(() => {
        harness.sockets[0]!.receive({
          type: "diff",
          epoch: "epoch-a",
          seq: ++sequence,
          block: null,
          preconfirmed: true,
          transaction_hash: transactionHash,
          del: [],
          set: [
            {
              model: "EntityName",
              key: hash.computePoseidonHashOnElements([54, 9]),
              value: { game_id: 54, entity_id: 9, name: String(ordinal) },
            },
          ],
        });
        harness.sockets[0]!.receive({
          type: "tx",
          epoch: "epoch-a",
          seq: ++sequence,
          hash: transactionHash,
          block: null,
          status: "PRE_CONFIRMED",
        });
      }, 300);
      return { transaction_hash: transactionHash };
    });
    const getNonce = vi.fn(async () => "0x7");
    const account = {
      address: "0x303019",
      execute,
      getNonce,
      getTransactionStatus: vi.fn(notFound),
    } as unknown as AccountInterface;
    const complete = vi.fn();
    const failed = vi.fn();
    provider.on("transactionComplete", complete);
    provider.on("transactionFailed", failed);
    try {
      const first = provider.submitCommand(account, explore, TransactionType.EXPLORE);
      const next = provider.submitCommand(account, explore, TransactionType.EXPLORE);
      await vi.advanceTimersByTimeAsync(299);
      expect(nonces).toEqual(["0x7", "0x8"]);
      expect(complete).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      await Promise.all([first, next]);
      expect(client.setup.store.require("EntityName", { game_id: 54, entity_id: 9 }).name).toBe(2n);
      expect(complete).toHaveBeenCalledTimes(2);
      expect(getNonce).toHaveBeenCalledOnce();
      await vi.advanceTimersByTimeAsync(19_000);
      expect(failed).not.toHaveBeenCalled();
    } finally {
      client.dispose();
    }
  });

  it("visits a realm for a spectator or a connected player, and connecting again leaves the visit", async () => {
    const harness = createHarness({ actor: "0x111" });
    const client = await bootClient(harness);
    const send = vi.spyOn(harness.sockets[0]!, "send");
    // A spectator watches a realm: the stream carries it alone, with no actor.
    client.visit("0x222");
    expect(send).toHaveBeenLastCalledWith(JSON.stringify({ type: "select_actor", actor: null, visit: "0x222" }));
    client.connect({ address: "0x111" } as AccountInterface);
    client.visit("0x222");
    expect(send).toHaveBeenLastCalledWith(JSON.stringify({ type: "select_actor", actor: "0x111", visit: "0x222" }));
    client.connect({ address: "0x111" } as AccountInterface);
    expect(send).toHaveBeenLastCalledWith(JSON.stringify({ type: "select_actor", actor: "0x111", visit: null }));
    client.dispose();
  });

  it("watches a finished game from its final state, read again in each scope through connect, visit and disconnect", async () => {
    const harness = createHarness();
    // The finished game as Herald archived it: its rules, its release and its registry, ended at 1,792,400,000.
    const review = {
      confirmed_block: 640,
      game_id: "54",
      models: [rulesSnapshot, releaseSnapshot].map(({ model, rows }) => ({ model, rows })).concat(reviewRegistry),
    };
    const fetches = vi.fn(async (url: string) =>
      new URL(url).pathname.endsWith("/games/54/review/snapshot")
        ? new Response(JSON.stringify(review))
        : new Response(JSON.stringify(harness.manifest)),
    );
    vi.stubGlobal("fetch", fetches);
    const reviewReads = () =>
      fetches.mock.calls.map(([url]) => new URL(url)).filter(({ pathname }) => pathname.endsWith("/review/snapshot"));
    const creation = createGameClient(harness.input);
    await vi.waitFor(() => expect(harness.sockets).toHaveLength(1));
    // Herald refuses a finalized game's stream for good.
    (harness.sockets[0]!.onclose as unknown as (event: { code: number }) => void)({
      code: HERALD_GAME_FINALIZED_CLOSE,
    });
    const client = await harness.settle(creation);
    const scheduler = harness.input.scheduler as ReturnType<typeof createManualGameSyncScheduler>;
    // The runtime applies a gate change through its ingest queue, which this harness runs by hand.
    const drain = async () => {
      for (let round = 0; round < 20; round += 1) {
        scheduler.flushNext();
        await flushMicrotasks();
      }
    };
    const scope = () => client.setup.store.subscriptionScope();
    await drain();
    expect(scope()).toHaveProperty("known");
    client.connect({ address: "0x111" } as AccountInterface);
    await drain();
    expect(scope()).toHaveProperty("known");
    client.visit("0x222");
    await drain();
    expect(scope()).toHaveProperty("known");
    client.disconnect();
    await drain();
    expect(scope()).toHaveProperty("known");
    expect(harness.sockets).toHaveLength(1);
    expect(reviewReads().map(({ search }) => search)).toEqual(["", "?actor=0x111", "?actor=0x111&visit=0x222", ""]);
    client.dispose();
  });

  it("opens and submits a release-1 game when the shard's current release is 2", async () => {
    const harness = createHarness();
    harness.fetchManifest.mockResolvedValue(new Response(JSON.stringify({ ...harness.manifest, releaseId: "2" })));
    harness.input.shard = await shardMetadata.openShard("http://herald.test", bindings.schemaIdentity);
    const creation = createGameClient(harness.input);
    await vi.waitFor(() => expect(harness.sockets).toHaveLength(1));
    const socket = harness.sockets[0]!;
    socket.receive(hello);
    await flushMicrotasks();
    for (const message of [rulesSnapshot, releaseSnapshot, registrySnapshot, snapshotEnd]) socket.receive(message);
    const client = await harness.settle(creation);
    const { account, execute } = playerAccount();
    void client.setup.network.provider.submitCommand(account, explore, TransactionType.EXPLORE).catch(() => undefined);
    await vi.waitFor(() => expect(execute).toHaveBeenCalledOnce());
    expect(playCalldata(execute)[1]).toBe("1");
    expect(harness.fetchManifest).toHaveBeenCalledOnce();
    expect(harness.fetchManifest.mock.calls[0]).toEqual(["http://herald.test/manifest", expect.any(Object)]);
    expect(socket.closed).toBe(false);
    client.dispose();
  });

  it.each(["503", "timeout"])("retries a transient manifest %s without tearing down the live game", async (failure) => {
    vi.useFakeTimers();
    const onLiveApplyFailed = vi.fn();
    const harness = createHarness({ observer: { onLiveApplyFailed } });
    const creation = createGameClient(harness.input);
    await vi.waitFor(() => expect(harness.sockets).toHaveLength(1));
    const socket = harness.sockets[0]!;
    socket.receive(hello);
    await flushMicrotasks();
    for (const message of [rulesSnapshot, releaseSnapshot, registrySnapshot, snapshotEnd]) socket.receive(message);
    const client = await harness.settle(creation);
    if (failure === "503") harness.fetchManifest.mockResolvedValueOnce(new Response("temporary", { status: 503 }));
    else harness.fetchManifest.mockRejectedValueOnce(new DOMException("timed out", "TimeoutError"));
    client.setup.store.applyFacts([
      {
        model: "GameRelease",
        key: releaseSnapshot.rows[0]!.key,
        value: { game_id: 54, release_id: 2, created_release_id: 1 },
      },
    ]);
    await flushMicrotasks(30);
    const { account, execute } = playerAccount();
    void client.setup.network.provider.submitCommand(account, explore, TransactionType.EXPLORE).catch(() => undefined);
    await flushMicrotasks();
    expect(execute).not.toHaveBeenCalled();
    expect(socket.closed).toBe(false);
    expect(onLiveApplyFailed).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    await vi.waitFor(() => expect(execute).toHaveBeenCalledOnce());
    expect(harness.fetchManifest).toHaveBeenCalledTimes(2);
    expect(socket.closed).toBe(false);
    expect(onLiveApplyFailed).not.toHaveBeenCalled();
    client.dispose();
  });
  it("holds new invokes until the changed game release has a known decoder", async () => {
    const harness = createHarness();
    const creation = createGameClient(harness.input);
    await vi.waitFor(() => expect(harness.sockets).toHaveLength(1));
    const socket = harness.sockets[0]!;
    socket.receive(hello);
    await flushMicrotasks();
    for (const message of [rulesSnapshot, releaseSnapshot, registrySnapshot, snapshotEnd]) socket.receive(message);
    const client = await harness.settle(creation);
    let finishRefresh!: () => void;
    harness.fetchManifest.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishRefresh = () => resolve(new Response(JSON.stringify(harness.manifest)));
        }),
    );
    socket.receive({
      type: "diff",
      epoch: "epoch-a",
      seq: 1,
      block: 13,
      preconfirmed: false,
      del: [],
      set: [
        {
          model: "GameRelease",
          key: releaseSnapshot.rows[0]!.key,
          value: { game_id: 54, release_id: 2, created_release_id: 1 },
        },
      ],
    });
    await harness.settle(Promise.resolve());
    await vi.waitFor(() => expect(harness.fetchManifest).toHaveBeenCalledOnce());
    const { account, execute } = playerAccount();
    void client.setup.network.provider.submitCommand(account, explore, TransactionType.EXPLORE).catch(() => undefined);
    await flushMicrotasks();
    expect(execute).not.toHaveBeenCalled();
    finishRefresh();
    await vi.waitFor(() => expect(execute).toHaveBeenCalledOnce());
    expect(playCalldata(execute)[1]).toBe("2");
    client.dispose();
  });

  it("tears down the subscription and reports the release unreadable, not a failed apply, when a changed release has no decoder", async () => {
    const onLiveApplyFailed = vi.fn();
    const onReleaseUnreadable = vi.fn();
    const harness = createHarness({ observer: { onLiveApplyFailed, onReleaseUnreadable } });
    const creation = createGameClient(harness.input);
    await vi.waitFor(() => expect(harness.sockets).toHaveLength(1));
    const socket = harness.sockets[0]!;
    socket.receive(hello);
    await flushMicrotasks();
    for (const message of [rulesSnapshot, releaseSnapshot, registrySnapshot, snapshotEnd]) socket.receive(message);
    const client = await harness.settle(creation);
    harness.fetchManifest.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ...harness.manifest,
          releases: {
            ...releaseLine(bindings.schemaIdentity, [1]),
            "2": { schema: "unknown", family: 1, previous: 1 },
          },
        }),
      ),
    );
    socket.receive({
      type: "diff",
      epoch: "epoch-a",
      seq: 1,
      block: 13,
      preconfirmed: false,
      del: [],
      set: [
        {
          model: "GameRelease",
          key: releaseSnapshot.rows[0]!.key,
          value: { game_id: 54, release_id: 2, created_release_id: 1 },
        },
      ],
    });
    await harness.settle(Promise.resolve());
    await vi.waitFor(() =>
      expect(onReleaseUnreadable).toHaveBeenCalledWith(expect.any(shardMetadata.ShardReleaseMismatchError)),
    );
    expect(onLiveApplyFailed).not.toHaveBeenCalled();
    expect(socket.closed).toBe(true);
    client.dispose();
  });

  it("dispose() clears a pending reconnect so no timer outlives the client", async () => {
    vi.useFakeTimers();
    const harness = createHarness();
    const creation = createGameClient(harness.input);
    await vi.waitFor(() => expect(harness.sockets).toHaveLength(1));
    harness.sockets[0]!.receive(hello);
    await flushMicrotasks();
    harness.sockets[0]!.receive(rulesSnapshot);
    harness.sockets[0]!.receive(releaseSnapshot);
    harness.sockets[0]!.receive(registrySnapshot);
    harness.sockets[0]!.receive(snapshotEnd);
    const client = await harness.settle(creation);

    harness.sockets[0]!.close();
    expect(vi.getTimerCount()).toBe(1);
    client.dispose();
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(harness.sockets).toHaveLength(1);
  });

  it("waits for a confirmed head before the client is ready, so nothing reads chain time before it is known", async () => {
    const harness = createHarness();
    let ready = false;
    const creation = createGameClient(harness.input).then((client) => {
      ready = true;
      return client;
    });
    await vi.waitFor(() => expect(harness.sockets).toHaveLength(1));
    // A Herald yet to see a confirmed head names no time in its hello.
    harness.sockets[0]!.receive({ ...hello, confirmed_timestamp: null });
    await flushMicrotasks();
    harness.sockets[0]!.receive(rulesSnapshot);
    harness.sockets[0]!.receive(releaseSnapshot);
    harness.sockets[0]!.receive(registrySnapshot);
    harness.sockets[0]!.receive(snapshotEnd);
    for (let round = 0; round < 20; round += 1) {
      harness.input.scheduler!.flushNext();
      await flushMicrotasks();
    }
    expect(ready).toBe(false);

    harness.sockets[0]!.receive({ type: "head", epoch: "epoch-a", seq: 1, block: 13, timestamp: 1_790_000_010 });
    const client = await harness.settle(creation);
    expect(ready).toBe(true);
    client.dispose();
  });

  it("tearing down the active runtime fails a subscribe that never resolved and leaves no timer", async () => {
    vi.useFakeTimers();
    // The web app's client: its runtime is the active one.
    const harness = createHarness({ createRuntime: installFreshGameSyncRuntime });
    const creation = createGameClient(harness.input);
    await vi.waitFor(() => expect(harness.sockets).toHaveLength(1));

    // What configManager.setActiveGame and the web client's bootstrap reset do to the previous game.
    disposeActiveGameSyncRuntime();

    await expect(creation).rejects.toThrow("Herald transport was disposed");
    expect(harness.sockets[0]!.closed).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(harness.sockets).toHaveLength(1);
  });
});

for (const archived of [false, true]) {
  for (const incompatible of [null, 1, 2, 3]) {
    it(`reads town state and history only across matching releases: archived=${archived}, incompatible=${incompatible}`, async () => {
      const harness = createHarness();
      const releases = Object.fromEntries(
        [1, 2, 3].map((id) => [
          String(id),
          {
            schema: id === incompatible ? retiredTown.schemaIdentity : bindings.schemaIdentity,
            family: 1,
            previous: id - 1,
          },
        ]),
      );
      expect(retiredTown.schemaIdentity).not.toBe(bindings.schemaIdentity);
      harness.input.shard.releases = releases;
      const release = {
        ...releaseSnapshot,
        rows: [{ ...releaseSnapshot.rows[0]!, value: { ...releaseSnapshot.rows[0]!.value, release_id: 3 } }],
      };
      const researched = {
        ...rulesSnapshot,
        model: "RealmResearch",
        rows: [
          { key: "0x99", value: { game_id: 54, structure_id: 7, row: research.CONSCRIPTION_RESEARCH, level: 6 } },
          { key: "0x9a", value: { game_id: 54, structure_id: 7, row: research.RATIONS_RESEARCH, level: 19 } },
        ],
      };
      const models = [rulesSnapshot, release, researched, { ...rulesSnapshot, ...reviewRegistry }];
      harness.fetchManifest.mockImplementation(
        async (url) =>
          new Response(
            JSON.stringify(
              String(url).endsWith("/review/snapshot")
                ? { game_id: "54", confirmed_block: 12, models }
                : { ...harness.manifest, releases },
            ),
          ),
      );
      const read = vi.fn((client: Awaited<ReturnType<typeof createGameClient>>) => {
        const levelOf = (row: number) => researchLevel(client.setup.store, 54, 7, row);
        return {
          conscription: levelOf(research.CONSCRIPTION_RESEARCH),
          rations: levelOf(research.RATIONS_RESEARCH),
          titles: retiredTown.buildings.map(
            ({ category }) =>
              buildStoryEventPresentation(
                {
                  storyType: "BuildingPlacementStory",
                  storyPayload: { category, change: { Created: {} } },
                  entityId: null,
                  ownerAddress: "0x123",
                  viewerAddress: null,
                } as Parameters<typeof buildStoryEventPresentation>[0],
                client.setup.store,
                () => "Player",
              ).title,
          ),
        };
      });
      const creation = createGameClient(harness.input);
      const reading = creation.then(read);
      const assertion = incompatible === null ? undefined : expect(reading).rejects.toThrow(`release ${incompatible}`);
      await vi.waitFor(() => expect(harness.sockets).toHaveLength(1));
      const socket = harness.sockets[0]!;
      if (archived) {
        (socket.onclose as unknown as (event: { code: number }) => void)({ code: HERALD_GAME_FINALIZED_CLOSE });
      } else {
        socket.receive(hello);
        await flushMicrotasks();
        for (const message of [...models, snapshotEnd]) socket.receive(message);
      }
      if (incompatible !== null) {
        await harness.settle(assertion!);
        expect(read).not.toHaveBeenCalled();
        expect(socket.closed).toBe(true);
      } else {
        expect(await harness.settle(reading)).toEqual({
          conscription: 6,
          rations: 19,
          titles: ["Player built a Rations Depot", "Player built a Conscription Camp"],
        });
        (await creation).dispose();
      }
    });
  }
}
