import type { ResolvedEntryContext } from "@/game-entry/context";
import { attachGameClient } from "@/init/bootstrap";
import { appliedOrRefused, sentTransactionHash, settledOutcome } from "@/sync/action-outcome";
import type { GameClient } from "@bibliothecadao/eternum";

export async function submitGameCommand(
  context: ResolvedEntryContext,
  submit: (client: GameClient) => Promise<unknown>,
  attachment?: Parameters<typeof attachGameClient>[2],
) {
  const client = await attachGameClient(context, undefined, attachment);
  const startedAt = Date.now();
  const hash = sentTransactionHash(await submit(client));
  const outcome = appliedOrRefused(await settledOutcome(client, hash));
  return { outcome, world: client.shard.worldAddress, startedAt };
}

export async function submitGamePayment(
  context: ResolvedEntryContext,
  submit: (client: GameClient) => Promise<unknown>,
): Promise<number | null> {
  const { outcome } = await submitGameCommand(context, submit);
  return outcome.block;
}
