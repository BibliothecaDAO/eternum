import { afterEach, describe, expect, it, vi } from "vitest";

const waitForAction = vi.fn();
const askReceipt = vi.hoisted(() => vi.fn());
const CLIENT = {
  waitForAction,
  setup: { network: { provider: { provider: { node: "game A" } } } },
  shard: { worldAddress: "0x1ab" },
};
vi.mock("./active-game-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./active-game-client")>()),
  requireActiveGameClient: () => CLIENT,
}));
vi.mock("@bibliothecadao/eternum/game-client", async (original) => ({
  ...(await original<typeof import("@bibliothecadao/eternum/game-client")>()),
  waitForSettledActionReceipt: askReceipt,
}));

import { TransactionNoAnswerError } from "@bibliothecadao/eternum/game-client";
import { TransactionNotSentError } from "@bibliothecadao/provider";
import { sharedWords } from "@bibliothecadao/types";

import { ActionNotAppliedError, nextOnceApplied, untilApplied, untilSettled } from "./action-outcome";

const CHAIN_REASON = "stamina 4 < 20";
const refusedFor = (reason: string) => ({
  name: "ActionNotAppliedError",
  message: sharedWords.revert.refused,
  rawRevertReason: reason,
});

afterEach(() => {
  waitForAction.mockReset();
  askReceipt.mockReset();
});

const sent = Promise.resolve({ transaction_hash: "0xabc", statusReceipt: "PENDING" });

describe("a sent command's own outcome", () => {
  it("waits past the send for the game to apply the action", async () => {
    let apply: (outcome: unknown) => void = () => {};
    waitForAction.mockReturnValue(new Promise((resolve) => (apply = resolve)));
    const settled = vi.fn();
    const applied = untilApplied(sent).then(settled);
    await sent;
    await Promise.resolve();
    expect(waitForAction).toHaveBeenCalledWith("0xabc");
    expect(settled).not.toHaveBeenCalled();
    apply({ hash: "0xabc", block: 7, status: "SUCCEEDED" });
    await applied;
    // It names the action it followed, for whoever reads that action's own record.
    expect(settled).toHaveBeenCalledWith("0xabc");
  });

  it("rejects with the game's reason when the action was refused or reverted", async () => {
    waitForAction.mockResolvedValueOnce({
      hash: "0xabc",
      block: 7,
      status: "REJECTED",
      revertReason: CHAIN_REASON,
    });
    await expect(untilApplied(sent)).rejects.toMatchObject(refusedFor(CHAIN_REASON));
    waitForAction.mockResolvedValueOnce({ hash: "0xabc", block: 7, status: "REVERTED" });
    await expect(untilApplied(sent)).rejects.toBeInstanceOf(ActionNotAppliedError);
  });

  it("rejects with the send's own error when the command was never sent, and asks for no outcome", async () => {
    await expect(untilApplied(Promise.reject(new Error("refused before forwarding")))).rejects.toThrow(
      "refused before forwarding",
    );
    expect(waitForAction).not.toHaveBeenCalled();
  });
});

describe("an action no answer came for", () => {
  const receipt = (status: "SUCCEEDED" | "REJECTED") => ({
    hash: "0xabc",
    block: 9,
    status,
    revertReason: CHAIN_REASON,
  });

  it("failed once its receipt says the game refused it, with the game's reason", async () => {
    waitForAction.mockRejectedValue(new TransactionNoAnswerError("0xabc"));
    askReceipt.mockResolvedValueOnce(receipt("REJECTED"));
    await expect(untilSettled(sent)).rejects.toMatchObject(refusedFor(CHAIN_REASON));
  });

  it("asks for no receipt when the answer came, or the action was refused before it was sent", async () => {
    waitForAction.mockResolvedValueOnce({ hash: "0xabc", block: 7, status: "SUCCEEDED" });
    expect(await untilSettled(sent)).toBe("0xabc");
    await expect(untilSettled(Promise.reject(new Error("not sent")))).rejects.toThrow("not sent");
    expect(askReceipt).not.toHaveBeenCalled();
  });
});

describe("a payment's own outcome", () => {
  it("ends as not applied, asking for no receipt, when the node dropped it", async () => {
    const dropped = new TransactionNotSentError("0xabc", { reason: "dropped" });
    waitForAction.mockRejectedValue(dropped);
    await expect(untilSettled(sent)).rejects.toBe(dropped);
    expect(askReceipt).not.toHaveBeenCalled();
  });

  it.each([
    ["no answer came in time", new TransactionNoAnswerError("0xabc")],
    ["the game's client was closed first", new Error("Game client disposed")],
  ])("is settled by the active client's receipt when %s", async (_when, lost) => {
    waitForAction.mockRejectedValue(lost);
    askReceipt.mockResolvedValueOnce({ hash: "0xabc", block: 9, status: "SUCCEEDED" });
    expect(await untilSettled(sent)).toBe("0xabc");
    expect(askReceipt).toHaveBeenCalledWith(CLIENT.setup.network.provider.provider, CLIENT.shard.worldAddress, "0xabc");
    askReceipt.mockResolvedValueOnce({ hash: "0xabc", block: 9, status: "REJECTED", revertReason: CHAIN_REASON });
    await expect(untilSettled(sent)).rejects.toMatchObject(refusedFor(CHAIN_REASON));
  });
});

describe("a second command sent on the first one's outcome", () => {
  const guard = { transaction_hash: "0xdef", statusReceipt: "PENDING" };

  it("is sent only once the first is applied, and only when the place it needs is ready", async () => {
    let apply: (outcome: unknown) => void = () => {};
    waitForAction.mockReturnValue(new Promise((resolve) => (apply = resolve)));
    const next = vi.fn(async () => guard);
    const sentNext = nextOnceApplied(sent, () => true, next);
    await sent;
    await Promise.resolve();
    expect(next).not.toHaveBeenCalled();
    apply({ hash: "0xabc", block: 7, status: "SUCCEEDED" });
    await expect(sentNext).resolves.toBe(guard);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("is never sent when the first is refused, which fails with the first one's own reason", async () => {
    waitForAction.mockResolvedValue({ hash: "0xabc", block: 7, status: "REJECTED", revertReason: CHAIN_REASON });
    const next = vi.fn(async () => guard);
    await expect(nextOnceApplied(sent, () => true, next)).rejects.toMatchObject(refusedFor(CHAIN_REASON));
    expect(next).not.toHaveBeenCalled();
  });

  it("is not sent when the first applied but did not make the place ready", async () => {
    waitForAction.mockResolvedValue({ hash: "0xabc", block: 7, status: "SUCCEEDED" });
    const next = vi.fn(async () => guard);
    await expect(nextOnceApplied(sent, () => false, next)).resolves.toEqual({ transaction_hash: "0xabc" });
    expect(next).not.toHaveBeenCalled();
  });
});
