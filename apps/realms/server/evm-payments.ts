import { assertAllowedEvmPaymentChain, type AllowedEvmPaymentChainId } from "@realms-world/chain";

const ERC20_TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
export const EVM_MIN_CONFIRMATIONS = 2;

export interface EvmLog {
  address: string;
  topics: readonly string[];
  data: string;
  transactionHash?: string;
}

interface EvmTransaction {
  from?: string;
  to?: string | null;
  input?: string;
}

export interface EvmReceipt {
  status?: string;
  blockNumber?: string;
  logs?: readonly EvmLog[];
}

export type EvmTransferVerification =
  | { status: "pending" }
  | { status: "confirming"; quoteMatched?: boolean; confirmations?: number }
  | { status: "reverted" }
  | { status: "unmatched" }
  | { status: "unrelated" }
  | { status: "unquoted"; payer: string; paidUnits: bigint; timestamp: number }
  | { status: "confirmed"; payer: string; paidUnits: bigint; timestamp: number };

export const normalizeEvmTxHash = (value: unknown): string | null =>
  typeof value === "string" && /^0x[0-9a-fA-F]{64}$/.test(value) ? value.toLowerCase() : null;

export const evmQuoteCalldataSuffix = (quoteId: string): string => {
  const hex = quoteId.replaceAll("-", "").toLowerCase();
  if (!/^[0-9a-f]{32}$/.test(hex)) {
    throw new Error("evm_quote_id_invalid");
  }
  return hex;
};

export function hasMatchingEvmQuoteSuffix(input: string | undefined, quoteId: string): boolean {
  if (typeof input !== "string" || !/^0x[0-9a-fA-F]+$/.test(input)) return false;
  const hex = input.slice(2).toLowerCase();
  if (hex.length < 8 + 128 + 32 || hex.length % 2 !== 0) return false;
  const suffix = evmQuoteCalldataSuffix(quoteId);
  let at = hex.indexOf(suffix);
  while (at !== -1) {
    if (at % 2 === 0 && at >= 8 + 128) return true;
    at = hex.indexOf(suffix, at + 1);
  }
  return false;
}

export function decodeEvmTokenTransfers(
  logs: readonly EvmLog[],
  expected: { token: string; treasury: string },
): { payer: string; paidUnits: bigint } | null {
  const token = expected.token.toLowerCase();
  const treasury = expected.treasury.toLowerCase();
  let paidUnits = 0n;
  let payer: string | null = null;
  for (const log of logs) {
    if (log.address.toLowerCase() !== token) continue;
    if (log.topics.length < 3 || log.topics[0]!.toLowerCase() !== ERC20_TRANSFER_TOPIC) continue;
    const from = decodeTopicAddress(log.topics[1]!);
    const to = decodeTopicAddress(log.topics[2]!);
    if (!from || !to || to !== treasury) continue;
    const amount = parseHexBigInt(log.data);
    if (amount === null || amount <= 0n) continue;
    paidUnits += amount;
    if (!payer) payer = from;
  }
  return payer && paidUnits > 0n ? { payer, paidUnits } : null;
}

export async function readEvmTransfer(options: {
  rpcUrl: string;
  chainId: number;
  expectedChainId: AllowedEvmPaymentChainId;
  token: string;
  treasury: string;
  quoteId: string;
  quotedUnits: bigint;
  txHash: string;
  fetchImpl?: typeof fetch;
}): Promise<EvmTransferVerification> {
  assertAllowedEvmPaymentChain(options.chainId, options.expectedChainId);
  const call = <T>(method: string, params: readonly unknown[]) =>
    evmRpcCall<T>(options.rpcUrl, method, params, options.fetchImpl);
  const rpcChainHex = await call<string>("eth_chainId", []);
  if (parseHexNumber(rpcChainHex) !== options.expectedChainId) {
    throw new Error(`evm_rpc_chain_mismatch: expected ${options.expectedChainId}`);
  }
  const receipt = await call<EvmReceipt | null>("eth_getTransactionReceipt", [options.txHash]);
  if (!receipt || !receipt.blockNumber) return { status: "pending" };
  if (receipt.status === "0x0") return { status: "reverted" };
  if (receipt.status !== "0x1") return { status: "pending" };
  const receiptBlock = parseHexNumber(receipt.blockNumber);
  const latestBlock = parseHexNumber(await call<string>("eth_blockNumber", []));
  if (receiptBlock === null || latestBlock === null) throw new Error("evm_rpc_invalid_block_number");
  const tx = await call<EvmTransaction | null>("eth_getTransactionByHash", [options.txHash]);
  const quoted = hasMatchingEvmQuoteSuffix(tx?.input, options.quoteId);
  const confirmations = latestBlock - receiptBlock + 1;
  if (confirmations < EVM_MIN_CONFIRMATIONS) return { status: "confirming", quoteMatched: quoted, confirmations };
  const transfer = decodeEvmTokenTransfers(receipt.logs ?? [], { token: options.token, treasury: options.treasury });
  if (!transfer) return { status: namesTreasury(tx, receipt, options.treasury) ? "unmatched" : "unrelated" };
  const block = await call<{ timestamp?: string } | null>("eth_getBlockByNumber", [receipt.blockNumber, false]);
  const timestamp = parseHexNumber(block?.timestamp);
  if (timestamp === null) throw new Error("evm_rpc_block_missing");
  return { status: quoted ? "confirmed" : "unquoted", payer: transfer.payer, paidUnits: transfer.paidUnits, timestamp };
}

export async function isEvmTransactionClaimable(options: {
  rpcUrl: string;
  quoteId: string;
  txHash: string;
  fetchImpl?: typeof fetch;
}): Promise<boolean> {
  const tx = await evmRpcCall<(EvmTransaction & { blockNumber?: string | null }) | null>(
    options.rpcUrl,
    "eth_getTransactionByHash",
    [options.txHash],
    options.fetchImpl,
  );
  return tx !== null && (hasMatchingEvmQuoteSuffix(tx.input, options.quoteId) || Boolean(tx.blockNumber));
}

export async function readEvmQuoteNamer(options: {
  rpcUrl: string;
  txHash: string;
  fetchImpl?: typeof fetch;
}): Promise<(quoteId: string) => boolean> {
  const tx = await evmRpcCall<EvmTransaction | null>(
    options.rpcUrl,
    "eth_getTransactionByHash",
    [options.txHash],
    options.fetchImpl,
  );
  return (quoteId) => tx !== null && hasMatchingEvmQuoteSuffix(tx.input, quoteId);
}

const ETHEREUM_BLOCK_SECONDS = 12;
const EVM_LOG_BLOCKS = 10;
const EVM_SCAN_BLOCKS = 60;

interface EvmTreasuryScan {
  payments: string[];
  through: number;
}

export async function readEvmTreasuryPayments(options: {
  rpcUrl: string;
  tokens: readonly { address: string }[];
  treasury: string;
  seconds: number;
  after: number | null;
  fetchImpl?: typeof fetch;
}): Promise<EvmTreasuryScan> {
  const head = await finalizedBlockOf(options);
  const oldest = Math.max(0, head - Math.ceil(options.seconds / ETHEREUM_BLOCK_SECONDS));
  const from = options.after === null ? oldest : Math.max(options.after + 1, oldest);
  const through = Math.min(head, from + EVM_SCAN_BLOCKS - 1);
  const logs: EvmLog[] = [];
  for (let start = from; start <= through; start += EVM_LOG_BLOCKS)
    logs.push(...(await readTreasuryLogs(options, start, Math.min(through, start + EVM_LOG_BLOCKS - 1))));
  return {
    payments: [...new Set(logs.flatMap((log) => (log.transactionHash ? [log.transactionHash] : [])))],
    through: Math.max(through, options.after ?? through),
  };
}

const finalizedBlockOf = async (options: { rpcUrl: string; fetchImpl?: typeof fetch }): Promise<number> => {
  const block = await evmRpcCall<{ number?: string } | null>(
    options.rpcUrl,
    "eth_getBlockByNumber",
    ["finalized", false],
    options.fetchImpl,
  );
  const number = parseHexNumber(block?.number);
  if (number === null) throw new Error("evm_rpc_finalized_block_missing");
  return number;
};

const readTreasuryLogs = async (
  options: { rpcUrl: string; tokens: readonly { address: string }[]; treasury: string; fetchImpl?: typeof fetch },
  from: number,
  to: number,
): Promise<EvmLog[]> => {
  const range = { fromBlock: `0x${from.toString(16)}`, toBlock: `0x${to.toString(16)}` };
  const topicOf = (address: string) => `0x${address.slice(2).toLowerCase().padStart(64, "0")}`;
  const tokens = options.tokens.map(({ address }) => address);
  return evmRpcCall<EvmLog[]>(
    options.rpcUrl,
    "eth_getLogs",
    [{ ...range, address: tokens, topics: [ERC20_TRANSFER_TOPIC, null, topicOf(options.treasury)] }],
    options.fetchImpl,
  );
};

const namesTreasury = (tx: EvmTransaction | null, receipt: EvmReceipt, treasury: string) => {
  const address = treasury.slice(2).toLowerCase();
  const named = [tx?.to, tx?.input, ...(receipt.logs ?? []).flatMap(({ topics, data }) => [...topics, data])];
  return named.some((value) => value?.toLowerCase().includes(address));
};

async function evmRpcCall<T>(
  rpcUrl: string,
  method: string,
  params: readonly unknown[],
  fetchImpl: typeof fetch = fetch,
): Promise<T> {
  const response = await fetchImpl(rpcUrl, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (response.status >= 300 && response.status < 400) throw new Error("evm_rpc_redirect_refused");
  if (!response.ok) throw new Error(`evm_rpc_http_${response.status}`);
  const body = (await response.json()) as { result?: T; error?: { code?: number; message?: string } };
  if (body.error) throw new Error(`evm_rpc_error_${body.error.code ?? "unknown"}`);
  if (body.result === undefined) throw new Error("evm_rpc_empty_result");
  return body.result;
}

const decodeTopicAddress = (topic: string): string | null =>
  /^0x[0-9a-fA-F]{64}$/.test(topic) ? `0x${topic.slice(26).toLowerCase()}` : null;

const parseHexNumber = (value: unknown): number | null => {
  if (typeof value !== "string" || !/^0x[0-9a-fA-F]+$/.test(value)) return null;
  const parsed = Number.parseInt(value, 16);
  return Number.isSafeInteger(parsed) ? parsed : null;
};

const parseHexBigInt = (value: unknown): bigint | null => {
  if (typeof value !== "string" || !/^0x[0-9a-fA-F]+$/.test(value)) return null;
  return BigInt(value);
};
