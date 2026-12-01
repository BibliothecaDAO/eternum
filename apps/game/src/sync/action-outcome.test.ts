import { afterEach, describe, expect, it, vi } from "vitest";

const waitForAction = vi.fn();
vi.mock("./active-game-client", () => ({ requireActiveGameClient: () => ({ waitForAction }) }));

import { TransactionNoAnswerError } from "@bibliothecadao/eternum/game-client";

import { ActionNotAppliedError, untilAnswered, untilApplied } from "./action-outcome";

const CHAIN_REASON = "stamina 4 < 20";

afterEach(() => waitForAction.mockReset());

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
    await expect(untilApplied(sent)).rejects.toThrow(new ActionNotAppliedError(CHAIN_REASON));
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
  const noAnswer = () => Promise.reject(new TransactionNoAnswerError("0xabc"));
  const receipt = (status: "SUCCEEDED" | "REJECTED") => ({
    hash: "0xabc",
    block: 9,
    status,
    revertReason: CHAIN_REASON,
  });

  it("stays unanswered, asking for its receipt by hash, until a receipt says it applied", async () => {
    vi.useFakeTimers();
    const askReceipt = vi
      .fn()
      .mockRejectedValueOnce(new TransactionNoAnswerError("0xabc"))
      .mockRejectedValueOnce(new Error("the node is away"))
      .mockResolvedValueOnce(receipt("SUCCEEDED"));
    const settled = vi.fn();
    const answered = untilAnswered(noAnswer(), askReceipt).then(settled);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(askReceipt.mock.calls).toEqual([["0xabc"], ["0xabc"]]);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(5_000);
    await answered;
    expect(settled).toHaveBeenCalledWith(receipt("SUCCEEDED"));
    vi.useRealTimers();
  });

  it("failed once its receipt says the game refused it, with the game's reason", async () => {
    const askReceipt = vi.fn().mockResolvedValueOnce(receipt("REJECTED"));
    await expect(untilAnswered(noAnswer(), askReceipt)).rejects.toThrow(new ActionNotAppliedError(CHAIN_REASON));
  });

  it("asks for no receipt when the answer came, or the action was refused before it was sent", async () => {
    const askReceipt = vi.fn();
    expect(await untilAnswered(Promise.resolve({ block: 7 }), askReceipt)).toEqual({ block: 7 });
    await expect(untilAnswered(Promise.reject(new Error("not sent")), askReceipt)).rejects.toThrow("not sent");
    expect(askReceipt).not.toHaveBeenCalled();
  });
});
