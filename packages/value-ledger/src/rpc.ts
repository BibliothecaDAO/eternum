import { byteArray, RpcProvider, shortString } from "starknet";
import { SHARD_RPC_MAX_BATCH_CALLS } from "./shard-rpc-limits";

/**
 * How often a sent transaction's status is asked while it is awaited: about a block on Starknet (one every 1.7 s or
 * so) and on a shard (one a second). starknet.js waits this long before the first ask and again after the receipt, so
 * its own 5 s held every send at least 10 s: a Frontier withdrawal's payment waited that on its report.
 */
const TRANSACTION_POLL_MS = 1_000;

/** Missing configuration must never select the library's default public RPC. */
export const rpcAt = (rpcUrl: string): RpcProvider => {
  try {
    const url = new URL(rpcUrl);
    if (!["http:", "https:"].includes(url.protocol)) throw new Error();
  } catch {
    throw new Error("RPC URL is missing or invalid");
  }
  return new RpcProvider({ nodeUrl: rpcUrl, transactionRetryIntervalFallback: TRANSACTION_POLL_MS });
};

/**
 * One JSON-RPC batch of reads of the same method, answered in request order. Any call's error fails the whole read: a
 * caller never acts on part of a batch.
 */
export const rpcBatch = async <A>(rpcUrl: string, method: string, calls: readonly unknown[]): Promise<A[]> => {
  if (!calls.length) return [];
  if (calls.length > SHARD_RPC_MAX_BATCH_CALLS) throw new Error("rpc_batch_too_large");
  rpcAt(rpcUrl);
  const response = await fetch(rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(calls.map((params, id) => ({ jsonrpc: "2.0", id, method, params }))),
  });
  if (!response.ok) throw new Error(`rpc_batch_failed:${response.status}`);
  const answers = (await response.json()) as { id?: unknown; result?: A; error?: unknown }[];
  if (!Array.isArray(answers) || answers.length !== calls.length) throw new Error("rpc_batch_incomplete");
  const byId = new Map(answers.map((answer) => [answer.id, answer]));
  return calls.map((_, id) => {
    const answer = byId.get(id);
    if (!answer || answer.error !== undefined || answer.result === undefined) throw new Error("rpc_batch_call_failed");
    return answer.result;
  });
};

const HEX_FELT_PATTERN = /\b0x[0-9a-f]{1,64}\b/gi;
const MAX_BYTE_ARRAY_WORDS = 32n;

function findContractRevertPayloads(error: unknown, visited = new Set<object>()): unknown[] {
  if (!error || typeof error !== "object" || visited.has(error)) return [];
  visited.add(error);
  if (error instanceof Error && error.message === "shard_invoke_reverted") {
    const cause = (error as Error & { cause?: unknown }).cause;
    return cause === undefined ? [] : [cause];
  }
  const rpc = error as { code?: unknown; baseError?: unknown; cause?: unknown };
  if (rpc.code === 40) return [error];
  const nested: unknown[] = [];
  if (rpc.baseError !== undefined) nested.push(...findContractRevertPayloads(rpc.baseError, visited));
  if (rpc.cause !== undefined) nested.push(...findContractRevertPayloads(rpc.cause, visited));
  return nested;
}

function collectRevertDetail(payloads: readonly unknown[]): { texts: string[]; felts: bigint[] } {
  const texts: string[] = [];
  const felts: bigint[] = [];
  const queue: unknown[] = [...payloads];
  const visited = new Set<object>();
  while (queue.length > 0) {
    const current = queue.shift();
    if (typeof current === "string") {
      texts.push(current);
      for (const match of current.matchAll(HEX_FELT_PATTERN)) felts.push(BigInt(match[0]));
      continue;
    }
    if (!current || typeof current !== "object" || visited.has(current)) continue;
    visited.add(current);
    if (current instanceof Error) {
      queue.push(current.message);
      const cause = (current as Error & { cause?: unknown }).cause;
      if (cause !== undefined) queue.push(cause);
    }
    for (const value of Object.values(current as Record<string, unknown>)) {
      if (value !== undefined && value !== null) queue.push(value);
    }
  }
  return { texts, felts };
}

function decodeByteArrayAt(felts: readonly bigint[], start: number): string | null {
  const wordCount = felts[start]!;
  if (wordCount < 0n || wordCount > MAX_BYTE_ARRAY_WORDS) return null;
  const count = Number(wordCount);
  const pendingLenIndex = start + count + 2;
  if (pendingLenIndex >= felts.length) return null;
  const pendingLen = felts[pendingLenIndex]!;
  if (pendingLen < 0n || pendingLen >= 31n) return null;
  const data = felts.slice(start + 1, start + 1 + count);
  const pending = felts[start + 1 + count]!;
  if (data.some((word) => word < 0n || word >= 1n << 248n)) return null;
  if (pending < 0n || pending >= 1n << (8n * pendingLen)) return null;
  if (count === 0 && pendingLen === 0n) return null;
  try {
    const decoded = byteArray.stringFromByteArray({
      data: data.map((word) => `0x${word.toString(16)}`),
      pending_word: `0x${pending.toString(16)}`,
      pending_word_len: Number(pendingLen),
    });
    return decoded.length > 0 ? decoded : null;
  } catch {
    return null;
  }
}

/** RPC nodes return Cairo contract refusals as text or a felt in a serialized ByteArray. */
export function isContractRevert(error: unknown, reason: string): boolean {
  if (!reason) return false;
  const payloads = findContractRevertPayloads(error);
  if (payloads.length === 0) return false;
  const { texts, felts } = collectRevertDetail(payloads);
  const needle = reason.toLowerCase();
  if (texts.some((text) => text.toLowerCase().includes(needle))) return true;
  if (reason.length <= 31 && felts.includes(BigInt(shortString.encodeShortString(reason)))) return true;
  for (let start = 0; start < felts.length; start += 1) {
    const decoded = decodeByteArrayAt(felts, start);
    if (decoded?.toLowerCase().includes(needle)) return true;
  }
  return false;
}

/** Starknet's CONTRACT_NOT_FOUND, here or in a wrapped cause. */
const isContractMissing = (error: unknown): boolean =>
  typeof error === "object" &&
  error !== null &&
  ((error as { code?: number }).code === 20 || isContractMissing((error as { cause?: unknown }).cause));

/**
 * The one node read a deployment-block check makes. The relay (Starknet 9) and setup (Starknet 8) both pass their own
 * provider, so the check names only this method, not either client's class.
 */
export interface ClassHashReader {
  getClassHashAt(address: string, block: number | "pre_confirmed"): Promise<string>;
}

export async function isDeployedAt(
  provider: ClassHashReader,
  address: string,
  block: number | "pre_confirmed",
): Promise<boolean> {
  try {
    await provider.getClassHashAt(address, block);
    return true;
  } catch (error) {
    if (isContractMissing(error)) return false;
    throw error;
  }
}

/** Whether a contract first exists at this block: present there and absent one block before. */
export async function isDeploymentBlock(provider: ClassHashReader, address: string, block: number): Promise<boolean> {
  return (
    block > 0 && (await isDeployedAt(provider, address, block)) && !(await isDeployedAt(provider, address, block - 1))
  );
}
