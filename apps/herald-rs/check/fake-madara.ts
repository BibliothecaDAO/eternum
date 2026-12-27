import { readFileSync } from "node:fs";

interface RecordedEvent {
  block_number: number;
  transaction_hash: string;
  transaction_index: number;
  event_index: number;
  from_address: string;
  keys: string[];
  data: string[];
}

interface RecordedTransaction {
  transaction_hash: string;
  status?: unknown;
  [field: string]: unknown;
}

export interface RecordedBlock {
  header: { block_number: number; block_hash: string; transactions: string[]; [field: string]: unknown };
  events: RecordedEvent[];
  transactions?: RecordedTransaction[];
}

interface PreconfirmedReceipt {
  transaction_hash: string;
  execution_status?: string;
  revert_reason?: string;
  events: { from_address: string; keys: string[]; data: string[] }[];
}

export interface PreconfirmedBlock {
  block_number: number;
  timestamp: number;
  transactions: { transaction: RecordedTransaction; receipt: PreconfirmedReceipt }[];
}

type BlockId = { block_number: number } | { block_hash: string } | "latest" | "pre_confirmed";

interface Subscriber {
  send(message: string): void;
  heads?: string;
  receipts?: string;
  transactions?: string;
}

interface RpcRequest {
  id: unknown;
  method: string;
  params?: Record<string, unknown> | unknown[];
}

export interface Notification {
  method: string;
  params: { result: unknown };
}

interface FakeMadara {
  url: string;
  head(): number;
  setHead(block: number): void;
  moveHeadUntold(block: number): void;
  tellHead(block: number): void;
  addBlock(block: RecordedBlock): void;
  setPreconfirmed(block: PreconfirmedBlock | undefined): void;
  onceOpenEventsAsked(run: () => Promise<void>): void;
  push(notification: Notification): void;
  requests(): Record<string, number>;
  stop(): void;
}

export function readRecording(paths: string[]): Map<number, RecordedBlock> {
  const blocks = new Map<number, RecordedBlock>();
  for (const path of paths)
    for (const line of readFileSync(path, "utf8").split("\n")) {
      if (!line) continue;
      const block = JSON.parse(line) as RecordedBlock;
      blocks.set(block.header.block_number, block);
    }
  return blocks;
}

export function startFakeMadara(input: {
  blocks: Map<number, RecordedBlock>;
  chainId: string;
  head: number;
  call?: (calldata: string[]) => string[] | Promise<string[]>;
}): FakeMadara {
  let head = input.head;
  const counts: Record<string, number> = {};
  const byHash = new Map([...input.blocks.values()].map((block) => [block.header.block_hash, block]));
  const transactions = new Map(
    [...input.blocks.values()].flatMap((block) =>
      (block.transactions ?? []).map((transaction) => [BigInt(transaction.transaction_hash), transaction] as const),
    ),
  );
  const transaction = (hash: string): RecordedTransaction => {
    const found = transactions.get(BigInt(hash));
    if (!found) throw { code: 29, message: "Transaction hash not found" };
    return found;
  };
  const subscribers = new Set<Subscriber>();
  let recorded: PreconfirmedBlock | undefined;
  let openEventsAsked: (() => Promise<void>) | undefined;
  const recordedReceipt = (hash: string) =>
    recorded?.transactions.find(({ receipt }) => BigInt(receipt.transaction_hash) === BigInt(hash));
  const recordedEvents = (address: bigint): RecordedEvent[] =>
    recorded!.transactions.flatMap(({ receipt }, transaction_index) =>
      receipt.events.flatMap((event, event_index) =>
        BigInt(event.from_address) === address
          ? [
              {
                ...event,
                block_number: recorded!.block_number,
                transaction_hash: receipt.transaction_hash,
                transaction_index,
                event_index,
              },
            ]
          : [],
      ),
    );
  const preconfirmed = (): RecordedBlock => {
    if (recorded?.block_number === head + 1)
      return {
        header: {
          block_number: recorded.block_number,
          block_hash: "",
          timestamp: recorded.timestamp,
          transactions: recorded.transactions.map(({ receipt }) => receipt.transaction_hash),
        },
        events: [],
      };
    const parent = input.blocks.get(head)!.header;
    return {
      header: {
        block_number: head + 1,
        block_hash: "",
        parent_hash: parent.block_hash,
        timestamp: parent.timestamp,
        status: "PRE_CONFIRMED",
        transactions: [],
      },
      events: [],
    };
  };
  const block = (id: BlockId): RecordedBlock => {
    if (id === "pre_confirmed" || (typeof id === "object" && "block_number" in id && id.block_number === head + 1))
      return preconfirmed();
    const found =
      id === "latest"
        ? input.blocks.get(head)
        : "block_number" in id
          ? id.block_number <= head
            ? input.blocks.get(id.block_number)
            : undefined
          : byHash.get(id.block_hash);
    if (!found || found.header.block_number > head) throw { code: 24, message: "Block not found" };
    return found;
  };
  const methods: Record<string, (params: any[]) => unknown> = {
    starknet_chainId: () => input.chainId,
    starknet_specVersion: () => "0.10.2",
    starknet_blockNumber: () => head,
    starknet_getBlockWithTxHashes: ([id]) => block(id).header,
    starknet_getEvents: async ([filter]) => {
      const from = block(filter.from_block).header.block_number;
      if (from === head + 1 && recorded?.block_number === from) {
        const run = openEventsAsked;
        openEventsAsked = undefined;
        await run?.();
      }
      const to = Math.min(block(filter.to_block).header.block_number, head);
      const address = BigInt(filter.address);
      const events: RecordedEvent[] =
        from === head + 1 && recorded?.block_number === from ? recordedEvents(address) : [];
      for (let number = from; number <= to; number++)
        for (const event of input.blocks.get(number)?.events ?? [])
          if (BigInt(event.from_address) === address) events.push(event);
      const offset = Number(filter.continuation_token ?? 0);
      const page = events.slice(offset, offset + filter.chunk_size);
      const next = offset + page.length;
      return next < events.length ? { events: page, continuation_token: String(next) } : { events: page };
    },
    starknet_call: ([request]) => {
      if (!input.call) throw { code: -32601, message: "Method not found" };
      return input.call(request.calldata);
    },
    starknet_getTransactionByHash: ([hash]) => {
      const pending = recordedReceipt(hash);
      if (pending && recorded!.block_number > head)
        return { ...pending.transaction, transaction_hash: pending.receipt.transaction_hash };
      const { status: _, ...found } = transaction(hash);
      return found;
    },
    starknet_getTransactionStatus: ([hash]) => {
      const pending = recordedReceipt(hash);
      if (pending && recorded!.block_number > head)
        return {
          finality_status: "PRE_CONFIRMED",
          execution_status: pending.receipt.execution_status,
          failure_reason: pending.receipt.revert_reason,
        };
      const { status } = transaction(hash);
      if (!status) throw { code: 29, message: "The recording holds no status for a transaction with world events" };
      return status;
    },
  };
  const notifyHead = (subscriber: Subscriber, number: number) => {
    const { transactions: _, ...header } = input.blocks.get(number)!.header;
    subscriber.send(
      JSON.stringify({
        jsonrpc: "2.0",
        method: "starknet_subscriptionNewHeads",
        params: { subscription_id: subscriber.heads, result: header },
      }),
    );
  };
  const subscriptions = new WeakMap<object, Subscriber>();
  const answer = async ({ id, method, params }: RpcRequest) => {
    counts[method] = (counts[method] ?? 0) + 1;
    const run = methods[method];
    if (!run) return { jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found" } };
    try {
      return { jsonrpc: "2.0", id, result: await run(Object.values(params ?? {})) };
    } catch (error) {
      return { jsonrpc: "2.0", id, error };
    }
  };
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    websocket: {
      open(socket) {
        const subscriber: Subscriber = { send: (message) => socket.send(message) };
        subscriptions.set(socket, subscriber);
        subscribers.add(subscriber);
      },
      message(socket, message) {
        const subscriber = subscriptions.get(socket)!;
        const body = JSON.parse(String(message)) as { id: number; method: string };
        counts[body.method] = (counts[body.method] ?? 0) + 1;
        const id = String(body.id);
        if (body.method === "starknet_subscribeNewHeads") subscriber.heads = id;
        if (body.method === "starknet_subscribeNewTransactionReceipts") subscriber.receipts = id;
        if (body.method === "starknet_subscribeNewTransactions") subscriber.transactions = id;
        socket.send(JSON.stringify({ jsonrpc: "2.0", id: body.id, result: id }));
      },
      close(socket) {
        const subscriber = subscriptions.get(socket);
        if (subscriber) subscribers.delete(subscriber);
      },
    },
    async fetch(request, server) {
      if (request.headers.get("upgrade") === "websocket") {
        if (server.upgrade(request)) return undefined;
        return new Response("upgrade failed", { status: 400 });
      }
      if (request.method !== "POST") return new Response("not found", { status: 404 });
      const body = (await request.json()) as RpcRequest | RpcRequest[];
      return Response.json(await (Array.isArray(body) ? Promise.all(body.map(answer)) : answer(body)));
    },
  });
  return {
    url: `http://127.0.0.1:${server.port}/`,
    head: () => head,
    setHead: (block) => {
      const previous = head;
      head = block;
      for (let number = previous + 1; number <= block; number++)
        for (const subscriber of subscribers) if (subscriber.heads) notifyHead(subscriber, number);
    },
    moveHeadUntold: (block) => {
      head = block;
    },
    tellHead: (block) => {
      for (const subscriber of subscribers) if (subscriber.heads) notifyHead(subscriber, block);
    },
    addBlock: (added) => {
      input.blocks.set(added.header.block_number, added);
      byHash.set(added.header.block_hash, added);
      for (const recorded of added.transactions ?? []) transactions.set(BigInt(recorded.transaction_hash), recorded);
    },
    setPreconfirmed: (block) => {
      recorded = block;
    },
    onceOpenEventsAsked: (run) => {
      openEventsAsked = run;
    },
    push: ({ method, params }) => {
      const receipts = method === "starknet_subscriptionNewTransactionReceipts";
      for (const subscriber of subscribers) {
        const subscription = receipts ? subscriber.receipts : subscriber.transactions;
        if (subscription)
          subscriber.send(
            JSON.stringify({ jsonrpc: "2.0", method, params: { ...params, subscription_id: subscription } }),
          );
      }
    },
    requests: () => ({ ...counts }),
    stop: () => server.stop(true),
  };
}
