import type { GameClient } from "@bibliothecadao/eternum";
import { type ActionOutcome, waitForSettledActionReceipt } from "@bibliothecadao/eternum/game-client";
import { revertLine, TransactionNotSentError } from "@bibliothecadao/provider";

import { requireActiveGameClient } from "./active-game-client";

/** An action the game did not apply: refused by its rules or reverted, with the reason the game gave. */
export class ActionNotAppliedError extends Error {
  constructor(readonly rawRevertReason: string | undefined) {
    super(revertLine(rawRevertReason));
    this.name = "ActionNotAppliedError";
  }
}

/** What a command resolves with as soon as it is sent; its transaction names the action from then on. */
export type SentCommand = object;

/** The sent command's transaction. A command that resolves without one cannot be followed, which is a bug to hear of. */
export const sentTransactionHash = (sent: unknown): string => {
  const hash =
    typeof sent === "object" && sent !== null && "transaction_hash" in sent ? sent.transaction_hash : undefined;
  if (typeof hash !== "string") throw new Error("The command was sent without a transaction hash");
  return hash;
};

export const untilApplied = async (sent: Promise<SentCommand>): Promise<string> => {
  const transactionHash = sentTransactionHash(await sent);
  appliedOrRefused(await requireActiveGameClient().waitForAction(transactionHash));
  return transactionHash;
};

export const nextOnceApplied = async (
  first: Promise<SentCommand>,
  isReady: () => boolean,
  next: () => Promise<SentCommand>,
): Promise<SentCommand> => {
  const transactionHash = await untilApplied(first);
  return isReady() ? next() : { transaction_hash: transactionHash };
};

export const untilSettled = async (sent: Promise<SentCommand>): Promise<string> => {
  const transactionHash = sentTransactionHash(await sent);
  appliedOrRefused(await settledOutcome(requireActiveGameClient(), transactionHash));
  return transactionHash;
};

export const settledOutcome = async (client: GameClient, transactionHash: string): Promise<ActionOutcome> => {
  const answered = await client.waitForAction(transactionHash).catch((error: unknown) => {
    if (isDefinitelyNotApplied(error)) throw error;
    return null;
  });
  return (
    answered ??
    waitForSettledActionReceipt(client.setup.network.provider.provider, client.shard.worldAddress, transactionHash)
  );
};

export const appliedOrRefused = (outcome: ActionOutcome): ActionOutcome => {
  if (outcome.status !== "SUCCEEDED") throw new ActionNotAppliedError(outcome.revertReason);
  return outcome;
};

/**
 * Whether a send or its outcome proves the action did not apply: the game refused it (ActionNotAppliedError) or the
 * shard never took it (TransactionNotSentError). Any other failure, a no-answer above all, leaves it unknown: it may
 * still apply, so a surface says so and never sends it again on its own.
 */
export const isDefinitelyNotApplied = (error: unknown): boolean =>
  error instanceof ActionNotAppliedError || error instanceof TransactionNotSentError;
