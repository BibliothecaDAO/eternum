import { setTimeout as sleep } from "node:timers/promises";
import {
  createGameClient,
  setBlockTimestampSource,
  setChainProvenTimestampSource,
  waitForWorldState,
  type GameClient,
} from "@bibliothecadao/eternum";
import type { Shard } from "@bibliothecadao/eternum/game-client";
import { createMicrotaskGameSyncScheduler } from "@bibliothecadao/eternum/game-sync";
import { orders, StructureType } from "@bibliothecadao/types";
import type { Account } from "starknet";
import type { Order } from "./orders";
import { bindings, joinPlayer, type Target } from "./target";

const UNANSWERED_AFTER_MS = 60_000;
const PLAYABLE_ORDERS = orders.filter(({ aspect }) => aspect !== null);

export type Outcome = "applied" | "refused" | "unsent" | "unanswered";

export interface Sample {
  player: number;
  kind: string;
  at: number;
  answeredMs?: number;
  shownMs?: number;
  outcome: Outcome;
  reason?: string;
  hash?: string;
}

export interface Player {
  index: number;
  client: GameClient;
  account: Account;
  home: number;
}

let chainSecond: number | null = null;
setChainProvenTimestampSource(() => chainSecond);
setBlockTimestampSource(() => {
  if (chainSecond === null) throw new Error("No confirmed block has set the clock");
  return chainSecond;
});

export async function enterGame(
  shard: Shard,
  target: Target,
  index: number,
  record: (sample: Sample) => void,
): Promise<Player> {
  const account = await timed(index, "join", record, () => joinPlayer(shard, target, index));
  const client = await timed(index, "open", record, () =>
    createGameClient({
      actor: account.address,
      shard,
      gameId: target.gameId,
      bindings,
      playerNames: () => null,
      scheduler: createMicrotaskGameSyncScheduler(),
      observer: {
        onHead: (head) => {
          if (!head.preconfirmed) chainSecond = Math.max(chainSecond ?? 0, head.timestamp);
        },
      },
    }),
  );
  client.connect(account);
  return { index, client, account, home: homeOf(client, account) ?? (await settle(index, client, account, record)) };
}

async function settle(
  index: number,
  client: GameClient,
  account: Account,
  record: (sample: Sample) => void,
): Promise<number> {
  const sample = await sendOrder(index, client, {
    kind: "SettleSeason",
    send: () =>
      client.setup.systemCalls.settle_season({
        signer: account,
        order: PLAYABLE_ORDERS[index % PLAYABLE_ORDERS.length]!.orderId,
      }),
  });
  record(sample);
  if (sample.outcome !== "applied") throw new Error(`Player ${index} has no Realm: ${sample.reason}`);
  return waitForWorldState(
    client.setup.store,
    () => homeOf(client, account),
    UNANSWERED_AFTER_MS,
    () => `Player ${index}'s Realm`,
  );
}

function homeOf(client: GameClient, account: Account): number | undefined {
  const owner = BigInt(account.address);
  for (const structure of client.setup.store.inGame("Structure", client.gameId))
    if (structure.owner === owner && structure.base.category === StructureType.Realm)
      return Number(structure.entity_id);
  return undefined;
}

async function timed<T>(
  player: number,
  kind: string,
  record: (sample: Sample) => void,
  run: () => Promise<T>,
): Promise<T> {
  const at = Date.now();
  try {
    const value = await run();
    record({ player, kind, at, answeredMs: Date.now() - at, shownMs: Date.now() - at, outcome: "applied" });
    return value;
  } catch (error) {
    record({ player, kind, at, outcome: "unsent", reason: reasonOf(error) });
    throw error;
  }
}

export async function sendOrder(player: number, client: GameClient, order: Order): Promise<Sample> {
  const at = Date.now();
  const sample = { player, kind: order.kind, at };
  try {
    const { transaction_hash: hash } = (await order.send()) as { transaction_hash: string };
    const answeredMs = Date.now() - at;
    const outcome = await Promise.race([
      client.waitForAction(hash),
      sleep(UNANSWERED_AFTER_MS, undefined, { ref: false }),
    ]);
    if (!outcome) return { ...sample, hash, answeredMs, outcome: "unanswered" };
    const applied = outcome.status === "SUCCEEDED";
    return {
      ...sample,
      hash,
      answeredMs,
      shownMs: Date.now() - at,
      outcome: applied ? "applied" : "refused",
      ...(applied ? {} : { reason: outcome.revertReason }),
    };
  } catch (error) {
    return { ...sample, outcome: "unsent", reason: reasonOf(error) };
  }
}

export const reasonOf = (error: unknown): string => {
  const { message, cause } = error as { message?: string; cause?: unknown };
  return [message ?? String(error), ...(cause ? [reasonOf(cause)] : [])].join(": ").slice(0, 300);
};
