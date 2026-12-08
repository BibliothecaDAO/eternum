import { LAYERSWAP_DESTINATION, type LayerswapSource } from "@realms-world/chain";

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

interface QuoteData {
  quote: { min_receive_amount: number; source_token: { price_in_usd: number; precision: number } };
}

interface SwapData extends QuoteData {
  swap: { id: string };
  deposit_actions: readonly unknown[];
}

export interface SwapOrder {
  source: LayerswapSource;
  cents: number;
  sourceAddress: string;
}

export async function createLayerswapSwap(
  rail: LayerswapRail,
  order: SwapOrder,
  fetchImpl: typeof fetch = fetch,
): Promise<LayerswapSwap> {
  const amount = await sourceAmountOf(rail, order, fetchImpl);
  const data = await layerswapCall<SwapData>(rail, "/swaps", fetchImpl, {
    method: "POST",
    body: JSON.stringify({
      ...routeOf(order.source),
      destination_address: rail.receiver,
      amount,
      source_address: order.sourceAddress,
      refund_address: order.sourceAddress,
      use_gasless: order.source.gasless,
    }),
  });
  return {
    id: data.swap.id,
    minReceiveUnits: usdcUnitsOf(data.quote.min_receive_amount),
    depositActions: data.deposit_actions,
  };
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

const routeOf = (source: LayerswapSource) => ({
  source_network: source.network,
  source_token: source.token,
  destination_network: LAYERSWAP_DESTINATION.network,
  destination_token: LAYERSWAP_DESTINATION.token,
});

async function sourceAmountOf(rail: LayerswapRail, order: SwapOrder, fetchImpl: typeof fetch): Promise<number> {
  const dollars = order.cents / 100;
  if (order.source.token === LAYERSWAP_DESTINATION.token) return dollars;
  const query = new URLSearchParams({ ...routeOf(order.source), amount: "1" });
  const { quote } = await layerswapCall<QuoteData>(rail, `/quote?${query}`, fetchImpl, { method: "GET" });
  const scale = 10 ** quote.source_token.precision;
  return Math.ceil((dollars / quote.source_token.price_in_usd) * scale) / scale;
}

const usdcUnitsOf = (amount: number): bigint => {
  const [whole, fraction = ""] = amount.toFixed(USDC_DECIMALS + 1).split(".");
  return BigInt(`${whole}${fraction.slice(0, USDC_DECIMALS)}`);
};

async function layerswapCall<T>(
  rail: LayerswapRail,
  path: string,
  fetchImpl: typeof fetch,
  init: { method: "GET" | "POST"; body?: string },
): Promise<T> {
  const response = await fetchImpl(`${LAYERSWAP_API}${path}`, {
    ...init,
    redirect: "manual",
    headers: { "content-type": "application/json", "X-LS-APIKEY": rail.apiKey },
  });
  if (response.status >= 300 && response.status < 400) throw new Error("layerswap_redirect_refused");
  const answer = (await response.json().catch(() => null)) as LayerswapAnswer<T> | null;
  if (response.status < 500 && answer?.error?.code) throw new LayerswapRefusal(answer.error.code);
  if (!response.ok || !answer?.data) throw new Error(`layerswap_http_${response.status}`);
  return answer.data;
}
