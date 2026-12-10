import { appendFileSync, existsSync } from "node:fs";

const [rpcUrl, minutesArg, out] = process.argv.slice(2);
if (!rpcUrl || !minutesArg || !out)
  throw new Error("usage: bun record-preconfirmed.ts <rpc-url> <minutes> <out.jsonl>");
if (existsSync(out)) throw new Error(`${out} exists; a recording is one unbroken run`);

const CLOCK_MS = 500;
const SUBSCRIPTIONS = [
  { id: 1, method: "starknet_subscribeNewHeads", params: {} },
  { id: 3, method: "starknet_subscribeNewTransactionReceipts", params: { finality_status: ["PRE_CONFIRMED"] } },
  { id: 4, method: "starknet_subscribeNewTransactions", params: { finality_status: ["PRE_CONFIRMED"] } },
];

const started = performance.now();
const heads: number[] = [];
let reads = Promise.resolve();

function write(kind: string, value: unknown): void {
  appendFileSync(out, `${JSON.stringify({ at: Math.round(performance.now() - started), kind, value })}\n`);
}

async function rpc<Result>(method: string, params: unknown): Promise<Result> {
  const response = await fetch(rpcUrl!, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(10_000),
  });
  const body = (await response.json()) as { result?: Result; error?: { message: string } };
  if (body.error) throw new Error(`${method}: ${body.error.message}`);
  return body.result as Result;
}

function websocketUrl(url: string): string {
  const parsed = new URL(url);
  parsed.protocol = parsed.protocol === "https:" ? "wss:" : "ws:";
  return parsed.toString();
}

function read(kind: string, method: string, params: unknown): void {
  reads = reads
    .then(async () => write(kind, await rpc(method, params)))
    .catch((error: Error) => write("read_failed", { kind, error: error.message }));
}

function readPreconfirmedBlock(): void {
  read("preconfirmed_block", "starknet_getBlockWithReceipts", ["pre_confirmed"]);
}

function acceptMessage(data: string): void {
  const message = JSON.parse(data) as { id?: number; method?: string; params?: { result?: { block_number?: number } } };
  write("ws", message);
  if (message.method !== "starknet_subscriptionNewHeads") return;
  heads.push(message.params!.result!.block_number!);
  readPreconfirmedBlock();
}

write("start", { rpcUrl, unixMs: Date.now() });
const socket = new WebSocket(websocketUrl(rpcUrl));
socket.onopen = () => {
  for (const { id, method, params } of SUBSCRIPTIONS)
    socket.send(JSON.stringify({ id, jsonrpc: "2.0", method, params }));
  readPreconfirmedBlock();
};
socket.onmessage = (message) => acceptMessage(String(message.data));
socket.onclose = (event) => {
  write("closed", { code: event.code, reason: event.reason });
  process.exit(1);
};

const clock = setInterval(
  () => read("preconfirmed_header", "starknet_getBlockWithTxHashes", ["pre_confirmed"]),
  CLOCK_MS,
);

await Bun.sleep(Number(minutesArg) * 60_000);
clearInterval(clock);
socket.onclose = null;
socket.close();
await reads;
write("end", { unixMs: Date.now(), firstHead: heads[0], lastHead: heads.at(-1), heads: heads.length });
console.log(JSON.stringify({ firstHead: heads[0], lastHead: heads.at(-1), heads: heads.length }));
