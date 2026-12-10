import { appendFileSync, existsSync, readFileSync } from "node:fs";

const [rpcUrl, world, fromArg, toArg, out] = process.argv.slice(2);
if (!rpcUrl || !world || !fromArg || !toArg || !out)
  throw new Error("usage: bun record.ts <rpc-url> <world-address> <from-block> <to-block> <out.jsonl>");

const MIN_REQUEST_GAP_MS = 200;
const WINDOW_BLOCKS = 50;
const EVENT_CHUNK = 1000;
let lastRequestAt = 0;

interface RecordedEvent {
  block_number: number;
  transaction_hash: string;
  transaction_index: number;
  event_index: number;
  from_address: string;
  keys: string[];
  data: string[];
}

async function rpc<Result>(method: string, params: unknown): Promise<Result> {
  for (let attempt = 0; ; attempt++) {
    const wait = lastRequestAt + MIN_REQUEST_GAP_MS - Date.now();
    if (wait > 0) await Bun.sleep(wait);
    lastRequestAt = Date.now();
    try {
      const response = await fetch(rpcUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        signal: AbortSignal.timeout(20_000),
      });
      const body = (await response.json()) as { result?: Result; error?: { message: string } };
      if (body.error) throw new Error(`${method}: ${body.error.message}`);
      return body.result as Result;
    } catch (error) {
      if (attempt >= 5) throw error;
      await Bun.sleep(2_000 * (attempt + 1));
    }
  }
}

function resumeBlock(): number {
  const start = Number(fromArg);
  if (!existsSync(out)) return start;
  const lines = readFileSync(out, "utf8").trimEnd().split("\n").filter(Boolean);
  return lines.length ? JSON.parse(lines.at(-1)!).header.block_number + 1 : start;
}

async function waitForHead(block: number): Promise<void> {
  while ((await rpc<number>("starknet_blockNumber", [])) < block) await Bun.sleep(5_000);
}

async function windowEvents(from: number, to: number): Promise<RecordedEvent[]> {
  const events: RecordedEvent[] = [];
  let continuation: string | undefined;
  do {
    const page = await rpc<{ events: RecordedEvent[]; continuation_token?: string }>("starknet_getEvents", [
      {
        from_block: { block_number: from },
        to_block: { block_number: to },
        address: world,
        chunk_size: EVENT_CHUNK,
        ...(continuation ? { continuation_token: continuation } : {}),
      },
    ]);
    events.push(...page.events);
    continuation = page.continuation_token;
  } while (continuation);
  return events;
}

async function recordWindow(from: number, to: number): Promise<void> {
  const events = await windowEvents(from, to);
  for (let block = from; block <= to; block++) {
    const header = await rpc<{ block_number: number; transactions: string[] }>("starknet_getBlockWithTxHashes", [
      { block_number: block },
    ]);
    if (header.block_number !== block) throw new Error(`block ${block} answered as ${header.block_number}`);
    const own = events.filter((event) => event.block_number === block);
    for (const event of own)
      if (BigInt(header.transactions[event.transaction_index] ?? -1) !== BigInt(event.transaction_hash))
        throw new Error(`block ${block}: event of ${event.transaction_hash} is not at its transaction index`);
    appendFileSync(out, `${JSON.stringify({ header, events: own })}\n`);
  }
  console.log(JSON.stringify({ recorded: to, events: events.length }));
}

const target = Number(toArg);
for (let from = resumeBlock(); from <= target; from += WINDOW_BLOCKS) {
  const to = Math.min(from + WINDOW_BLOCKS - 1, target);
  await waitForHead(to);
  await recordWindow(from, to);
}
console.log(JSON.stringify({ done: target }));
