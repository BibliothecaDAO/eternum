import type { CheckpointStore } from "../checkpoint-store";
import type { HistoryStore } from "../history-store";
import type { MadaraRpc } from "../madara-rpc";
import { WorldFold } from "../world-fold";
import { FINALIZED_GAME_MODELS } from "./read-models";
import { NativeReceiptRejected, type NativeIngestion } from "./ingestion";

import { replayWithFrontierDays } from "./frontier-day-ranks";

const REPLAY_WINDOW_BLOCKS = 64;

/** Each bounded replay window commits its history before its checkpoint; startup resumes at the last complete window. */
export async function loadNativeWorld(input: {
  chain: string;
  checkpointStore: Pick<CheckpointStore, "initialize" | "load" | "save">;
  history: Pick<HistoryStore, "appendEvents" | "historyProgress" | "frontierHistory" | "reviewModelRows">;
  rpc: MadaraRpc;
  native: NativeIngestion;
}) {
  const started = performance.now();
  const registry = input.native.decoder.registry;
  await input.checkpointStore.initialize();
  const checkpoint = await resumableCheckpoint(input);
  const targetBlock = await input.rpc.blockNumber();
  let confirmedBlock = checkpoint?.confirmedBlock ?? 0;
  if (checkpoint && checkpoint.confirmedBlock > targetBlock) throw new Error("Native checkpoint is ahead of chain");
  const fold = checkpoint?.fold ?? new WorldFold(registry);
  const filledRows = checkpoint ? await fillDroppedFinalizedRows(fold, checkpoint.finalizedModels, input.history) : 0;
  if (checkpoint) input.native.restoreReleaseRules(fold, checkpoint.confirmedBlock);
  const metrics = { decoded_events: 0, event_messages: 0, store_events: 0, pages: 0 };
  let checkpointBlock = checkpoint?.confirmedBlock;
  try {
    for (let fromBlock = checkpoint ? checkpoint.confirmedBlock + 1 : 0; fromBlock <= targetBlock; ) {
      const toBlock = Math.min(fromBlock + REPLAY_WINDOW_BLOCKS - 1, targetBlock);
      const window = await replayWindow(input, fold, fromBlock, toBlock);
      for (const key of Object.keys(metrics) as (keyof typeof metrics)[]) metrics[key] += window.metrics[key];
      confirmedBlock = window.throughBlock;
      checkpointBlock = window.throughBlock;
      fromBlock = window.throughBlock + 1;
    }
  } catch (error) {
    // Keep the last valid checkpoint available for inspection. Restart with a corrected release to resume.
    if (!(error instanceof NativeReceiptRejected)) throw error;
  }
  return {
    checkpointBlock,
    confirmedBlock,
    fold,
    metrics: { ...metrics, retained_rows: fold.retainedRowCount(), finalized_rows_filled: filledRows },
    startupMs: Math.round(performance.now() - started),
  };
}

async function fillDroppedFinalizedRows(
  fold: WorldFold,
  keptAtSave: readonly string[] | undefined,
  history: Pick<HistoryStore, "reviewModelRows">,
): Promise<number> {
  const finalized = fold.finalizedGameIds();
  const dropped = [...FINALIZED_GAME_MODELS].filter(
    (model) => !keptAtSave?.includes(model) && finalized.some((gameId) => fold.gameRows(model, gameId).length === 0),
  );
  if (dropped.length === 0) return 0;
  const reviewed = await history.reviewModelRows(dropped);
  return reviewed.reduce((filled, { gameId, model, rows }) => filled + fold.fillFinalizedRows(gameId, model, rows), 0);
}

/** No decoded rows or receipt arrays escape a window into the startup loop. */
async function replayWindow(
  input: Parameters<typeof loadNativeWorld>[0],
  fold: WorldFold,
  fromBlock: number,
  toBlock: number,
) {
  const replay = await replayWithFrontierDays(input.native, input.history, {
    fold,
    rpc: input.rpc,
    fromBlock,
    toBlock,
    retainTransactions: false,
  });
  await input.checkpointStore.save(input.chain, replay.throughBlock, fold);
  return { metrics: replay.metrics, throughBlock: replay.throughBlock };
}

/** A checkpoint the history does not reach would leave a gap in history, so both are rebuilt from genesis instead. */
async function resumableCheckpoint(input: Parameters<typeof loadNativeWorld>[0]) {
  const checkpoint = await input.checkpointStore.load(input.chain, input.native.decoder.registry);
  if (!checkpoint) return undefined;
  const historyThrough = (await input.history.historyProgress(true)) ?? -1;
  return historyThrough >= checkpoint.confirmedBlock ? checkpoint : undefined;
}
