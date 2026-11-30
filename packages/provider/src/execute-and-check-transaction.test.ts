import type { Abi, AccountInterface } from "starknet";
import { afterEach, describe, expect, it, vi } from "vitest";
import bindings from "../../../contracts/l3/world-native/schema/bindings.json";
import { EternumProvider, TransactionNotSentError } from "./index";
import type { TransactionStreamWaiter } from "./types";

const makeProvider = (scope: NonNullable<ConstructorParameters<typeof EternumProvider>[3]> = {}) =>
  new EternumProvider({ world: "0x77" }, "http://127.0.0.1:1", { gameId: 7, ...scope });

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("provider submission boundary", () => {
  it("refuses a command before the shard's play submission is configured", async () => {
    const execute = vi.fn();
    const signer = { address: "0x111", execute } as unknown as AccountInterface;
    await expect(makeProvider().upgrade_realm({ signer, realm_entity_id: 1 })).rejects.toThrow("is not configured");
    expect(execute).not.toHaveBeenCalled();
  });

  it("sends a command in the caller's task, before any timer or frame can run", async () => {
    vi.useFakeTimers();
    const provider = makeProvider();
    const submit = vi.fn(async () => ({ transaction_hash: "0x1" }));
    provider.setNativeSubmission(submit, bindings.commandAbi as Abi, () => 9);
    provider.setTransactionStreamWaiter(() => new Promise(() => {}));
    const sent = provider.explorer_travel({
      signer: { address: "0x111" } as AccountInterface,
      explorer_id: 5,
      directions: [1],
    });
    for (let microtask = 0; microtask < 20; microtask += 1) await Promise.resolve();
    expect(submit).toHaveBeenCalledOnce();
    expect(submit.mock.calls[0][1]).toMatchObject({ contractAddress: "0x77", entrypoint: "Move" });
    await expect(sent).resolves.toMatchObject({ transaction_hash: "0x1" });
  });

  it("sends a player's commands without waiting for each other's outcome; a reverted one fails with its reason", async () => {
    const provider = makeProvider();
    const outcomes = new Map<string, (value: Awaited<ReturnType<TransactionStreamWaiter>>) => void>();
    let sent = 0;
    const submit = vi.fn(async () => ({ transaction_hash: `0x${(sent += 1)}` }));
    provider.setNativeSubmission(submit, bindings.commandAbi as Abi, () => 9);
    provider.setTransactionStreamWaiter((hash) => new Promise((resolve) => outcomes.set(hash, resolve)));
    const complete = vi.fn(),
      failed = vi.fn();
    provider.on("transactionComplete", complete);
    provider.on("transactionFailed", failed);
    const signer = { address: "0x111" } as AccountInterface;
    const first = provider.upgrade_realm({ signer, realm_entity_id: 1 }).catch(() => undefined);
    const next = provider.upgrade_realm({ signer, realm_entity_id: 2 });
    const other = provider.upgrade_realm({ signer: { address: "0x222" } as AccountInterface, realm_entity_id: 3 });
    await vi.waitFor(() => expect(outcomes.size).toBe(3));
    expect(submit).toHaveBeenCalledTimes(3);
    expect(submit.mock.calls.map(([actor]) => (actor as AccountInterface).address)).toEqual([
      "0x111",
      "0x111",
      "0x222",
    ]);

    outcomes.get("0x1")!({ hash: "0x1", block: 4, status: "REVERTED", revertReason: "not enough stamina" });
    await first;
    outcomes.get("0x2")!({ hash: "0x2", block: 4, status: "PRE_CONFIRMED" });
    outcomes.get("0x3")!({ hash: "0x3", block: 5, status: "PRE_CONFIRMED" });
    await Promise.all([next, other]);
    await vi.waitFor(() => expect(complete).toHaveBeenCalledTimes(2));
    expect(failed).toHaveBeenCalledOnce();
    expect(failed.mock.calls[0][0]).toMatchObject({
      signerAddress: "0x111",
      stage: "revert",
      transactionHash: "0x1",
      message: expect.stringContaining("not enough stamina"),
    });
  });

  it("fails an action the game refused with the game's own reason for the player", async () => {
    const provider = makeProvider();
    provider.setNativeSubmission(
      async () => ({ transaction_hash: "0x9" }),
      bindings.commandAbi as Abi,
      () => 9,
    );
    provider.setTransactionStreamWaiter(async (hash) => ({
      hash,
      block: 4,
      status: "REJECTED",
      revertReason: "Not enough stamina to explore",
    }));
    const failed = vi.fn();
    provider.on("transactionFailed", failed);
    provider
      .upgrade_realm({ signer: { address: "0x111" } as AccountInterface, realm_entity_id: 1 })
      .catch(() => undefined);
    await vi.waitFor(() => expect(failed).toHaveBeenCalledOnce());
    expect(failed.mock.calls[0][0]).toMatchObject({
      stage: "revert",
      transactionHash: "0x9",
      revertReason: "Not enough stamina to explore",
    });
  });

  it("Herald's report at 300 ms completes each command while the node's inclusion stays silent for 19 s", async () => {
    vi.useFakeTimers();
    const provider = makeProvider();
    let sent = 0;
    const submit = vi.fn(async () => ({
      transaction_hash: `0x${++sent}`,
      inBlock: new Promise<void>((resolve) => setTimeout(resolve, 19_000)),
    }));
    provider.setNativeSubmission(submit, bindings.commandAbi as Abi, () => 9);
    provider.setTransactionStreamWaiter(
      (hash) =>
        new Promise((resolve) => setTimeout(() => resolve({ hash, block: null, status: "PRE_CONFIRMED" }), 300)),
    );
    const completed = vi.fn();
    provider.on("transactionComplete", completed);
    const signer = { address: "0x111" } as AccountInterface;
    const first = provider.upgrade_realm({ signer, realm_entity_id: 1 });
    const next = provider.upgrade_realm({ signer, realm_entity_id: 2 });
    await vi.advanceTimersByTimeAsync(299);
    expect(submit).toHaveBeenCalledTimes(2);
    expect(completed).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await Promise.all([first, next]);
    expect(completed).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(19_000);
  });

  it("the checking window labels a command still unsettled after 10 s, once", async () => {
    vi.useFakeTimers();
    const provider = makeProvider();
    let settleFirst!: () => void;
    const submit = vi
      .fn()
      .mockResolvedValueOnce({ transaction_hash: "0x7" })
      .mockResolvedValue({ transaction_hash: "0x8" });
    provider.setNativeSubmission(submit, bindings.commandAbi as Abi, () => 9);
    // In a block already, but neither the receipt nor Herald has answered yet.
    provider.setTransactionStreamWaiter((hash) =>
      hash === "0x7"
        ? new Promise((resolve) => (settleFirst = () => resolve({ hash, block: 6, status: "PRE_CONFIRMED" })))
        : Promise.resolve({ hash, block: 7, status: "PRE_CONFIRMED" }),
    );
    const checking = vi.fn();
    const completed = vi.fn();
    provider.on("transactionChecking", checking);
    provider.on("transactionComplete", completed);
    const signer = { address: "0x111" } as AccountInterface;

    const first = provider.upgrade_realm({ signer, realm_entity_id: 1 });
    const next = provider.upgrade_realm({ signer, realm_entity_id: 2 });
    await vi.advanceTimersByTimeAsync(9_000);
    expect(checking).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(checking).toHaveBeenCalledWith(expect.objectContaining({ transactionHash: "0x7" }));
    settleFirst();
    await Promise.all([first, next]);
    await vi.waitFor(() => expect(completed).toHaveBeenCalledTimes(2));
    expect(checking).toHaveBeenCalledOnce();
  });

  it("an action proven not sent after it was sent fails as not_sent on its own hash, never as refused", async () => {
    const provider = makeProvider();
    provider.setNativeSubmission(
      async () => ({
        transaction_hash: "0x9",
        inBlock: Promise.reject(new TransactionNotSentError("0x9")),
      }),
      bindings.commandAbi as Abi,
      () => 9,
    );
    provider.setTransactionStreamWaiter(async (hash, inBlock) => {
      await inBlock;
      return { hash, block: 6, status: "PRE_CONFIRMED" };
    });
    const failed = vi.fn();
    provider.on("transactionFailed", failed);

    await provider.upgrade_realm({ signer: { address: "0x111" } as AccountInterface, realm_entity_id: 1 });
    await vi.waitFor(() => expect(failed).toHaveBeenCalledOnce());
    expect(failed.mock.calls[0][0]).toMatchObject({ failureKind: "not_sent", transactionHash: "0x9" });
  });

  it("keeps a slow action pending with no timeout while the player's next command goes", async () => {
    vi.useFakeTimers();
    const provider = makeProvider();
    let admit!: (value: { transaction_hash: string }) => void;
    const admission = new Promise<{ transaction_hash: string }>((resolve) => {
      admit = resolve;
    });
    const submit = vi.fn().mockReturnValueOnce(admission).mockResolvedValue({ transaction_hash: "0xdef" });
    provider.setNativeSubmission(submit, bindings.commandAbi as Abi, () => 9);
    let apply!: (value: Awaited<ReturnType<TransactionStreamWaiter>>) => void;
    provider.setTransactionStreamWaiter(async (hash) =>
      hash === "0xabc"
        ? new Promise((resolve) => {
            apply = resolve;
          })
        : { hash, block: 6, status: "PRE_CONFIRMED" },
    );
    const failed = vi.fn();
    const completed = vi.fn();
    provider.on("transactionFailed", failed);
    provider.on("transactionComplete", completed);
    const signer = { address: "0x111" } as AccountInterface;
    const slow = provider.upgrade_realm({ signer, realm_entity_id: 1 });
    const next = provider.upgrade_realm({ signer, realm_entity_id: 2 });
    await vi.advanceTimersByTimeAsync(70_000);
    expect(submit).toHaveBeenCalledTimes(2);
    admit({ transaction_hash: "0xabc" });
    await vi.advanceTimersByTimeAsync(0);
    apply({ hash: "0xabc", block: 5, status: "PRE_CONFIRMED" });
    await Promise.all([slow, next]);
    await vi.advanceTimersByTimeAsync(0);
    expect(failed).not.toHaveBeenCalled();
    // Admission to visible runs from sending the invoke to the stream reporting its outcome.
    expect(completed.mock.calls.map(([event]) => event.admissionToVisibleMs)).toEqual([0, 70_000]);
  });
});

it("records the submit classification once and keeps the original cause", async () => {
  const provider = makeProvider();
  const cause = Object.assign(new Error("wallet refused"), { code: 4001 });
  provider.setNativeSubmission(
    async () => {
      throw cause;
    },
    bindings.commandAbi as Abi,
    () => 9,
  );
  const failed = vi.fn();
  provider.on("transactionFailed", failed);
  await expect(
    provider.upgrade_realm({ signer: { address: "0x111" } as AccountInterface, realm_entity_id: 1 }),
  ).rejects.toMatchObject({
    _tag: "TransactionFailure",
    cause,
    classification: { kind: "user_cancelled" },
    transactionFailureStage: "submit",
  });
  expect(failed).toHaveBeenCalledTimes(1);
  expect(failed.mock.calls[0][0]).toMatchObject({
    stage: "submit",
    error: { _tag: "TransactionFailure", classification: { kind: "user_cancelled" } },
  });
});
