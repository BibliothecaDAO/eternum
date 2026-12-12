import type { NativeWorldBindings } from "@bibliothecadao/types";
import { isStaleReleaseRevert, TransactionNotSentError, type NativeSubmission } from "@bibliothecadao/provider";
import type { GameSyncRuntime } from "../sync/game-sync-runtime";
import type { NativeFactStore } from "./native-fact-store";
import { executeGameplayAccountTransaction, type GameplayShard, type SendStage } from "./submit";
import type { ActionOutcome } from "./transaction-outcome";

type Sent = Awaited<ReturnType<NativeSubmission>> & { release: number };

export interface NativePlay {
  submit: NativeSubmission;
  resendIfStale(transactionHash: string, outcome: ActionOutcome | undefined): Promise<Sent | undefined> | undefined;
}

/**
 * A game command as the shard takes it: one Games.play call carrying the game, its current release pins and the command
 * (its discriminant and typed payload) as a span, signed and sent by the player's own account through the gameplay
 * submit: the nonce it numbers, the shard's bounds, up to PLAYS_IN_FLIGHT sends at once, and Herald-first bounded
 * reconciliation.
 */
export function nativePlay(
  input: {
    bindings: NativeWorldBindings;
    release: { ready(): Promise<void> };
    shard: GameplayShard;
    stopped: AbortSignal;
    runtime: Pick<GameSyncRuntime, "recordSubmittedTransaction" | "waitForTransaction">;
    /** Told each stage of each send, numbered from 1 in the order this client was handed them; once per stage. */
    onSendStage?: (send: number, stage: SendStage, detail?: string, transactionHash?: string) => void;
  },
  store: NativeFactStore,
  gameId: number,
  games: string,
): NativePlay {
  let sends = 0;
  const staleResends = new Map<string, (() => Promise<Sent | undefined>) | Promise<Sent | undefined>>();

  const play = async (actor: Parameters<NativeSubmission>[0], calls: Parameters<NativeSubmission>[1]) => {
    const send = ++sends;
    const reached = new Set<SendStage>();
    // The first word on a stage stands: a play seen included answers it even if the proxy's reply comes after.
    const stage = (name: SendStage, detail?: string, transactionHash?: string) => {
      if (reached.has(name)) return;
      reached.add(name);
      input.onSendStage?.(send, name, detail, transactionHash);
    };
    stage("command", [calls].flat()[0]?.entrypoint);
    try {
      const sent = await sendCommand(actor, calls, stage);
      void sent.inBlock.then(
        () => stage("settled", undefined, sent.transaction_hash),
        (error: unknown) => stage("settled", errorName(error), sent.transaction_hash),
      );
      return sent;
    } catch (error) {
      stage("settled", errorName(error));
      throw error;
    }
  };

  const submit: NativeSubmission = async (actor, calls) => {
    const sent = await play(actor, calls);
    staleResends.set(sent.transaction_hash, () => resendOnMovedRelease(actor, calls, sent));
    return { transaction_hash: sent.transaction_hash, inBlock: sent.inBlock };
  };

  const resendOnMovedRelease = async (
    actor: Parameters<NativeSubmission>[0],
    calls: Parameters<NativeSubmission>[1],
    stale: Sent,
  ): Promise<Sent | undefined> => {
    await input.release.ready();
    if (store.require("GameRelease", { game_id: gameId }).release_id === stale.release) return undefined;
    return play(actor, calls).catch((error: unknown) => {
      throw refusalOf(stale.transaction_hash, error);
    });
  };

  const resendIfStale = (
    transactionHash: string,
    outcome: ActionOutcome | undefined,
  ): Promise<Sent | undefined> | undefined => {
    const pending = staleResends.get(transactionHash);
    if (!pending) return undefined;
    if (outcome?.status !== "REVERTED" || !isStaleReleaseRevert(outcome.revertReason)) {
      staleResends.delete(transactionHash);
      return undefined;
    }
    if (typeof pending !== "function") return pending;
    const resent = pending();
    staleResends.set(transactionHash, resent);
    return resent;
  };

  return { submit, resendIfStale };

  function refusalOf(staleHash: string, error: unknown): unknown {
    if (!(error instanceof TransactionNotSentError)) return error;
    return new TransactionNotSentError(staleHash, { cause: error, reason: error.reason });
  }

  async function sendCommand(
    actor: Parameters<NativeSubmission>[0],
    calls: Parameters<NativeSubmission>[1],
    stage: (name: SendStage, detail?: string, transactionHash?: string) => void,
  ) {
    const batch = Array.isArray(calls) ? calls : [calls];
    if (batch.length !== 1) throw new Error("Native execution accepts one command per action");
    const call = batch[0];
    if (BigInt(call.contractAddress) !== BigInt(games) || !Array.isArray(call.calldata))
      throw new Error("Invalid native command target");
    const [scope, ...command] = call.calldata as string[];
    if (BigInt(scope) !== BigInt(gameId)) throw new Error("Native command game mismatch");
    const commands = input.bindings.commandAbi.find(
      (type) => type.type === "enum" && type.name === "world_native::commands::Command",
    );
    const selected = commands?.variants.find(
      (variant: { name: string; wireId?: number }) => variant.wireId === Number(command[0]),
    );
    if (selected?.name !== call.entrypoint) throw new Error("Native command discriminant mismatch");
    await readyWithinSendHold(input.release.ready());
    stage("release-ready");
    const release = store.require("GameRelease", { game_id: gameId });
    const { transaction_hash, inBlock } = await executeGameplayAccountTransaction({
      account: actor,
      shard: input.shard,
      stopped: input.stopped,
      waitForTransaction: (hash) => {
        input.runtime.recordSubmittedTransaction(hash);
        return input.runtime.waitForTransaction(hash);
      },
      onStage: stage,
      calls: {
        contractAddress: games,
        entrypoint: "play",
        calldata: [String(gameId), String(release.release_id), String(command.length), ...command],
      },
    });
    return { transaction_hash, inBlock, release: release.release_id };
  }
}

const errorName = (error: unknown): string => (error instanceof Error ? error.name : "Error");

const SEND_HOLD_MS = 15_000;

const readyWithinSendHold = (ready: Promise<void>): Promise<void> =>
  new Promise((resolve, reject) => {
    const expired = setTimeout(
      () => reject(new TransactionNotSentError(undefined, { reason: "unreached" })),
      SEND_HOLD_MS,
    );
    ready.then(resolve, reject).finally(() => clearTimeout(expired));
  });
