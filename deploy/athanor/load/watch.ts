import { readHerald, type Shard } from "@bibliothecadao/eternum/shard";
import { RpcProvider } from "starknet";

const POLL_MS = 250;
const DEEP_POLL_MS = 1_000;
const READS_AT_ONCE = 8;
const BLOCKS_WEIGHED = 20;

export interface Block {
  number: number;
  timestamp: number;
  transactions: number;
  l2Gas?: number;
  atNode?: number;
  atHerald?: number;
}

export interface DeepReading {
  at: number;
  ticksBehind: number;
  guards: number;
}

export interface Watched {
  blocks: Block[];
  nodeMemoryBytes: number[];
  unreadable: { at: number; source: string }[];
  deep: DeepReading[];
}

export function watchChain(shard: Shard, gameId: number, deepTickSeconds?: number) {
  const provider = new RpcProvider({ nodeUrl: shard.rpcUrl });
  const stopped = new AbortController();
  const atNode = new Map<number, number>();
  const atHerald = new Map<number, number>();
  const watched: Watched = { blocks: [], nodeMemoryBytes: [], unreadable: [], deep: [] };
  const repeat = async (source: string, everyMs: number, read: () => Promise<void>) => {
    while (!stopped.signal.aborted) {
      const at = Date.now();
      await read().catch(() => watched.unreadable.push({ at, source }));
      await Bun.sleep(Math.max(0, at + everyMs - Date.now()));
    }
  };
  const loops = [
    repeat("node", POLL_MS, async () => markUpTo(atNode, await provider.getBlockNumber())),
    repeat("herald", POLL_MS, async () => {
      const health = (await readHerald(shard.url, "health", {})) as {
        confirmed_block: number;
        node?: { memory_bytes: number | null };
      };
      markUpTo(atHerald, health.confirmed_block);
      if (health.node?.memory_bytes) watched.nodeMemoryBytes.push(health.node.memory_bytes);
    }),
    ...(deepTickSeconds
      ? [
          repeat("deep", DEEP_POLL_MS, async () => {
            watched.deep.push(await readDeep(shard, gameId, deepTickSeconds));
          }),
        ]
      : []),
  ];
  return async (): Promise<Watched> => {
    stopped.abort();
    await Promise.all(loops);
    const unread = (at: number) => () => {
      watched.unreadable.push({ at, source: "block" });
      return undefined;
    };
    const read = await inTurn([...atNode], ([number, at]) => readBlock(provider, number).catch(unread(at)));
    const blocks = read.filter((block) => block !== undefined);
    const busiest = blocks.toSorted((left, right) => right.hashes.length - left.hashes.length).slice(0, BLOCKS_WEIGHED);
    const weights = new Map<number, number>();
    for (const { number, hashes } of busiest) {
      const l2Gas = await readL2Gas(provider, hashes).catch(unread(atNode.get(number)!));
      if (l2Gas !== undefined) weights.set(number, l2Gas);
    }
    watched.blocks = blocks.map(({ number, timestamp, hashes }) => ({
      number,
      timestamp,
      transactions: hashes.length,
      l2Gas: weights.get(number),
      atNode: atNode.get(number),
      atHerald: atHerald.get(number),
    }));
    return watched;
  };
}

async function inTurn<Item, Result>(items: readonly Item[], read: (item: Item) => Promise<Result>): Promise<Result[]> {
  const results: Result[] = [];
  for (let from = 0; from < items.length; from += READS_AT_ONCE)
    results.push(...(await Promise.all(items.slice(from, from + READS_AT_ONCE).map(read))));
  return results;
}

function markUpTo(seen: Map<number, number>, head: number): void {
  const last = [...seen.keys()].at(-1) ?? head - 1;
  for (let block = last + 1; block <= head; block++) seen.set(block, Date.now());
}

async function readBlock(provider: RpcProvider, number: number) {
  const { timestamp, transactions: hashes } = await provider.getBlockWithTxHashes(number);
  return { number, timestamp, hashes };
}

async function readL2Gas(provider: RpcProvider, hashes: readonly string[]): Promise<number> {
  const receipts = await inTurn(hashes, (hash) => provider.getTransactionReceipt(hash));
  return receipts.reduce(
    (total, receipt) =>
      total + Number((receipt.value as { execution_resources: { l2_gas: number } }).execution_resources.l2_gas),
    0,
  );
}

async function readRows(shard: Shard, gameId: number, models: string[]) {
  const snapshot = await readHerald(shard.url, "snapshot", { id: gameId, models });
  return (model: string) =>
    snapshot.models.find((entry) => entry.model === model)?.rows.map(({ value }) => value) ?? [];
}

export async function deepTickSeconds(shard: Shard, gameId: number): Promise<number> {
  const rules = (await readRows(shard, gameId, ["SliceRules"]))("SliceRules")[0];
  const { armies_tick_in_seconds: seconds } = (rules?.tick_config ?? {}) as { armies_tick_in_seconds?: string };
  if (!seconds) throw new Error(`Game ${gameId} serves no armies tick`);
  return Number(seconds);
}

async function readDeep(shard: Shard, gameId: number, tickSeconds: number): Promise<DeepReading> {
  const rows = await readRows(shard, gameId, ["DeepTick", "GarrisonSlot"]);
  const at = Date.now();
  const paid = Number(rows("DeepTick")[0]?.paid_tick ?? 0);
  return {
    at,
    ticksBehind: paid === 0 ? 0 : Math.max(0, Math.floor(at / 1_000 / tickSeconds) - paid),
    guards: rows("GarrisonSlot").length,
  };
}
