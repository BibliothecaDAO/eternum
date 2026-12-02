import { SOLANA_MEMO_PROGRAM_IDS, SOLANA_NATIVE_TOKEN } from "@realms-world/chain";

import { PRICE_MAX_AGE_SECONDS } from "./shop-quote";

const SOLANA_MEMO_PROGRAMS = new Set<string>(SOLANA_MEMO_PROGRAM_IDS);
const PYTH_RECEIVER_PROGRAM = "rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ";
const PYTH_SOL_USD_FEED_ID = "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";
const PYTH_PRICE_OFFSET = 8 + 32;
const LAMPORTS_PER_SOL = 10n ** 9n;

export interface SolUsdPrice {
  price: bigint;
  exponent: number;
}

export interface SolanaTokenBalance {
  accountIndex: number;
  mint: string;
  owner?: string;
  uiTokenAmount?: { amount?: string };
}

export interface SolanaInstruction {
  program?: string;
  programId?: string;
  parsed?: unknown;
}

export interface SolanaTransactionResult {
  blockTime?: number | null;
  meta?: {
    err?: unknown;
    preBalances?: readonly number[];
    postBalances?: readonly number[];
    preTokenBalances?: readonly SolanaTokenBalance[];
    postTokenBalances?: readonly SolanaTokenBalance[];
    innerInstructions?: readonly { instructions?: readonly SolanaInstruction[] }[];
  } | null;
  transaction?: {
    message?: {
      accountKeys?: readonly (string | { pubkey: string; signer?: boolean })[];
      instructions?: readonly SolanaInstruction[];
    };
  };
}

export type SolanaTransferVerification =
  | { status: "pending" }
  | { status: "confirming" }
  | { status: "reverted" }
  | { status: "unmatched" }
  | { status: "unrelated" }
  | { status: "confirmed"; payer: string; paidUnits: bigint; timestamp: number };

export const normalizeSolanaSignature = (value: unknown): string | null =>
  typeof value === "string" && /^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(value) ? value : null;

export function verifySolanaTransaction(
  tx: SolanaTransactionResult,
  expected: { token: string; treasury: string; quoteId: string },
): SolanaTransferVerification {
  if (!tx.meta) return { status: "pending" };
  if (tx.meta.err !== null && tx.meta.err !== undefined) return { status: "reverted" };
  const unpaid: SolanaTransferVerification = {
    status: namesTreasury(tx, expected.treasury) ? "unmatched" : "unrelated",
  };
  if (!hasMatchingMemo(tx, expected.quoteId)) return unpaid;
  const accountKeys = tx.transaction?.message?.accountKeys ?? [];
  const { received, payer } =
    expected.token === SOLANA_NATIVE_TOKEN
      ? computeLamportDelta(tx.meta.preBalances ?? [], tx.meta.postBalances ?? [], accountKeys, expected.treasury)
      : computeUsdcDelta(
          tx.meta.preTokenBalances ?? [],
          tx.meta.postTokenBalances ?? [],
          expected.token,
          expected.treasury,
        );
  if (received <= 0n) return unpaid;
  const resolvedPayer = payer ?? firstSigner(accountKeys);
  if (!resolvedPayer) return unpaid;
  if (typeof tx.blockTime !== "number" || !Number.isSafeInteger(tx.blockTime)) {
    throw new Error("solana_rpc_block_time_missing");
  }
  return { status: "confirmed", payer: resolvedPayer, paidUnits: received, timestamp: tx.blockTime };
}

export const lamportsFor = (cents: number, sol: SolUsdPrice): bigint => {
  const scale = 10n ** BigInt(Math.abs(sol.exponent));
  const numerator = BigInt(cents) * LAMPORTS_PER_SOL * (sol.exponent < 0 ? scale : 1n);
  const denominator = 100n * sol.price * (sol.exponent < 0 ? 1n : scale);
  return (numerator + denominator - 1n) / denominator;
};

export async function readSolUsd(options: {
  rpcUrl: string;
  feed: string;
  now: number;
  fetchImpl?: typeof fetch;
}): Promise<SolUsdPrice> {
  const account = await solanaRpcCall<{ value?: { owner?: string; data?: readonly unknown[] } | null }>(
    options.rpcUrl,
    "getAccountInfo",
    [options.feed, { encoding: "base64", commitment: "confirmed" }],
    options.fetchImpl,
  );
  const encoded = account?.value?.data?.[0];
  if (account?.value?.owner !== PYTH_RECEIVER_PROGRAM || typeof encoded !== "string") {
    throw new Error("sol_usd_feed_not_pyth");
  }
  const data = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
  const feedAt = PYTH_PRICE_OFFSET + (data[PYTH_PRICE_OFFSET] === 0 ? 2 : 1);
  if (data.length < feedAt + 32 + 28) throw new Error("sol_usd_feed_short");
  const view = new DataView(data.buffer);
  const feedId = [...data.subarray(feedAt, feedAt + 32)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  const price = view.getBigInt64(feedAt + 32, true);
  const exponent = view.getInt32(feedAt + 48, true);
  const publishedAt = Number(view.getBigInt64(feedAt + 52, true));
  if (feedId !== PYTH_SOL_USD_FEED_ID) throw new Error("sol_usd_feed_wrong_feed");
  if (price <= 0n) throw new Error("sol_usd_feed_no_price");
  if (options.now - publishedAt > PRICE_MAX_AGE_SECONDS) throw new Error("sol_usd_feed_stale");
  return { price, exponent };
}

export async function readSolanaRecentBlockhash(rpcUrl: string, fetchImpl?: typeof fetch): Promise<string> {
  const result = await solanaRpcCall<{ value?: { blockhash?: unknown } }>(
    rpcUrl,
    "getLatestBlockhash",
    [{ commitment: "confirmed" }],
    fetchImpl,
  );
  const blockhash = result?.value?.blockhash;
  if (typeof blockhash !== "string" || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(blockhash)) {
    throw new Error("solana_rpc_blockhash_missing");
  }
  return blockhash;
}

export async function readSolanaTransfer(options: {
  rpcUrl: string;
  token: string;
  treasury: string;
  quoteId: string;
  signature: string;
  fetchImpl?: typeof fetch;
}): Promise<SolanaTransferVerification> {
  const tx = await solanaRpcCall<SolanaTransactionResult | null>(
    options.rpcUrl,
    "getTransaction",
    [options.signature, { encoding: "jsonParsed", commitment: "confirmed", maxSupportedTransactionVersion: 0 }],
    options.fetchImpl,
  );
  if (!tx) {
    const statuses = await solanaRpcCall<{
      value?: readonly ({ err?: unknown; confirmationStatus?: string | null } | null)[];
    }>(
      options.rpcUrl,
      "getSignatureStatuses",
      [[options.signature], { searchTransactionHistory: true }],
      options.fetchImpl,
    );
    const entry = statuses?.value?.[0] ?? null;
    if (!entry) return { status: "pending" };
    if (entry.err !== null && entry.err !== undefined) return { status: "reverted" };
    if (
      entry.confirmationStatus === "processed" ||
      entry.confirmationStatus === "confirmed" ||
      entry.confirmationStatus === "finalized"
    ) {
      return { status: "confirming" };
    }
    return { status: "pending" };
  }
  return verifySolanaTransaction(tx, {
    token: options.token,
    treasury: options.treasury,
    quoteId: options.quoteId,
  });
}

export async function readSolanaTreasuryPayments(options: {
  rpcUrl: string;
  usdc: string;
  treasury: string;
  since: number;
  fetchImpl?: typeof fetch;
}): Promise<string[]> {
  const tokenAccounts = await solanaRpcCall<{ value: readonly { pubkey: string }[] }>(
    options.rpcUrl,
    "getTokenAccountsByOwner",
    [options.treasury, { mint: options.usdc }, { encoding: "jsonParsed" }],
    options.fetchImpl,
  );
  const addresses = [options.treasury, ...tokenAccounts.value.map(({ pubkey }) => pubkey)];
  const signatures = await Promise.all(
    addresses.map((address) =>
      solanaRpcCall<readonly { signature: string; err?: unknown; blockTime?: number | null }[]>(
        options.rpcUrl,
        "getSignaturesForAddress",
        [address, { limit: 100 }],
        options.fetchImpl,
      ),
    ),
  );
  return [
    ...new Set(
      signatures
        .flat()
        .filter(({ err, blockTime }) => (err === null || err === undefined) && (blockTime ?? 0) >= options.since)
        .map(({ signature }) => signature),
    ),
  ];
}

export async function readSolanaQuoteNamer(options: {
  rpcUrl: string;
  signature: string;
  fetchImpl?: typeof fetch;
}): Promise<(quote: { token: string; treasury: string; quoteId: string }) => boolean> {
  const tx = await solanaRpcCall<SolanaTransactionResult | null>(
    options.rpcUrl,
    "getTransaction",
    [options.signature, { encoding: "jsonParsed", commitment: "confirmed", maxSupportedTransactionVersion: 0 }],
    options.fetchImpl,
  );
  return (quote) => {
    if (!tx) return false;
    try {
      return verifySolanaTransaction(tx, quote).status === "confirmed";
    } catch {
      return false;
    }
  };
}

async function solanaRpcCall<T>(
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
  if (response.status >= 300 && response.status < 400) throw new Error("solana_rpc_redirect_refused");
  if (!response.ok) throw new Error(`solana_rpc_http_${response.status}`);
  const body = (await response.json()) as { result?: T; error?: { code?: number; message?: string } };
  if (body.error) throw new Error(`solana_rpc_error_${body.error.code ?? "unknown"}`);
  if (body.result === undefined) throw new Error("solana_rpc_empty_result");
  return body.result;
}

const addressOf = (key: string | { pubkey: string }) => (typeof key === "string" ? key : key.pubkey);

const namesTreasury = (tx: SolanaTransactionResult, treasury: string) =>
  (tx.transaction?.message?.accountKeys ?? []).some((key) => addressOf(key) === treasury) ||
  [...(tx.meta?.preTokenBalances ?? []), ...(tx.meta?.postTokenBalances ?? [])].some(({ owner }) => owner === treasury);

function hasMatchingMemo(tx: SolanaTransactionResult, quoteId: string): boolean {
  const all: SolanaInstruction[] = [
    ...(tx.transaction?.message?.instructions ?? []),
    ...(tx.meta?.innerInstructions ?? []).flatMap((group) => group.instructions ?? []),
  ];
  for (const instruction of all) {
    const isMemo =
      instruction.program === "spl-memo" ||
      (typeof instruction.programId === "string" && SOLANA_MEMO_PROGRAMS.has(instruction.programId));
    if (!isMemo) continue;
    if (typeof instruction.parsed === "string" && instruction.parsed.trim() === quoteId) return true;
  }
  return false;
}

function computeUsdcDelta(
  pre: readonly SolanaTokenBalance[],
  post: readonly SolanaTokenBalance[],
  usdcMint: string,
  treasuryOwner: string,
): { received: bigint; payer: string | null } {
  const preByIndex = new Map<number, { owner: string | undefined; amount: bigint }>();
  for (const entry of pre) {
    if (entry.mint !== usdcMint) continue;
    preByIndex.set(entry.accountIndex, { owner: entry.owner, amount: parseAmount(entry.uiTokenAmount?.amount) });
  }
  const postByIndex = new Map<number, { owner: string | undefined; amount: bigint }>();
  for (const entry of post) {
    if (entry.mint !== usdcMint) continue;
    postByIndex.set(entry.accountIndex, { owner: entry.owner, amount: parseAmount(entry.uiTokenAmount?.amount) });
  }
  const indices = new Set([...preByIndex.keys(), ...postByIndex.keys()]);
  let received = 0n;
  let payer: string | null = null;
  for (const index of indices) {
    const before = preByIndex.get(index);
    const after = postByIndex.get(index);
    const owner = after?.owner ?? before?.owner;
    const delta = (after?.amount ?? 0n) - (before?.amount ?? 0n);
    if (owner === treasuryOwner && delta > 0n) received += delta;
    if (owner && owner !== treasuryOwner && delta < 0n && !payer) payer = owner;
  }
  return { received, payer };
}

function computeLamportDelta(
  pre: readonly number[],
  post: readonly number[],
  accountKeys: readonly (string | { pubkey: string; signer?: boolean })[],
  treasury: string,
): { received: bigint; payer: string | null } {
  const index = accountKeys.findIndex((key) => addressOf(key) === treasury);
  if (index < 0 || pre[index] === undefined || post[index] === undefined) return { received: 0n, payer: null };
  return { received: BigInt(post[index]!) - BigInt(pre[index]!), payer: null };
}

const parseAmount = (value: string | undefined): bigint => (value && /^\d+$/.test(value) ? BigInt(value) : 0n);

const firstSigner = (keys: readonly (string | { pubkey: string; signer?: boolean })[]): string | null => {
  for (const key of keys) {
    if (typeof key === "string") return key;
    if (key.signer) return key.pubkey;
  }
  const first = keys[0];
  return typeof first === "string" ? first : (first?.pubkey ?? null);
};
