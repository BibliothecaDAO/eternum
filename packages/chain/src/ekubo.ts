import type { MainnetToken } from "./tokens";
import { readJsonWithin } from "./read-json";
import { MAINNET_TOKENS } from "./tokens";

const QUOTER_URL = "https://prod-api-quoter.ekubo.org";
const STARKNET_MAINNET = "23448594291968334";
export const EKUBO_ROUTER =
  "0x0199741822c2dc722f6f605204f35e56dbc23bceed54818168c4c49e4fb8737e";
export const EKUBO_SURVIVOR_POOL_EXTENSION =
  "0x043e4f09c32d13d43a880e85f69f7de93ceda62d6cf2581a582c6db635548fdc";
export const EKUBO_BRIDGED_USDC =
  "0x053c91253bc9682c04929ca02ed00b3e423f6710d2ee7e0d5ebb06f3ecf368a8";
export const CONVERT_TARGETS = [
  "usdc",
  "strk",
  "lords",
] as const satisfies readonly MainnetToken[];
export const CONVERT_MAX_SELLS = 4;
export const CONVERT_CALLS_PER_SELL = 4;
export const CONVERT_MAX_ROUTES = 2;
export const CONVERT_MAX_POOLS = 3;
export const LORDS_ADDRESS = MAINNET_TOKENS.lords.address;
export const isMainnetLords = (address: string): boolean =>
  BigInt(address) === BigInt(LORDS_ADDRESS);
const USDC_ADDRESS = MAINNET_TOKENS.usdc.address;
const USDC_PER_CENT = 10_000n;
const BPS = 10_000n;
const U128 = (1n << 128n) - 1n;

export interface EkuboCall {
  contractAddress: string;
  entrypoint: string;
  calldata: string[];
}

export interface PoolKey {
  token0: string;
  token1: string;
  fee: bigint;
  tickSpacing: bigint;
  extension: string;
}

export interface EkuboRoute {
  pools: readonly PoolKey[];
  lordsWei: bigint;
}

export interface LordsPurchase {
  sellToken: string;
  lordsWei: bigint;
  slippageBps: bigint;
}

export const ekuboLordsWeiFor = async (
  cents: number,
  get: typeof fetch = fetch,
): Promise<bigint> =>
  (
    await ekuboExactOut(
      {
        output: USDC_ADDRESS,
        amountOut: BigInt(cents) * USDC_PER_CENT,
        input: LORDS_ADDRESS,
      },
      get,
    )
  ).amountIn;

export const ekuboLordsCost = async (
  sellToken: string,
  lordsWei: bigint,
  get: typeof fetch = fetch,
): Promise<bigint> =>
  (
    await ekuboExactOut(
      { output: LORDS_ADDRESS, amountOut: lordsWei, input: sellToken },
      get,
    )
  ).amountIn;

export const ekuboLordsPurchase = async (
  purchase: LordsPurchase,
  get: typeof fetch = fetch,
): Promise<{
  sellAmount: bigint;
  maxSellAmount: bigint;
  calls: EkuboCall[];
}> => {
  const quote = await ekuboExactOut(
    {
      output: LORDS_ADDRESS,
      amountOut: purchase.lordsWei,
      input: purchase.sellToken,
    },
    get,
  );
  const maxSellAmount = withSlippage(quote.amountIn, purchase.slippageBps);
  return {
    sellAmount: quote.amountIn,
    maxSellAmount,
    calls: lordsPurchaseCalls(purchase, quote.routes, maxSellAmount),
  };
};

export const withSlippage = (amount: bigint, slippageBps: bigint): bigint =>
  (amount * (BPS + slippageBps) + BPS - 1n) / BPS;

export const withSlippageDown = (amount: bigint, slippageBps: bigint): bigint =>
  (amount * (BPS - slippageBps)) / BPS;

export interface ConvertRoute {
  pools: readonly PoolKey[];
  amountIn: bigint;
}

export interface ConvertSell {
  token: string;
  amount: bigint;
  routes: readonly ConvertRoute[];
  minimum: bigint;
}

export const ekuboExactIn = async (
  swap: { input: string; amountIn: bigint; output: string },
  get: typeof fetch = fetch,
): Promise<{ routes: ConvertRoute[]; amountOut: bigint }> => {
  if (swap.amountIn <= 0n || swap.amountIn > U128)
    throw new Error("Ekubo: the amount sold is out of range");
  const answer = await readJsonWithin(
    "Ekubo",
    get,
    `${QUOTER_URL}/${STARKNET_MAINNET}/${swap.amountIn}/${swap.input}/${swap.output}`,
  );
  const quote = exactInQuoteOf(answer, swap);
  if (quote === null) throw new Error("Ekubo: no quote sells the amount");
  return quote;
};

export const isConvertPool = (
  pool: PoolKey,
  walletTokens: ReadonlySet<bigint>,
): boolean =>
  [pool.token0, pool.token1].every(
    (token) =>
      walletTokens.has(BigInt(token)) ||
      BigInt(token) === BigInt(EKUBO_BRIDGED_USDC),
  ) &&
  (BigInt(pool.extension) === 0n ||
    BigInt(pool.extension) === BigInt(EKUBO_SURVIVOR_POOL_EXTENSION));

const CONVERT_POOL_TOKENS: ReadonlySet<bigint> = new Set(
  Object.values(MAINNET_TOKENS).map(({ address }) => BigInt(address)),
);

export const convertRoutesFit = (routes: readonly ConvertRoute[]): boolean =>
  routes.length <= CONVERT_MAX_ROUTES &&
  routes.every(
    ({ pools }) =>
      pools.length <= CONVERT_MAX_POOLS &&
      pools.every((pool) => isConvertPool(pool, CONVERT_POOL_TOKENS)),
  );

export const convertCalls = (
  sells: readonly ConvertSell[],
  target: string,
): EkuboCall[] =>
  sells.flatMap((sell) => [
    {
      contractAddress: sell.token,
      entrypoint: "transfer",
      calldata: [EKUBO_ROUTER, ...u256(sell.amount)],
    },
    {
      contractAddress: EKUBO_ROUTER,
      entrypoint: "multi_multihop_swap",
      calldata: [
        hex(BigInt(sell.routes.length)),
        ...sell.routes.flatMap((route) => [
          hex(BigInt(route.pools.length)),
          ...route.pools.flatMap(routeNode),
          sell.token,
          hex(route.amountIn),
          "0x0",
        ]),
      ],
    },
    {
      contractAddress: EKUBO_ROUTER,
      entrypoint: "clear_minimum",
      calldata: [target, ...u256(sell.minimum)],
    },
    {
      contractAddress: EKUBO_ROUTER,
      entrypoint: "clear",
      calldata: [sell.token],
    },
  ]);

export const lordsPurchaseCalls = (
  purchase: LordsPurchase,
  routes: readonly EkuboRoute[],
  maxSellAmount: bigint,
): EkuboCall[] => [
  {
    contractAddress: purchase.sellToken,
    entrypoint: "transfer",
    calldata: [EKUBO_ROUTER, ...u256(maxSellAmount)],
  },
  {
    contractAddress: EKUBO_ROUTER,
    entrypoint: "multi_multihop_swap",
    calldata: [
      hex(BigInt(routes.length)),
      ...routes.flatMap((route) => [
        hex(BigInt(route.pools.length)),
        ...route.pools.flatMap(routeNode),
        LORDS_ADDRESS,
        hex(route.lordsWei),
        "0x1",
      ]),
    ],
  },
  {
    contractAddress: EKUBO_ROUTER,
    entrypoint: "clear_minimum",
    calldata: [LORDS_ADDRESS, ...u256(purchase.lordsWei)],
  },
  {
    contractAddress: EKUBO_ROUTER,
    entrypoint: "clear",
    calldata: [purchase.sellToken],
  },
];

const routeNode = (pool: PoolKey) => [
  pool.token0,
  pool.token1,
  hex(pool.fee),
  hex(pool.tickSpacing),
  pool.extension,
  "0x0",
  "0x0",
  "0x0",
];

interface ExactOutQuote {
  routes: readonly EkuboRoute[];
  amountIn: bigint;
}

async function ekuboExactOut(
  swap: { output: string; amountOut: bigint; input: string },
  get: typeof fetch,
): Promise<ExactOutQuote> {
  if (swap.amountOut <= 0n || swap.amountOut > U128)
    throw new Error("Ekubo: the amount asked is out of range");
  const answer = await readJsonWithin(
    "Ekubo",
    get,
    `${QUOTER_URL}/${STARKNET_MAINNET}/-${swap.amountOut}/${swap.output}/${swap.input}`,
  );
  const quote = exactOutQuoteOf(answer, swap);
  if (quote === null) throw new Error("Ekubo: no quote buys the amount asked");
  return quote;
}

const exactOutQuoteOf = (
  answer: unknown,
  swap: { output: string; amountOut: bigint; input: string },
): ExactOutQuote | null => {
  const { splits, total_calculated: total } = (answer ?? {}) as {
    splits?: unknown;
    total_calculated?: unknown;
  };
  if (!Array.isArray(splits) || splits.length === 0) return null;
  const routes = (
    splits as { amount_specified?: unknown; route?: unknown }[]
  ).map((split) => ({
    specified: integer(split.amount_specified),
    pools: Array.isArray(split.route) ? split.route.map(poolOf) : [],
  }));
  const specified = routes.reduce(
    (sum, { specified }) => sum + (specified ?? 0n),
    0n,
  );
  const isExactOut =
    specified === -swap.amountOut &&
    routes.every(({ specified }) => specified !== null && specified < 0n);
  const isConnected = routes.every(
    ({ pools }) =>
      pools.length > 0 &&
      pools.every((pool) => pool !== null) &&
      joins(pools as PoolKey[], swap),
  );
  const amountIn = integer(total);
  return isExactOut && isConnected && amountIn !== null && amountIn < 0n
    ? {
        routes: routes.map(({ pools, specified }) => ({
          pools: pools as PoolKey[],
          lordsWei: -specified!,
        })),
        amountIn: -amountIn,
      }
    : null;
};

const exactInQuoteOf = (
  answer: unknown,
  swap: { input: string; amountIn: bigint; output: string },
): { routes: ConvertRoute[]; amountOut: bigint } | null => {
  const { splits, total_calculated: total } = (answer ?? {}) as {
    splits?: unknown;
    total_calculated?: unknown;
  };
  if (!Array.isArray(splits) || splits.length === 0) return null;
  const routes = (
    splits as { amount_specified?: unknown; route?: unknown }[]
  ).map((split) => ({
    specified: integer(split.amount_specified),
    pools: Array.isArray(split.route) ? split.route.map(poolOf) : [],
  }));
  const specified = routes.reduce(
    (sum, { specified }) => sum + (specified ?? 0n),
    0n,
  );
  const isExactIn =
    specified === swap.amountIn &&
    routes.every(({ specified }) => specified !== null && specified > 0n);
  const isConnected = routes.every(
    ({ pools }) =>
      pools.length > 0 &&
      pools.every((pool) => pool !== null) &&
      joins(pools as PoolKey[], { output: swap.input, input: swap.output }),
  );
  const amountOut = integer(total);
  return isExactIn && isConnected && amountOut !== null && amountOut > 0n
    ? {
        routes: routes.map(({ pools, specified }) => ({
          pools: pools as PoolKey[],
          amountIn: specified!,
        })),
        amountOut,
      }
    : null;
};

const poolOf = (node: unknown): PoolKey | null => {
  const key = (node as { pool_key?: Record<string, unknown> } | null)?.pool_key;
  if (!key) return null;
  const fee = integer(key.fee);
  const tickSpacing = integer(key.tick_spacing);
  const [token0, token1, extension] = [
    key.token0,
    key.token1,
    key.extension,
  ].map(address);
  return token0 && token1 && extension && fee !== null && tickSpacing !== null
    ? { token0, token1, fee, tickSpacing, extension }
    : null;
};

const joins = (
  pools: readonly PoolKey[],
  swap: { output: string; input: string },
) => {
  let held = address(swap.output);
  for (const pool of pools) {
    if (pool.token0 === held) held = pool.token1;
    else if (pool.token1 === held) held = pool.token0;
    else return false;
  }
  return held === address(swap.input);
};

const integer = (value: unknown): bigint | null => {
  if (typeof value === "number" && Number.isSafeInteger(value))
    return BigInt(value);
  return typeof value === "string" && /^-?(0x[0-9a-f]+|[0-9]+)$/i.test(value)
    ? value.startsWith("-")
      ? -BigInt(value.slice(1))
      : BigInt(value)
    : null;
};

const address = (value: unknown): string | null => {
  const parsed = typeof value === "string" ? integer(value) : null;
  return parsed !== null && parsed >= 0n ? hex(parsed) : null;
};

const hex = (value: bigint) => `0x${value.toString(16)}`;

const u256 = (value: bigint) => [hex(value & U128), hex(value >> 128n)];
