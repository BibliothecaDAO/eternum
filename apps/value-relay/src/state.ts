import type { DurableObjectStorage, DurableObjectTransaction } from "@cloudflare/workers-types";
import { heldPayout, isOwedNow, needsPerson, type PayoutAnswer, type WaitingPayout } from "./payout-answers";
import type { ConfirmedBlock, Withdrawal, HeldObligation } from "./ports";

export interface RelayProgress {
  nextBlock: number;
  lastHash: string | null;
  halted: string | null;
}
interface BlockAnchor {
  number: number;
  hash: string;
}
export interface RelayStore {
  progress(): Promise<RelayProgress>;
  observe(block: ConfirmedBlock): Promise<void>;
  withdrawals(): Promise<readonly Withdrawal[]>;
  completeWithdrawal(transactionHash: string): Promise<void>;
  /** Claims the head shows paid and the accepted block has not proven yet. */
  awaitingProof(): Promise<readonly Withdrawal[]>;
  /** The only way a paid claim leaves the proof queue: the accepted block's evidence. */
  settleProof(transactionHash: string, evidence: { block: number; hash: string }): Promise<void>;
  /** The head no longer shows the claim paid: it is a claim to pay again. */
  requeuePaid(transactionHash: string): Promise<void>;
  markReported(transactionHash: string): Promise<void>;
  halt(reason: string): Promise<void>;
  held(): Promise<readonly HeldObligation[]>;
  heldRecovery(): Promise<readonly HeldObligation[]>;
  hold(obligation: HeldObligation): Promise<void>;
  restoreWithdrawal(withdrawal: Withdrawal): Promise<void>;
  noteAnswers(answers: readonly PayoutAnswer[]): Promise<void>;
}

/** The relay's cursor advances with durable obligations, so a restart loses neither a receipt nor a result. */
export class DurableRelayStore implements RelayStore {
  constructor(private readonly storage: DurableObjectStorage) {}

  async progress(): Promise<RelayProgress> {
    return (await this.storage.get<RelayProgress>("progress")) ?? { nextBlock: 0, lastHash: null, halted: null };
  }
  async observe(block: ConfirmedBlock): Promise<void> {
    const anchors = block.anchors ?? [{ number: block.number, hash: block.hash }];
    const from = block.fromBlock ?? block.number;
    if (
      anchors.length !== block.number - from + 1 ||
      anchors.some((anchor, index) => anchor.number !== from + index) ||
      BigInt(anchors.at(-1)!.hash) !== BigInt(block.hash)
    )
      throw new Error("incomplete_block_anchors");
    await this.storage.transaction(async (tx) => {
      for (const anchor of anchors) {
        const stored = await tx.get<string>(blockKey(anchor.number));
        if (stored && BigInt(stored) !== BigInt(anchor.hash)) throw new Error("observed_block_changed");
        await tx.put(blockKey(anchor.number), anchor.hash);
      }
      for (const withdrawal of block.withdrawals) {
        await indexObligation(tx, `withdrawal:${withdrawal.transactionHash}`, withdrawal.blockNumber ?? block.number);
        await tx.put(`withdrawal:${withdrawal.transactionHash}`, {
          ...withdrawal,
          blockNumber: withdrawal.blockNumber ?? block.number,
        });
      }
      for (const held of block.held ?? []) {
        await indexObligation(tx, heldKey(held), obligationBlock(held) ?? 0);
        await tx.put(heldKey(held), held);
      }
      const progress: RelayProgress = { nextBlock: block.number + 1, lastHash: block.hash, halted: null };
      await tx.put("progress", progress);
      await pruneBlockAnchors(tx, progress);
    });
  }
  async withdrawals() {
    return this.queuePage<Withdrawal>("withdrawal:");
  }
  async completeWithdrawal(transactionHash: string) {
    await this.storage.transaction(async (tx) => {
      const withdrawal = await tx.get<Withdrawal>(`withdrawal:${transactionHash}`);
      if (withdrawal) {
        await tx.put(`paid:${transactionHash}`, withdrawal);
        await tx.put(`proof:${transactionHash}`, withdrawal);
        await tx.delete(obligationIndexKey(`withdrawal:${transactionHash}`, withdrawal.blockNumber ?? 0));
      }
      await tx.delete(`withdrawal:${transactionHash}`);
      await tx.delete(waitingKey(transactionHash));
    });
  }
  awaitingProof() {
    return listStoredValues<Withdrawal>(this.storage, "proof:");
  }
  async settleProof(transactionHash: string, evidence: { block: number; hash: string }) {
    await this.storage.transaction(async (tx) => {
      await tx.put(`final:withdrawal:${transactionHash}`, evidence);
      await tx.delete(`proof:${transactionHash}`);
    });
  }
  async requeuePaid(transactionHash: string) {
    await this.storage.transaction(async (tx) => {
      const withdrawal = await tx.get<Withdrawal>(`proof:${transactionHash}`);
      if (!withdrawal) return;
      await indexObligation(tx, `withdrawal:${transactionHash}`, withdrawal.blockNumber ?? 0);
      await tx.put(`withdrawal:${transactionHash}`, withdrawal);
      await tx.delete(`paid:${transactionHash}`);
      await tx.delete(`proof:${transactionHash}`);
    });
  }
  async markReported(transactionHash: string) {
    await this.storage.transaction(async (tx) => {
      const withdrawal = await tx.get<Withdrawal>(`withdrawal:${transactionHash}`);
      if (withdrawal && !withdrawal.reported)
        await tx.put(`withdrawal:${transactionHash}`, { ...withdrawal, reported: true });
    });
  }
  async halt(reason: string) {
    await this.storage.put("progress", { ...(await this.progress()), halted: reason });
  }
  async resetFromChain(
    row: string,
    reason: string,
    chain: {
      head(): Promise<number>;
      hash(number: number): Promise<string>;
      paid(withdrawal: Withdrawal): Promise<boolean>;
    },
  ) {
    const previous = await this.progress();
    if (previous.halted !== row) throw new Error("fault_row_mismatch");
    const named = row === "confirmed_head_regressed" ? previous.nextBlock - 1 : Number(row.split(":").at(-1));
    if (!Number.isSafeInteger(named) || named < 0) throw new Error("fault_row_checkpoint_differs");
    const withdrawals = await listStoredValues<Withdrawal>(this.storage, "withdrawal:");
    const held = await listStoredValues<HeldObligation>(this.storage, "held:");
    const queued = [...withdrawals, ...(await listStoredValues(this.storage, "result:")), ...held];
    const hasLegacyRows = queued.some((value) => obligationBlock(value) === undefined);
    const head = await chain.head();
    let fork: BlockAnchor | null = null;
    const top = Math.min(named, head, previous.nextBlock - 1);
    let end = blockKey(top + 1);
    while (!hasLegacyRows && !fork && top >= 0) {
      const anchors = await this.storage.list<string>({ prefix: "block:", end, reverse: true, limit: 1000 });
      for (const [key, stored] of anchors) {
        const number = Number(key.slice(6));
        if (BigInt(stored) === BigInt(await chain.hash(number))) {
          fork = { number, hash: stored };
          break;
        }
      }
      if (anchors.size < 1000) break;
      end = [...anchors.keys()].at(-1)!;
    }
    const start = fork ? fork.number + 1 : 0;
    const candidates = [
      ...withdrawals,
      ...(await listStoredValues<Withdrawal>(this.storage, "paid:")),
      ...held.flatMap((row) => (row.kind === "payment" ? [row.withdrawal] : [])),
    ].filter((row) => row.blockNumber === undefined || row.blockNumber >= start);
    if (await hasPaidClaim(candidates, chain.paid)) throw new Error("reset_discards_paid_claims");
    if (fork && BigInt(await chain.hash(fork.number)) !== BigInt(fork.hash)) throw new Error("reset_anchor_changed");
    return this.reset(row, reason, fork);
  }
  async reset(row: string, reason: string, fork: BlockAnchor | null) {
    if (!reason.trim() || reason.length > 500) throw new Error("reset_reason_required");
    return this.storage.transaction(async (tx) => {
      const previous = await tx.get<RelayProgress>("progress");
      if (!previous || previous.halted !== row) throw new Error("fault_row_mismatch");
      if (fork) {
        const stored = await tx.get<string>(blockKey(fork.number));
        if (!stored || BigInt(stored) !== BigInt(fork.hash)) throw new Error("reset_anchor_changed");
      }
      const start = fork ? fork.number + 1 : 0;
      const progress: RelayProgress = { nextBlock: start, lastHash: fork?.hash ?? null, halted: null };
      const discardedPaidClaims = (await listStoredValues<Withdrawal>(tx, "paid:")).filter(
        (row) => row.blockNumber === undefined || row.blockNumber >= start,
      );
      if (discardedPaidClaims.length) throw new Error("reset_discards_paid_claims");
      const isDiscarded = (value: unknown) => obligationBlock(value) === undefined || obligationBlock(value)! >= start;
      const discardedPayouts = [
        ...(await listStoredValues<Withdrawal>(tx, "withdrawal:"))
          .filter(isDiscarded)
          .map((row) => row.transactionHash),
        ...(await listStoredValues<HeldObligation>(tx, "held:"))
          .filter(isDiscarded)
          .map((row) => heldPayout(row).payout),
      ];
      for (const payout of discardedPayouts) await tx.delete(waitingKey(payout));
      for (const prefix of ["withdrawal:", "result:", "held:"]) {
        await tx.delete(`queue:${prefix}`);
        await deleteStoredRows(tx, prefix, isDiscarded);
      }
      await deleteStoredRows(tx, "queue-block:", (value) => Number(value) >= start);
      await deleteStoredRows(tx, "block:", (_value, key) => Number(key.slice(6)) >= start);
      const sequence = ((await tx.get<number>("reset:sequence")) ?? 0) + 1;
      await tx.put(`reset:${sequence}`, {
        row,
        reason: reason.trim(),
        at: Math.floor(Date.now() / 1000),
        previous,
        progress,
        fork,
      });
      await tx.put("reset:sequence", sequence);
      await tx.put("progress", progress);
      await tx.delete("lastTick");
      return progress;
    });
  }
  async noteAnswers(answers: readonly PayoutAnswer[]) {
    const waiting = new Map((await this.waiting()).map((row) => [row.payout, row]));
    const asked = answers.map(({ payout, reason }) => ({ payout, reason, needsPerson: needsPerson(reason ?? "") }));
    const held = (await listStoredValues<HeldObligation>(this.storage, "held:")).map(heldPayout);
    for (const answer of new Map([...asked, ...held].map((row) => [row.payout, row])).values()) {
      const key = waitingKey(answer.payout);
      const was = waiting.get(answer.payout);
      if (!isOwedNow(answer)) {
        if (was) await this.storage.delete(key);
      } else if (was?.reason !== answer.reason || was.needsPerson !== answer.needsPerson)
        await this.storage.put(key, { ...answer, since: was?.since ?? Math.floor(Date.now() / 1000) });
    }
  }
  waiting() {
    return listStoredValues<WaitingPayout>(this.storage, "waiting:");
  }
  async held() {
    return [...(await this.storage.list<HeldObligation>({ prefix: "held:", limit: 100 })).values()];
  }
  heldRecovery() {
    return this.queuePage<HeldObligation>("held:");
  }
  private async queuePage<A>(prefix: string): Promise<A[]> {
    const cursor = await this.storage.get<string>(`queue:${prefix}`);
    const page = await this.storage.list<A>({ prefix, limit: 100, ...(cursor ? { startAfter: cursor } : {}) });
    await this.storage.put(`queue:${prefix}`, page.size === 100 ? [...page.keys()].at(-1)! : "");
    return [...page.values()];
  }
  async restoreWithdrawal(withdrawal: Withdrawal) {
    await this.storage.transaction(async (tx) => {
      const key = `held:${withdrawal.transactionHash}`;
      const held = await tx.get<HeldObligation>(key);
      if (held) await tx.delete(obligationIndexKey(key, obligationBlock(held) ?? 0));
      await indexObligation(tx, `withdrawal:${withdrawal.transactionHash}`, withdrawal.blockNumber ?? 0);
      await tx.put(`withdrawal:${withdrawal.transactionHash}`, withdrawal);
      await tx.delete(key);
    });
  }
  async hold(obligation: HeldObligation) {
    await this.storage.transaction(async (tx) => {
      await indexObligation(tx, heldKey(obligation), obligationBlock(obligation) ?? 0);
      await tx.put(heldKey(obligation), obligation);
      if (obligation.kind === "payment") {
        await tx.delete(
          obligationIndexKey(
            `withdrawal:${obligation.withdrawal.transactionHash}`,
            obligation.withdrawal.blockNumber ?? 0,
          ),
        );
        await tx.delete(`withdrawal:${obligation.withdrawal.transactionHash}`);
      }
    });
  }
}

const waitingKey = (payout: string) => `waiting:${payout}`;
const heldKey = (held: HeldObligation) => {
  if (held.kind === "row") return `held:row:${held.row.transactionHash}:${held.row.model}`;
  return `held:${held.kind === "receipt" ? held.receipt.transactionHash : held.withdrawal.transactionHash}`;
};

async function listStoredValues<A>(
  storage: DurableObjectStorage | DurableObjectTransaction,
  prefix: string,
): Promise<A[]> {
  const values: A[] = [];
  let startAfter: string | undefined;
  do {
    const page = await storage.list<A>({ prefix, limit: 1000, ...(startAfter ? { startAfter } : {}) });
    values.push(...page.values());
    if (page.size < 1000) break;
    startAfter = [...page.keys()].at(-1);
  } while (startAfter);
  return values;
}

const obligationBlock = (value: unknown): number | undefined => {
  const row = value as {
    blockNumber?: number;
    withdrawal?: Withdrawal;
    result?: { blockNumber?: number };
    receipt?: { blockNumber?: number };
    row?: { blockNumber?: number };
  };
  return (
    row.blockNumber ??
    row.withdrawal?.blockNumber ??
    row.result?.blockNumber ??
    row.receipt?.blockNumber ??
    row.row?.blockNumber
  );
};
async function deleteStoredRows(
  storage: DurableObjectStorage | DurableObjectTransaction,
  prefix: string,
  discard: (value: unknown, key: string) => boolean,
) {
  let startAfter: string | undefined;
  do {
    const page = await storage.list({ prefix, limit: 1000, ...(startAfter ? { startAfter } : {}) });
    for (const [key, value] of page) if (discard(value, key)) await storage.delete(key);
    startAfter = page.size === 1000 ? [...page.keys()].at(-1) : undefined;
  } while (startAfter);
}

async function pruneBlockAnchors(storage: DurableObjectStorage | DurableObjectTransaction, progress: RelayProgress) {
  const oldest = [...(await storage.list<number>({ prefix: "queue-block:", limit: 1 })).values()][0];
  const floor = Math.max(0, Math.min(progress.nextBlock - 2, (oldest ?? progress.nextBlock) - 1));
  const obsolete = await storage.list({ prefix: "block:", end: blockKey(floor), limit: 100 });
  for (const key of obsolete.keys()) await storage.delete(key);
}
const obligationIndexKey = (key: string, number: number) => `queue-block:${String(number).padStart(16, "0")}:${key}`;
const indexObligation = (storage: DurableObjectTransaction, key: string, number: number) =>
  storage.put(obligationIndexKey(key, number), number);

const blockKey = (number: number) => `block:${String(number).padStart(16, "0")}`;

async function hasPaidClaim(rows: readonly Withdrawal[], paid: (withdrawal: Withdrawal) => Promise<boolean>) {
  const unique = [...new Map(rows.map((row) => [row.transactionHash, row])).values()];
  for (let offset = 0; offset < unique.length; offset += 25) {
    const states = await Promise.all(unique.slice(offset, offset + 25).map((row) => paid(row)));
    if (states.some(Boolean)) return true;
  }
  return false;
}
