import { replayWithFrontierDays } from "./native/frontier-day-ranks";
import { worldView } from "@bibliothecadao/eternum";
import { GameSubscription } from "./game-subscription";
import { decodeHomeRing, HomeRing, homeRingTileData, type HomeRingTile, type HomeRingView } from "./home-ring";
import { NativeReceiptRejected, type NativeIngestion, type PreconfirmedDecode } from "./native/ingestion";
import { normalizeFelt, type ModelRegistry } from "./model-registry";
import type { CheckpointStore } from "./checkpoint-store";
import { DiffLatencyMonitor } from "./diff-latency";
import { ConfirmedHeadPhases } from "./head-phases";
import { loopWork, nextTurn } from "./loop-stall";
import { GameStreamHub, type GameStreamSession, type SnapshotOverlayDiff, type StreamSocket } from "./game-stream";
import { MadaraRpc } from "./madara-rpc";
import { collapseChanges, OverlayLedger } from "./overlay-ledger";
import type { ResumeRequest } from "./stream-protocol";
import type {
  FoldChange,
  FoldDelete,
  FoldSet,
  GameSnapshot,
  SnapshotNarrowing,
  RpcHead,
  RpcReceipt,
  RpcSubscribedTransaction,
  RpcTransaction,
} from "./types";
import { WorldFold } from "./world-fold";
import type { NativeModelName } from "../../../contracts/l3/world-native/schema/client.gen";
import type { HistoryStore } from "./history-store";

export interface LiveWorldInput {
  chain: string;
  checkpointEveryBlocks: number;
  checkpointStore: Pick<CheckpointStore, "save">;
  checkpointBlock?: number;
  confirmedBlock: number;
  confirmedFold: WorldFold;
  registry: ModelRegistry;
  rpc: MadaraRpc;
  hub?: GameStreamHub;
  diffLatency?: DiffLatencyMonitor;
  historyStore?: HistoryStore;
  /** Reads a realm's home ring from the chain; by default MapLogic.expedition_home_ring at the confirmed block. */
  homeRingView?: HomeRingView;
}

interface GameChanges {
  /** The rows as subscribers held them before these changes; routing only. */
  previousRows: FoldSet[];
  del: FoldDelete[];
  set: FoldSet[];
}

interface OverlayTransaction {
  block: number | null;
  changes: FoldChange[];
  transactionHash: string;
}

const MAX_PENDING_TRANSACTION_ENTRIES = 2_048;
const REVIEW_FREEZE_RETRY_MS = 60_000;
const MAX_RECEIPTS_PER_TRANSACTION = 4;

const setBoundedTransactionEntry = <Value>(map: Map<string, Value>, key: string, value: Value): void => {
  map.delete(key);
  map.set(key, value);
  while (map.size > MAX_PENDING_TRANSACTION_ENTRIES) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) return;
    map.delete(oldest);
  }
};

const overlayIdentity = (receipt: RpcReceipt): string => `receipt:${normalizeFelt(receipt.transaction_hash)}`;

export class LiveWorld {
  private readonly changeListeners = new Set<(models: ReadonlySet<string>) => void>();

  public readonly hub: GameStreamHub;

  private confirmedFold: WorldFold;

  private overlayFold: WorldFold;

  private confirmedBlockValue: number;

  private preconfirmedBlockValue: number | null = null;

  private lastClockTimestamp = 0;
  private clockInFlight = false;
  /** The last confirmed head's chain time; the pre-confirmed clock above can run ahead of it. */
  private confirmedHeadTimestamp: number | null = null;

  private lastCheckpointBlock: number;

  private checkpointFailure?: Error;

  private checkpointInFlight = false;

  private checkpointWrite = Promise.resolve();

  private reviewFreezeInFlight = false;

  private reviewFreezeRetryAt = 0;

  /** Receipts the overlay holds, with the decode that confirmation reuses; cleared at each confirmed head. */
  private readonly overlayReceipts = new Map<string, PreconfirmedDecode>();

  private readonly transactionSenders = new Map<string, string | null>();

  private readonly transactionCalldata = new Map<string, string[]>();

  private readonly pendingReceipts = new Map<string, RpcReceipt[]>();

  private readonly overlayTransactions: OverlayTransaction[] = [];

  private readonly overlayLedger = new OverlayLedger();

  private readonly diffLatency: DiffLatencyMonitor;

  private readonly transactionGames = new Map<string, { gameId: string; actor: string }[]>();

  private readonly native: NativeIngestion;

  private readonly homeRing: HomeRing;

  constructor(private readonly input: LiveWorldInput & { native: NativeIngestion }) {
    this.native = input.native;
    this.homeRing = new HomeRing({
      view: input.homeRingView ?? ((gameId, realmId, timestamp) => this.readHomeRing(gameId, realmId, timestamp)),
      rowOf: (gameId, tile) => this.revealedTileRow(gameId, tile),
      onReady: (gameId, rows) =>
        this.hub.publishDiff(
          gameId,
          { block: this.confirmedBlockValue, del: [], preconfirmed: false, set: rows },
          this.confirmedFold.streamKeys(gameId),
        ),
    });
    this.hub = input.hub ?? new GameStreamHub();
    this.diffLatency = input.diffLatency ?? new DiffLatencyMonitor();
    this.confirmedFold = input.confirmedFold;
    this.overlayFold = input.confirmedFold.overlay();
    this.confirmedBlockValue = input.confirmedBlock;
    this.lastCheckpointBlock = input.checkpointBlock ?? input.confirmedBlock;
  }

  public subscribeConfirmedChanges(listener: (models: ReadonlySet<string>) => void): () => void {
    this.changeListeners.add(listener);
    return () => this.changeListeners.delete(listener);
  }

  public get confirmedBlock(): number {
    return this.confirmedBlockValue;
  }

  public get chainTimestamp(): number {
    return this.lastClockTimestamp;
  }

  public get preconfirmedBlock(): number | null {
    return this.preconfirmedBlockValue;
  }

  /**
   * A game's facts as the actor sees them. With no actor, the whole game: every row but an actor's own, which the
   * server-side readers (payout relay, co-signer, monitor, day-open mail) count from. With an owner, models that carry
   * an owner narrow to that account's rows.
   */
  public snapshot(
    gameId: string,
    models?: readonly string[],
    actor?: string,
    { owner, aspectMembers }: SnapshotNarrowing = {},
  ): GameSnapshot {
    const scope =
      actor === undefined ? {} : this.confirmedFold.subscriptionScope(gameId, actor, this.lastClockTimestamp);
    const snapshot = this.confirmedFold.subscriptionSnapshot(gameId, this.confirmedBlockValue, scope, models);
    const owned = owner === undefined ? snapshot : this.confirmedFold.ownedBy(gameId, snapshot, owner);
    return aspectMembers ? this.confirmedFold.aspectMembersOnly(gameId, owned) : owned;
  }

  public gameRowCount(model: string, gameId: string, aspectMembers = false): number {
    return this.confirmedFold.gameRowCount(model, gameId, aspectMembers);
  }

  public structurePosition(gameId: string, entityId: string) {
    return this.confirmedFold.structurePosition(gameId, entityId);
  }

  public keyedRow(model: NativeModelName, keys: readonly (string | number | bigint)[]) {
    return this.confirmedFold.keyedRow(model, keys);
  }

  public directoryRevision(): number {
    return this.confirmedFold.directoryRevision();
  }

  public modelRows(model: string) {
    return this.confirmedFold.modelRows(model);
  }

  public archiveFinalizedGames(): void {
    const store = this.input.historyStore;
    if (!store) return;
    const finalized = this.confirmedFold.finalizedGameIds();
    this.confirmedFold.evictFinalizedGames(finalized.filter((gameId) => store.isReviewFrozen(gameId)));
    const unfrozen = finalized.filter((gameId) => !store.isReviewFrozen(gameId));
    if (unfrozen.length > 0) this.freezeReviewsOffLoop(store, unfrozen);
  }

  private freezeReviewsOffLoop(store: HistoryStore, gameIds: readonly string[]): void {
    if (this.reviewFreezeInFlight || Date.now() < this.reviewFreezeRetryAt) return;
    this.reviewFreezeInFlight = true;
    void this.freezeReviews(store, gameIds).finally(() => {
      this.reviewFreezeInFlight = false;
    });
  }

  private async freezeReviews(store: HistoryStore, gameIds: readonly string[]): Promise<void> {
    for (const gameId of gameIds) {
      try {
        await store.freezeReviewSnapshot(gameId, () =>
          this.confirmedFold.reviewSnapshot(gameId, this.confirmedBlockValue, nextTurn),
        );
      } catch (error) {
        this.reviewFreezeRetryAt = Date.now() + REVIEW_FREEZE_RETRY_MS;
        console.error(
          JSON.stringify({
            event: "herald_review_freeze_failed",
            gameId,
            error: error instanceof Error ? error.message : String(error),
          }),
        );
      }
    }
  }

  /** Whether the shard holds this game, confirmed or pre-confirmed: a stream is only ever opened for one it does. */
  public hasGame(gameId: string): boolean {
    return this.overlayFold.gameRows("GameRegistry", gameId).length > 0;
  }

  public attach(gameId: string, socket: StreamSocket, actor?: string, visit?: string): GameStreamSession {
    return this.hub.attach(this.subscription(gameId, socket, actor, visit));
  }

  public selectActor(session: GameStreamSession, actor: string | undefined, visit?: string): void {
    this.hub.selectActor(session, this.subscription(session.gameId, session.socket, actor, visit));
  }

  private subscription(gameId: string, socket: StreamSocket, actor?: string, visit?: string) {
    const subscription = new GameSubscription(
      gameId,
      actor,
      (preconfirmed) => (preconfirmed ? this.overlayFold : this.confirmedFold),
      () => this.confirmedBlockValue,
      () => this.lastClockTimestamp,
      this.input.registry,
      this.homeRing,
      visit,
    );
    return {
      actor,
      visit,
      confirmedBlock: this.confirmedBlockValue,
      confirmedTimestamp: this.confirmedHeadTimestamp,
      gameId,
      expedition: subscription.expedition,
      overlay: () => subscription.overlay(this.snapshotOverlay(gameId)),
      preconfirmedBlock: this.preconfirmedBlockValue,
      snapshot: () => subscription.snapshot(),
      project: (body: Parameters<GameSubscription["project"]>[0]) => subscription.project(body),
      interest: () => subscription.interest(),
      socket,
    };
  }

  /** The chain's own home-ring rule, read at the confirmed block so its biomes are the chain's. */
  private async readHomeRing(gameId: string, regionId: number, timestamp: number): Promise<HomeRingTile[]> {
    const { native } = this.native.decoder.manifest;
    const felts = await this.input.rpc.call(
      this.input.registry.worldAddress,
      worldView(native.schemas[native.activeSchema]!, "expedition_home_ring"),
      [gameId, regionId, timestamp],
      this.confirmedBlockValue,
    );
    return decodeHomeRing(felts);
  }

  /** The row the chain writes when it reveals this surface tile, in the fold's own shape, without touching the fold. */
  private revealedTileRow(gameId: string, tile: HomeRingTile): FoldSet {
    const event = this.native.decoder.decodeRowSet(
      "TileOpt",
      [gameId, "0", String(tile.col), String(tile.row)],
      [homeRingTileData(tile).toString()],
    );
    const change = new WorldFold(this.input.registry).apply(event);
    if (!change?.set) throw new Error(`Home ring tile ${tile.col},${tile.row} decoded to no row`);
    return change.set;
  }

  public resume(session: GameStreamSession, request: ResumeRequest): void {
    this.hub.resume(session, request);
  }

  public detach(session: GameStreamSession): void {
    this.hub.detach(session);
  }

  public acceptTransaction(message: RpcSubscribedTransaction): void {
    const transaction = message.transaction ?? message;
    const transactionHash = message.transaction_hash ?? transaction.transaction_hash;
    if (!transactionHash) throw new Error("Subscribed transaction has no transaction hash");
    this.recordTransactionSender(transactionHash, transaction);
  }

  public async checkpoint(): Promise<void> {
    await this.checkpointWrite;
    if (this.checkpointFailure) throw this.checkpointFailure;
    await this.input.checkpointStore.save(this.input.chain, this.confirmedBlockValue, this.confirmedFold);
    this.lastCheckpointBlock = this.confirmedBlockValue;
  }

  /**
   * A pre-confirmed receipt. A confirmed one is read, validated and folded by the confirmed replay, which publishes its
   * status after its facts.
   */
  public acceptReceipt(receipt: RpcReceipt): void {
    if (this.native.halted || receipt.finality_status !== "PRE_CONFIRMED") return;
    // Applying it to the overlay validated it, and a receipt the overlay refused was rejected there.
    if (this.publishPreconfirmedReceipt(receipt)) this.publishReceiptStatus(this.native.outcomeReceipt(receipt));
  }

  public async publishChainClock(): Promise<void> {
    if (this.native.halted || this.clockInFlight) return;
    this.clockInFlight = true;
    try {
      await this.publishClock();
    } finally {
      this.clockInFlight = false;
    }
  }

  public async acceptSubscribedHead(head: RpcHead): Promise<void> {
    await this.reconcileOrHalt(() => this.applySubscribedHead(head));
  }

  public async reconcileAfterSubscribe(): Promise<void> {
    await this.reconcileOrHalt(() => this.reconcileCurrentHead());
  }

  private async publishClock(): Promise<void> {
    loopWork.mark("clock");
    if (this.hub.streamedGames().length === 0) return;
    const header = await this.input.rpc.getPreconfirmedHeader();
    if (header.timestamp <= this.lastClockTimestamp) return;
    this.lastClockTimestamp = header.timestamp;
    for (const listener of this.changeListeners) listener(new Set());
    for (const gameId of this.hub.streamedGames())
      this.hub.publishHead(gameId, header.block_number, header.timestamp, true);
    this.homeRing.retry(this.hub.streamedGames());
  }

  private async applySubscribedHead(head: RpcHead): Promise<void> {
    if (head.block_number <= this.confirmedBlockValue) return;
    await this.reconcileHead(head);
  }

  private publishReceiptStatus(receipt: RpcReceipt): void {
    const transactionHash = normalizeFelt(receipt.transaction_hash);
    if (!this.transactionSenders.has(transactionHash)) {
      const pending = this.pendingReceipts.get(transactionHash) ?? [];
      pending.push(receipt);
      setBoundedTransactionEntry(this.pendingReceipts, transactionHash, pending.slice(-MAX_RECEIPTS_PER_TRANSACTION));
      return;
    }

    this.publishTransactionReceipt(transactionHash, this.transactionSenders.get(transactionHash), receipt);
  }

  private async reconcileCurrentHead(): Promise<void> {
    const blockNumber = await this.input.rpc.blockNumber();
    const block = await this.input.rpc.getBlockHeader(blockNumber);
    await this.reconcileHead({ block_number: block.block_number, timestamp: block.timestamp });
  }

  private async reconcileHead(head: RpcHead): Promise<void> {
    if (this.checkpointFailure) throw this.checkpointFailure;
    if (head.block_number < this.confirmedBlockValue) return;
    const phases = new ConfirmedHeadPhases();
    await phases.run(() => this.reconcileHeadPhases(head, phases));
    this.homeRing.retry(this.hub.streamedGames());
    this.checkpointIfDue();
  }

  private async reconcileHeadPhases(head: RpcHead, phases: ConfirmedHeadPhases): Promise<void> {
    const violationsBefore = this.confirmedFold.invariantViolations;

    let publishedChanges = false;
    const models = new Set<string>();
    do {
      const confirmed = await phases.time("fold", async () => {
        const folded = await this.applyConfirmedThrough(head.block_number);
        this.confirmedHeadTimestamp = folded.timestamp ?? head.timestamp;
        this.archiveFinalizedGames();
        return folded;
      });
      await phases.time("publish", () => {
        for (const [block, changes] of confirmed.changes) {
          this.broadcastConfirmedChanges(changes, block);
          publishedChanges ||= changes.length > 0;
          for (const change of changes) models.add((change.set ?? change.del)!.model);
        }
        for (const { receipt, transaction } of confirmed.transactions) {
          this.pendingReceipts.delete(normalizeFelt(receipt.transaction_hash));
          this.recordTransactionSender(receipt.transaction_hash, transaction);
          this.publishReceiptStatus(receipt);
        }
      });
      // Each committed event-budget window can be released before reading the next one.
    } while (this.confirmedBlockValue < head.block_number);
    await phases.time("overlay", async () => {
      this.resetOverlay();
      await this.rebuildOverlay();
      this.publishOverlayReverts();
    });
    this.lastClockTimestamp = Math.max(this.lastClockTimestamp, head.timestamp);
    await phases.time("publish", () => {
      for (const listener of this.changeListeners) listener(models);
      for (const gameId of this.hub.streamedGames()) this.hub.publishHead(gameId, head.block_number, head.timestamp);
    });
    const violations = this.confirmedFold.invariantViolations - violationsBefore;
    if (publishedChanges || violations > 0)
      this.diffLatency.record("confirmed", phases.elapsedMs(), violations, phases.split());
  }

  private broadcastConfirmedChanges(changes: FoldChange[], block: number): void {
    const published = this.overlayLedger.settleConfirmed(collapseChanges(changes));
    this.broadcastChanges(published, block, false);
  }

  private resetOverlay(): void {
    this.overlayFold = this.confirmedFold.overlay();
    this.overlayReceipts.clear();
    this.overlayTransactions.length = 0;
    this.overlayLedger.reset();
  }

  private publishOverlayReverts(): void {
    const reverts = this.overlayLedger.settleReverts((model, key) => this.confirmedFold.currentRow(model, key));
    this.broadcastChanges(reverts, this.preconfirmedBlockValue, true);
  }

  private broadcastChanges(
    changes: FoldChange[],
    block: number | null,
    preconfirmed: boolean,
    transactionHash?: string,
  ): void {
    const byGame = new Map<string, GameChanges>();
    this.groupChanges(byGame, changes);
    this.publishGroupedChanges(byGame, block, preconfirmed, transactionHash);
  }

  private groupChanges(byGame: Map<string, GameChanges>, changes: FoldChange[]): void {
    for (const change of changes) {
      const gameIds = change.gameId === undefined ? this.hub.streamedGames() : [change.gameId];
      for (const gameId of gameIds) {
        const grouped = byGame.get(gameId) ?? { del: [], set: [], previousRows: [] };
        if (change.set) grouped.set.push(change.set);
        if (change.del) {
          if (!change.previous)
            throw new Error(`Deleted row lacks routing metadata: ${change.del.model}:${change.del.key}`);
          grouped.del.push(change.del);
        }
        if (change.previous) grouped.previousRows.push(change.previous);
        byGame.set(gameId, grouped);
      }
    }
  }

  private publishGroupedChanges(
    byGame: Map<string, GameChanges>,
    block: number | null,
    preconfirmed: boolean,
    transactionHash?: string,
  ): void {
    for (const [gameId, grouped] of byGame) {
      this.hub.publishDiff(
        gameId,
        {
          block,
          del: grouped.del,
          preconfirmed,
          set: grouped.set,
          ...(transactionHash ? { transaction_hash: transactionHash } : {}),
        },
        this.confirmedFold.streamKeys(gameId),
        grouped.previousRows,
      );
    }
  }

  private publishOverlayTransaction(transaction: OverlayTransaction): void {
    const changes = collapseChanges(transaction.changes);
    if (changes.length === 0) return;
    this.overlayTransactions.push({ ...transaction, changes });
    const delta = this.overlayLedger.delta(changes, (model, key) => this.confirmedFold.currentRow(model, key));
    this.broadcastChanges(delta, transaction.block, true, transaction.transactionHash);
  }

  private snapshotOverlay(gameId: string): SnapshotOverlayDiff[] {
    return this.overlayTransactions.flatMap(({ block, changes, transactionHash }) => {
      const grouped = new Map<string, GameChanges>();
      this.groupChanges(grouped, changes);
      const gameChanges = grouped.get(gameId);
      return gameChanges
        ? [{ block, transaction_hash: transactionHash, del: gameChanges.del, set: gameChanges.set }]
        : [];
    });
  }

  private recordSenderAndPublishPending(
    transactionHashValue: string,
    transaction: Pick<RpcTransaction, "contract_address" | "sender_address">,
  ): void {
    const transactionHash = normalizeFelt(transactionHashValue);
    const address = transaction.sender_address ?? transaction.contract_address;
    const sender = address ? normalizeFelt(address) : null;
    setBoundedTransactionEntry(this.transactionSenders, transactionHash, sender);
    const pending = this.pendingReceipts.get(transactionHash) ?? [];
    this.pendingReceipts.delete(transactionHash);
    pending.forEach((receipt) => this.publishTransactionReceipt(transactionHash, sender, receipt));
  }

  private checkpointIfDue(): void {
    if (this.checkpointInFlight) return;
    if (this.confirmedBlockValue - this.lastCheckpointBlock < this.input.checkpointEveryBlocks) return;
    const confirmedBlock = this.confirmedBlockValue;
    const startedAt = performance.now();
    loopWork.mark("checkpoint");
    this.lastCheckpointBlock = confirmedBlock;
    this.checkpointInFlight = true;
    this.checkpointWrite = this.input.checkpointStore
      .save(this.input.chain, confirmedBlock, this.confirmedFold)
      .then(() => {
        console.info(
          JSON.stringify({
            confirmedBlock,
            durationMs: Math.round(performance.now() - startedAt),
            event: "herald_checkpoint_saved",
          }),
        );
      })
      .catch((error) => {
        this.checkpointFailure = error instanceof Error ? error : new Error(String(error));
      })
      .finally(() => {
        this.checkpointInFlight = false;
      });
  }

  private async reconcileOrHalt(reconcile: () => Promise<void>): Promise<void> {
    if (this.native.halted) return;
    try {
      await reconcile();
    } catch (error) {
      if (!(error instanceof NativeReceiptRejected)) throw error;
      this.resetOverlay();
      this.publishOverlayReverts();
    }
  }

  private async applyConfirmedThrough(target: number) {
    const replayInput = {
      fold: this.confirmedFold,
      rpc: this.input.rpc,
      fromBlock: this.confirmedBlockValue + 1,
      toBlock: target,
      readOptions: { knownTransaction: (hash: string) => this.knownTransaction(hash) },
      preconfirmed: (receipt: RpcReceipt) => this.overlayReceipts.get(overlayIdentity(receipt)),
    };
    const result = this.input.historyStore
      ? await replayWithFrontierDays(
          this.native,
          this.input.historyStore,
          replayInput,
          this.confirmedHeadTimestamp ?? undefined,
        )
      : { ...(await this.native.replay(replayInput)), frontierDays: [] };
    this.confirmedBlockValue = result.throughBlock;
    return result;
  }

  private async rebuildOverlay(): Promise<void> {
    const block = await this.input.rpc.readBlock("pre_confirmed", this.native.decoder.manifest.world.address, {
      knownTransaction: (hash) => this.knownTransaction(hash),
    });
    const preview = this.overlayFold.overlay();
    const prepared: { receipt: RpcReceipt; transactionIndex: number; earlier: PreconfirmedDecode }[] = [];
    for (const { receipt, transactionIndex } of this.native.receipts(block)) {
      try {
        const decoded = this.native.applyReceipt(preview, receipt, block.block_number, transactionIndex).decoded;
        prepared.push({ receipt, transactionIndex, earlier: { events: receipt.events, decoded } });
      } catch (error) {
        this.native.rejectReceipt(receipt, block.block_number, error, false);
        return;
      }
    }
    this.preconfirmedBlockValue = block.block_number;
    for (const { receipt, transaction } of block.transactions)
      this.recordTransactionSender(receipt.transaction_hash, transaction);
    // Validation above is atomic for the block; publication stays atomic for each player action.
    for (const { receipt, transactionIndex, earlier } of prepared)
      this.applyOverlayReceipt(receipt, block.block_number, transactionIndex, earlier);
  }

  /** Applies a pre-confirmed receipt to the overlay, recording its arrival-to-publish latency the first time. */
  private publishPreconfirmedReceipt(receipt: RpcReceipt): boolean {
    loopWork.mark("preconfirmed");
    const arrivedAt = performance.now();
    const firstArrival = !this.overlayReceipts.has(overlayIdentity(receipt));
    if (!this.applyOverlayReceipt(receipt, null, 0)) return false;
    if (firstArrival) this.diffLatency.record("preconfirmed", performance.now() - arrivedAt);
    return true;
  }

  private applyOverlayReceipt(
    receipt: RpcReceipt,
    block: number | null,
    index: number,
    earlier?: PreconfirmedDecode,
  ): boolean {
    const identity = overlayIdentity(receipt);
    if (this.overlayReceipts.has(identity)) return true;
    let result: ReturnType<NativeIngestion["applyReceipt"]>;
    try {
      result = this.native.applyReceipt(this.overlayFold, receipt, block, index, earlier);
    } catch (error) {
      this.native.rejectReceipt(receipt, block, error, false);
      return false;
    }
    this.overlayReceipts.set(identity, { events: receipt.events, decoded: result.decoded });
    this.publishOverlayTransaction({
      block,
      changes: result.changes.flatMap(({ change }) => (change ? [change] : [])),
      transactionHash: normalizeFelt(receipt.transaction_hash),
    });
    return true;
  }

  private knownTransaction(hashValue: string): RpcTransaction | undefined {
    const hash = normalizeFelt(hashValue);
    const calldata = this.transactionCalldata.get(hash);
    const sender = this.transactionSenders.get(hash);
    return calldata && sender
      ? { type: "INVOKE", transaction_hash: hash, sender_address: sender, calldata }
      : undefined;
  }

  private recordTransactionSender(
    hash: string,
    transaction: Pick<RpcTransaction, "contract_address" | "sender_address" | "calldata">,
  ): void {
    const identity = normalizeFelt(hash);
    try {
      setBoundedTransactionEntry(this.transactionGames, identity, this.native.transactionScopes(transaction));
    } catch (error) {
      this.native.rejectRouting(identity, error);
    }
    this.recordSenderAndPublishPending(hash, transaction);
    if (transaction.calldata !== undefined)
      setBoundedTransactionEntry(this.transactionCalldata, identity, transaction.calldata);
  }

  private publishTransactionReceipt(hash: string, _sender: string | null | undefined, receipt: RpcReceipt): void {
    // Sent after the receipt's facts were handled: REVERTED before the roll, REJECTED by the game, else its finality.
    const status =
      receipt.execution_status === "REVERTED" ? "REVERTED" : receipt.rejection ? "REJECTED" : receipt.finality_status;
    const scopes = this.transactionGames.get(hash) ?? [];
    for (const gameId of new Set(scopes.map((scope) => scope.gameId))) {
      // Only a game someone streams has states to send it to; the hub skips any other.
      this.hub.publishTransaction(
        gameId,
        {
          block: receipt.block_number ?? null,
          hash,
          revert_reason: receipt.rejection?.reason ?? receipt.revert_reason,
          ...(receipt.rejection ? { status_class: receipt.rejection.statusClass } : {}),
          status,
        },
        scopes.filter((scope) => scope.gameId === gameId).map((scope) => scope.actor),
      );
    }
    if (
      receipt.finality_status !== "PRE_CONFIRMED" &&
      receipt.block_number != null &&
      receipt.block_number <= this.confirmedBlockValue
    ) {
      this.transactionGames.delete(hash);
      this.transactionSenders.delete(hash);
      this.pendingReceipts.delete(hash);
      this.transactionCalldata.delete(hash);
    }
  }
}
