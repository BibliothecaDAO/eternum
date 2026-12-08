import {
  LAYERSWAP_DESTINATION,
  LAYERSWAP_SOURCES,
  layerswapSourcesOf,
  type LayerswapSource,
  type LayerswapWalletFamily,
} from "@realms-world/chain";

const LAYERSWAP_API = "https://api.layerswap.io/api/v2";
const USDC_DECIMALS = 6;

export interface LayerswapRail {
  apiKey: string;
  receiver: string;
  webhookSecret: string | null;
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

export type SourcePick = { picked: SourceChoice } | { short: true } | { unread: true };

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

export async function pickLayerswapSource(
  rail: LayerswapRail,
  wallet: { family: LayerswapWalletFamily; address: string; cents: number },
  fetchImpl: typeof fetch = fetch,
): Promise<SourcePick> {
  const networks = await layerswapCall<readonly Network[]>(rail, "/networks", fetchImpl, { method: "GET" });
  const reads = await Promise.all(
    layerswapSourcesOf(wallet.family).map((source) => coveringChoice(networks, source, wallet, fetchImpl)),
  );
  const picked = reads.find((read): read is SourceChoice => read !== null && read !== "unread");
  if (picked) return { picked };
  return reads.some((read) => read === "unread") ? { unread: true } : { short: true };
}

async function coveringChoice(
  networks: readonly Network[],
  source: LayerswapSource,
  wallet: { address: string; cents: number },
  fetchImpl: typeof fetch,
): Promise<SourceChoice | null | "unread"> {
  const network = networks.find((listed) => listed.name === source.network);
  const token = network?.tokens.find((listed) => listed.symbol === source.token);
  if (!network || !token || !isSendableDeposit(source.family, token)) return null;
  const amount = sourceAmountOf(token, wallet.cents);
  const choice = { source, amount, gasless: token.supports_gasless_deposit };
  try {
    return (await paysWithFee(source.family, network.node_url, token, wallet.address, amount, fetchImpl))
      ? choice
      : null;
  } catch (error) {
    console.warn("[shop] a wallet balance could not be read", source.network, source.token, error);
    return "unread";
  }
}

const NATIVE_DEPOSIT_GAS = 50_000n;
const SOLANA_FEE_RESERVE_LAMPORTS = 1_000_000n;

const isSendableDeposit = (family: LayerswapWalletFamily, token: NetworkToken) =>
  family === "solana" || token.contract === null || token.supports_gasless_deposit;

async function paysWithFee(
  family: LayerswapWalletFamily,
  nodeUrl: string,
  token: NetworkToken,
  address: string,
  amount: number,
  fetchImpl: typeof fetch,
): Promise<boolean> {
  const spent = baseUnitsOf(amount, token.decimals);
  const held = await balanceOf(family, nodeUrl, token.contract, address, fetchImpl);
  if (held < spent) return false;
  if (token.supports_gasless_deposit) return true;
  const native = token.contract === null;
  const nativeLeft = native ? held - spent : await balanceOf(family, nodeUrl, null, address, fetchImpl);
  return nativeLeft >= (await depositFeeOf(family, nodeUrl, fetchImpl));
}

const depositFeeOf = async (
  family: LayerswapWalletFamily,
  nodeUrl: string,
  fetchImpl: typeof fetch,
): Promise<bigint> => {
  if (family === "solana") return SOLANA_FEE_RESERVE_LAMPORTS;
  const gasPrice = await quantityOf(jsonRpc(nodeUrl, "eth_gasPrice", [], fetchImpl));
  return 2n * gasPrice * NATIVE_DEPOSIT_GAS;
};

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

const balanceOf = (
  family: LayerswapWalletFamily,
  nodeUrl: string,
  contract: string | null,
  address: string,
  fetchImpl: typeof fetch,
): Promise<bigint> => {
  if (family === "solana") return solanaBalanceOf(nodeUrl, contract, address, fetchImpl);
  if (contract === null) return quantityOf(jsonRpc(nodeUrl, "eth_getBalance", [address, "latest"], fetchImpl));
  const data = `${ERC20_BALANCE_OF}${address.slice(2).toLowerCase().padStart(64, "0")}`;
  return quantityOf(jsonRpc(nodeUrl, "eth_call", [{ to: contract, data }, "latest"], fetchImpl));
};

const quantityOf = async (answer: Promise<unknown>): Promise<bigint> => {
  const value = await answer;
  if (typeof value !== "string" || !/^0x[0-9a-fA-F]*$/.test(value)) throw new Error("rpc_returned_no_quantity");
  return value === "0x" ? 0n : BigInt(value);
};

interface SolanaTokenAccount {
  account: { data: { parsed: { info: { tokenAmount: { amount: string } } } } };
}

async function solanaBalanceOf(
  nodeUrl: string,
  mint: string | null,
  owner: string,
  fetchImpl: typeof fetch,
): Promise<bigint> {
  if (mint === null) {
    const { value } = (await jsonRpc(nodeUrl, "getBalance", [owner], fetchImpl)) as { value: number };
    return BigInt(value);
  }
  const { value } = (await jsonRpc(
    nodeUrl,
    "getTokenAccountsByOwner",
    [owner, { mint }, { encoding: "jsonParsed" }],
    fetchImpl,
  )) as { value: readonly SolanaTokenAccount[] };
  return value.reduce((sum, { account }) => sum + BigInt(account.data.parsed.info.tokenAmount.amount), 0n);
}

async function jsonRpc(nodeUrl: string, method: string, params: unknown[], fetchImpl: typeof fetch) {
  const response = await fetchImpl(nodeUrl, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (!response.ok) throw new Error(`rpc_http_${response.status}`);
  const answer = (await response.json()) as { result?: unknown; error?: unknown };
  if (answer.error !== undefined || answer.result === undefined) throw new Error(`rpc_error_${method}`);
  return answer.result;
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
