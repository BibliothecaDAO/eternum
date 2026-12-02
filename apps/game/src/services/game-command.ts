import type { ResolvedEntryContext } from "@/game-entry/context";
import { attachGameClient } from "@/init/bootstrap";
import { ActionNotAppliedError, outcomeOrNoAnswer, receiptOf, untilAnswered } from "@/sync/action-outcome";
import type { GameClient } from "@bibliothecadao/eternum";
import { TransactionNoAnswerError, waitForConfirmedActionReceipt } from "@bibliothecadao/eternum/game-client";

export async function submitGameCommand(
  context: ResolvedEntryContext,
  submit: (client: GameClient) => Promise<unknown>,
  attachment?: Parameters<typeof attachGameClient>[2],
) {
  const client = await attachGameClient(context, undefined, attachment);
  const startedAt = Date.now();
  const hash = transactionHashOf(await submit(client));
  const world = client.shard.worldAddress;
  const outcome = await client.waitForAction(hash).catch((error: unknown) => {
    if (!attachment || error instanceof TransactionNoAnswerError) throw error;
    return waitForConfirmedActionReceipt(client.setup.network.provider.provider, world, hash, undefined, startedAt);
  });
  if (outcome.status !== "SUCCEEDED") throw new ActionNotAppliedError(outcome.revertReason);
  return { outcome, world, startedAt };
}

export async function submitGamePayment(
  context: ResolvedEntryContext,
  submit: (client: GameClient) => Promise<unknown>,
): Promise<number | null> {
  const client = await attachGameClient(context);
  const answer = submit(client).then((sent) => outcomeOrNoAnswer(client, transactionHashOf(sent)));
  const outcome = await untilAnswered(answer, receiptOf(client));
  if (outcome.status !== "SUCCEEDED") throw new ActionNotAppliedError(outcome.revertReason);
  return outcome.block;
}

function transactionHashOf(sent: unknown): string {
  if (
    typeof sent !== "object" ||
    sent === null ||
    !("transaction_hash" in sent) ||
    typeof sent.transaction_hash !== "string"
  )
    throw new Error("The command did not return its transaction identity");
  return sent.transaction_hash;
}
