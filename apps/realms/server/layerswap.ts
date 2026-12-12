import {
  jsonRpcBatch,
  LAYERSWAP_DESTINATION,
  LAYERSWAP_SOURCES,
  type LayerswapRoute,
  type LayerswapSource,
  type LayerswapWalletFamily,
} from "@realms-world/chain";

import { messageOf } from "./error-message";
import type { EvmNodeUrlOf } from "./evm-nodes";

const LAYERSWAP_API = "https://api.layerswap.io/api/v2";
const USDC_DECIMALS = 6;

export interface LayerswapRail {
  apiKey: string;
  receiver: string;
  webhookSecret: string | null;
  evmNodeUrlOf: EvmNodeUrlOf;
}

export interface LayerswapSwap {
  id: string;
  minReceiveUnits: bigint;
  depositActions: readonly unknown[];
}

export class LayerswapRefusal extends Error {
  constructor(readonly code: string) {
    super(`layerswap_refused: ${code}`);
  }
}

interface LayerswapAnswer<T> {
  error: { code?: string } | null;
  data: T | null;
}

interface SwapData {
  quote: { min_receive_amount: number };
  swap: { id: string };
  deposit_actions: readonly unknown[];
}

export interface SwapOrder {
  source: LayerswapSource;
  amount: number;
  gasless: boolean;
  sourceAddress: string;
}

export async function createLayerswapSwap(
  rail: LayerswapRail,
  order: SwapOrder,
  fetchImpl: typeof fetch = fetch,
): Promise<LayerswapSwap> {
  const data = await layerswapCall<SwapData>(rail, "/swaps", fetchImpl, {
    method: "POST",
    body: JSON.stringify({
      ...routeOf(order.source),
      destination_address: rail.receiver,
      amount: order.amount,
      source_address: order.sourceAddress,
      refund_address: order.sourceAddress,
      use_gasless: order.gasless,
    }),
  });
  return {
    id: data.swap.id,
    minReceiveUnits: usdcUnitsOf(data.quote.min_receive_amount),
    depositActions: data.deposit_actions,
  };
}

export interface SourceChoice {
  source: LayerswapSource;
  amount: number;
  gasless: boolean;
}

interface PayableSource extends SourceChoice {
  source: LayerswapRoute;
  held: bigint;
  decimals: number;
}

export type SourceRead = PayableSource | null | "unread";

interface NetworkToken {
  symbol: string;
  contract: string | null;
  decimals: number;
  price_in_usd: number;
  precision: number;
  supports_gasless_deposit: boolean;
}

interface Network {
  name: string;
  node_url: string;
  tokens: readonly NetworkToken[];
}

export interface PayingWallet {
  family: LayerswapWalletFamily;
  address: string;
  cents: number;
}

export async function readLayerswapSources(
  rail: LayerswapRail,
  wallet: PayingWallet,
  sources: readonly LayerswapRoute[],
  fetchImpl: typeof fetch = fetch,
): Promise<SourceRead[]> {
  const networks = await layerswapCall<readonly Network[]>(rail, "/networks", fetchImpl, { method: "GET" });
  const listed = sources.map((source) => listedTokenOf(networks, source));
  const held = walletByNetwork(
    rail,
    listed.filter((token) => token !== null),
    wallet.address,
    fetchImpl,
  );
  return Promise.all(listed.map((token) => token && payableSourceOf(token, wallet.cents, held.get(token.network)!)));
}

interface ListedToken {
  source: LayerswapRoute;
  network: Network;
  token: NetworkToken;
}

const listedTokenOf = (networks: readonly Network[], source: LayerswapRoute): ListedToken | null => {
  const network = networks.find((listed) => listed.name === source.network);
  const token = network?.tokens.find((listed) => listed.symbol === source.token);
  return network && token ? { source, network, token } : null;
};

const walletByNetwork = (
  rail: LayerswapRail,
  listed: readonly ListedToken[],
  address: string,
  fetchImpl: typeof fetch,
): Map<Network, Promise<WalletAtNode>> => {
  const wallets = new Map<Network, Promise<WalletAtNode>>();
  for (const { source, network } of listed) {
    if (wallets.has(network)) continue;
    const contracts = listed.flatMap((on) => (on.network === network && on.token.contract ? [on.token.contract] : []));
    wallets.set(
      network,
      source.family === "evm"
        ? readEvmWallet(rail.evmNodeUrlOf(source.network), address, contracts, fetchImpl)
        : readSolanaWallet(network.node_url, address, contracts, fetchImpl),
    );
  }
  return wallets;
};

async function payableSourceOf(
  { source, token }: ListedToken,
  cents: number,
  reading: Promise<WalletAtNode>,
): Promise<SourceRead> {
  const amount = sourceAmountOf(token, cents);
  const coin = { contract: token.contract, gasless: token.supports_gasless_deposit };
  try {
    const held = heldIfCovers(await reading, coin, baseUnitsOf(amount, token.decimals));
    return held === null ? null : { source, amount, gasless: coin.gasless, held, decimals: token.decimals };
  } catch (error) {
    console.warn("[shop] a wallet balance could not be read", source.network, source.token, messageOf(error));
    return "unread";
  }
}

interface WalletAtNode {
  readonly heldOf: (contract: string | null) => bigint;
  readonly depositFee: () => bigint;
}

const DEPOSIT_GAS = 100_000n;
const SOLANA_FEE_RESERVE_LAMPORTS = 1_000_000n;

export function heldIfCovers(
  wallet: WalletAtNode,
  coin: { contract: string | null; gasless: boolean },
  spent: bigint,
): bigint | null {
  const held = wallet.heldOf(coin.contract);
  if (held < spent) return null;
  if (coin.gasless) return held;
  const nativeLeft = coin.contract === null ? held - spent : wallet.heldOf(null);
  return nativeLeft >= wallet.depositFee() ? held : null;
}

export async function readEvmWallet(
  nodeUrl: string,
  address: string,
  contracts: readonly string[],
  fetchImpl: typeof fetch,
): Promise<WalletAtNode> {
  const data = `${ERC20_BALANCE_OF}${address.slice(2).toLowerCase().padStart(64, "0")}`;
  const [gasPrice, native, ...tokens] = await jsonRpcBatch(
    nodeUrl,
    [
      { method: "eth_gasPrice", params: [] },
      { method: "eth_getBalance", params: [address, "latest"] },
      ...contracts.map((to) => ({ method: "eth_call", params: [{ to, data }, "latest"] })),
    ],
    fetchImpl,
  );
  return {
    heldOf: (contract) => quantityOf((contract === null ? native : tokens[contracts.indexOf(contract)])!()),
    depositFee: () => 2n * quantityOf(gasPrice!()) * DEPOSIT_GAS,
  };
}

async function readSolanaWallet(
  nodeUrl: string,
  owner: string,
  mints: readonly string[],
  fetchImpl: typeof fetch,
): Promise<WalletAtNode> {
  const [native, ...tokens] = await jsonRpcBatch(
    nodeUrl,
    [
      { method: "getBalance", params: [owner] },
      ...mints.map((mint) => ({
        method: "getTokenAccountsByOwner",
        params: [owner, { mint }, { encoding: "jsonParsed" }],
      })),
    ],
    fetchImpl,
  );
  return {
    heldOf: (mint) =>
      mint === null
        ? BigInt((native!() as { value: number }).value)
        : sumOfAccounts(tokens[mints.indexOf(mint)]!() as { value: readonly SolanaTokenAccount[] }),
    depositFee: () => SOLANA_FEE_RESERVE_LAMPORTS,
  };
}

const sumOfAccounts = ({ value }: { value: readonly SolanaTokenAccount[] }) =>
  value.reduce((sum, { account }) => sum + BigInt(account.data.parsed.info.tokenAmount.amount), 0n);

const sourceAmountOf = (token: NetworkToken, cents: number): number => {
  const dollars = cents / 100;
  if (token.symbol === LAYERSWAP_DESTINATION.token) return dollars;
  const scale = 10 ** token.precision;
  return Math.ceil((dollars / token.price_in_usd) * scale) / scale;
};

const baseUnitsOf = (amount: number, decimals: number): bigint => {
  const [whole, fraction = ""] = amount.toFixed(decimals).split(".");
  return BigInt(`${whole}${fraction}`);
};

const ERC20_BALANCE_OF = "0x70a08231";

const quantityOf = (value: unknown): bigint => {
  if (typeof value !== "string" || !/^0x[0-9a-fA-F]*$/.test(value)) throw new Error("rpc_returned_no_quantity");
  return value === "0x" ? 0n : BigInt(value);
};

interface SolanaTokenAccount {
  account: { data: { parsed: { info: { tokenAmount: { amount: string } } } } };
}

export async function authorizeLayerswapDeposit(
  rail: LayerswapRail,
  swapId: string,
  authorization: { signature: string; signer: string },
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  await layerswapAnswer<unknown>(rail, `/swaps/${encodeURIComponent(swapId)}/authorize`, fetchImpl, {
    method: "POST",
    body: JSON.stringify({ signature: authorization.signature, signer_address: authorization.signer }),
  });
}

export interface SwapProgress {
  state: "open" | "delivered" | "returned";
  outputHash: string | null;
  payer: string | null;
}

interface SwapTransaction {
  type: string;
  status: string;
  transaction_hash: string | null;
  from: string | null;
}

interface SwapReadData {
  swap: { status: string; transactions: readonly SwapTransaction[] };
}

const RETURNED_STATUSES = new Set(["failed", "expired", "refunded"]);

export async function readLayerswapSwap(
  rail: LayerswapRail,
  swapId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<SwapProgress> {
  const { swap } = await layerswapCall<SwapReadData>(
    rail,
    `/swaps/${encodeURIComponent(swapId)}?exclude_deposit_actions=true`,
    fetchImpl,
    { method: "GET" },
  );
  const transactionOf = (type: string) =>
    swap.transactions.find((transaction) => transaction.type === type && transaction.transaction_hash) ?? null;
  const output = swap.status === "completed" ? transactionOf("output") : null;
  return {
    state: output ? "delivered" : RETURNED_STATUSES.has(swap.status) ? "returned" : "open",
    outputHash: output?.transaction_hash ?? null,
    payer: transactionOf("input")?.from ?? null,
  };
}

export interface RouteCheck {
  network: string;
  token: string;
  refusal: string | null;
}

const ROUTE_CHECK_CENTS = 100;

export async function checkLayerswapRoutes(
  rail: Pick<LayerswapRail, "apiKey">,
  fetchImpl: typeof fetch = fetch,
): Promise<RouteCheck[]> {
  const networks = await layerswapCall<readonly Network[]>(rail, "/networks", fetchImpl, { method: "GET" });
  return Promise.all(LAYERSWAP_SOURCES.map((source) => routeCheckOf(rail, networks, source, fetchImpl)));
}

async function routeCheckOf(
  rail: Pick<LayerswapRail, "apiKey">,
  networks: readonly Network[],
  source: LayerswapSource,
  fetchImpl: typeof fetch,
): Promise<RouteCheck> {
  const checked = { network: source.network, token: source.token };
  const token = networks
    .find((listed) => listed.name === source.network)
    ?.tokens.find((listed) => listed.symbol === source.token);
  if (!token) return { ...checked, refusal: "token_not_listed" };
  const query = new URLSearchParams({ ...routeOf(source), amount: String(sourceAmountOf(token, ROUTE_CHECK_CENTS)) });
  try {
    await layerswapCall(rail, `/quote?${query}`, fetchImpl, { method: "GET" });
    return { ...checked, refusal: null };
  } catch (error) {
    if (error instanceof LayerswapRefusal) return { ...checked, refusal: error.code };
    throw error;
  }
}

const routeOf = (source: LayerswapSource) => ({
  source_network: source.network,
  source_token: source.token,
  destination_network: LAYERSWAP_DESTINATION.network,
  destination_token: LAYERSWAP_DESTINATION.token,
});

const usdcUnitsOf = (amount: number): bigint => {
  const [whole, fraction = ""] = amount.toFixed(USDC_DECIMALS + 1).split(".");
  return BigInt(`${whole}${fraction.slice(0, USDC_DECIMALS)}`);
};

async function layerswapCall<T>(
  rail: Pick<LayerswapRail, "apiKey">,
  path: string,
  fetchImpl: typeof fetch,
  init: { method: "GET" | "POST"; body?: string },
): Promise<T> {
  const answer = await layerswapAnswer<T>(rail, path, fetchImpl, init);
  if (!answer.data) throw new Error("layerswap_answered_no_data");
  return answer.data;
}

async function layerswapAnswer<T>(
  rail: Pick<LayerswapRail, "apiKey">,
  path: string,
  fetchImpl: typeof fetch,
  init: { method: "GET" | "POST"; body?: string },
): Promise<LayerswapAnswer<T>> {
  const response = await fetchImpl(`${LAYERSWAP_API}${path}`, {
    ...init,
    redirect: "manual",
    headers: { "content-type": "application/json", "X-LS-APIKEY": rail.apiKey },
  });
  if (response.status >= 300 && response.status < 400) throw new Error("layerswap_redirect_refused");
  const answer = (await response.json().catch(() => null)) as LayerswapAnswer<T> | null;
  if (response.status < 500 && answer?.error?.code) throw new LayerswapRefusal(answer.error.code);
  if (!response.ok || !answer) throw new Error(`layerswap_http_${response.status}`);
  return answer;
}
