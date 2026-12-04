import { afterEach, expect, it, vi } from "vitest";
import { REVERT_WORDS } from "@bibliothecadao/types";

const answers = vi.hoisted(() => ({ waitForAction: vi.fn(), askReceipt: vi.fn() }));
const CLIENT = {
  setup: { network: { provider: { provider: { node: "game A" } } } },
  shard: { worldAddress: "0x1ab" },
  waitForAction: answers.waitForAction,
};
vi.mock("@/init/bootstrap", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/init/bootstrap")>()),
  attachGameClient: async () => CLIENT,
}));
vi.mock("@bibliothecadao/eternum/game-client", async (original) => ({
  ...(await original<typeof import("@bibliothecadao/eternum/game-client")>()),
  waitForConfirmedActionReceipt: answers.askReceipt,
}));

import { TransactionNoAnswerError } from "@bibliothecadao/eternum/game-client";
import { TransactionNotSentError } from "@bibliothecadao/provider";

import { submitGamePayment } from "./game-command";

const HASH = "0xabc";
const GAME = {} as Parameters<typeof submitGamePayment>[0];
const pay = () => submitGamePayment(GAME, async () => ({ transaction_hash: HASH }));
const outcome = (status: "SUCCEEDED" | "REJECTED", block: number) => ({ hash: HASH, block, status });

afterEach(() => {
  answers.waitForAction.mockReset();
  answers.askReceipt.mockReset();
});

it("takes the game's own answer to a payment, and asks for no receipt", async () => {
  answers.waitForAction.mockResolvedValueOnce(outcome("SUCCEEDED", 7));
  expect(await pay()).toBe(7);
  expect(answers.waitForAction).toHaveBeenCalledWith(HASH);
  answers.waitForAction.mockResolvedValueOnce({ ...outcome("REJECTED", 7), revertReason: "seal already held" });
  await expect(pay()).rejects.toMatchObject({ message: REVERT_WORDS.refused, rawRevertReason: "seal already held" });
  expect(answers.askReceipt).not.toHaveBeenCalled();
});

it.each([
  ["no answer came in time", new TransactionNoAnswerError(HASH)],
  ["the game's client was closed first", new Error("Game client disposed")],
])("settles a sent payment by its receipt when %s", async (_when, lost) => {
  answers.waitForAction.mockRejectedValue(lost);
  answers.askReceipt.mockResolvedValueOnce(outcome("SUCCEEDED", 9));
  expect(await pay()).toBe(9);
  expect(answers.askReceipt).toHaveBeenCalledWith(
    CLIENT.setup.network.provider.provider,
    CLIENT.shard.worldAddress,
    HASH,
  );
  answers.askReceipt.mockResolvedValueOnce({ ...outcome("REJECTED", 9), revertReason: "game is over" });
  await expect(pay()).rejects.toMatchObject({ message: REVERT_WORDS.refused, rawRevertReason: "game is over" });
});

it("frees a payment the shard never took, and asks for no receipt", async () => {
  const notSent = new TransactionNotSentError(HASH);
  await expect(submitGamePayment(GAME, () => Promise.reject(notSent))).rejects.toBe(notSent);
  expect(answers.waitForAction).not.toHaveBeenCalled();
  expect(answers.askReceipt).not.toHaveBeenCalled();
});
