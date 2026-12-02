import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import type { MainnetToken } from "./tokens";
import {
  CONVERT_CALLS_PER_SELL,
  convertCalls,
  EKUBO_BRIDGED_USDC,
  EKUBO_ROUTER,
  EKUBO_SURVIVOR_POOL_EXTENSION,
  ekuboExactIn,
  ekuboLordsCost,
  ekuboLordsPurchase,
  ekuboLordsWeiFor,
  isConvertPool,
  LORDS_ADDRESS,
  withSlippage,
} from "./ekubo";
import strkIntoUsdc from "./fixtures/ekubo-exact-in/strk-usdc.json";
import survivorIntoUsdc from "./fixtures/ekubo-exact-in/survivor-usdc.json";
import lordsForUsdc from "./fixtures/ekubo-lords-usdc-quote.json";
import strkForLords from "./fixtures/ekubo-strk-lords-quote.json";
import { MAINNET_TOKENS } from "./tokens";

const STRK = MAINNET_TOKENS.strk.address;
const QUOTER = "https://prod-api-quoter.ekubo.org/23448594291968334";
const LORDS_300 = 300n * 10n ** 18n;
const STRK_IN = 39_691_850_349_597_192_141n;

const answering = (body: unknown, status = 200) => {
  const asked: { url: string; init?: RequestInit }[] = [];
  const get = (async (url: string, init?: RequestInit) => {
    asked.push({ url: String(url), init });
    return Response.json(body, { status });
  }) as typeof fetch;
  return { get, asked };
};

const withSplit = (
  change: (split: Record<string, unknown>) => Record<string, unknown>,
) => ({
  ...strkForLords,
  splits: [change({ ...strkForLords.splits[0] })],
});

describe("Ekubo LORDS price", () => {
  it("asks what LORDS buys exactly the dollars asked in USDC, and answers the LORDS it takes", async () => {
    const { get, asked } = answering(lordsForUsdc);
    expect(await ekuboLordsWeiFor(100, get)).toBe(263_622_703_454_300_439_000n);
    expect(asked[0]!.url).toBe(
      `${QUOTER}/-1000000/${MAINNET_TOKENS.usdc.address}/${LORDS_ADDRESS}`,
    );
    expect(asked[0]!.init?.redirect).toBe("manual");
  });

  it("prices a large amount Ekubo splits across routes by its total, as only a swap needs one route", async () => {
    const split = lordsForUsdc.splits[0]!;
    const halves = {
      ...lordsForUsdc,
      splits: [0, 1].map(() => ({ ...split, amount_specified: "-500000" })),
    };
    expect(await ekuboLordsWeiFor(100, answering(halves).get)).toBe(
      263_622_703_454_300_439_000n,
    );
  });
});

describe("Ekubo LORDS purchase", () => {
  it("buys exactly the LORDS asked, capped at the quote plus the slippage bound, and returns what is left", async () => {
    const { get, asked } = answering(strkForLords);
    const bought = await ekuboLordsPurchase(
      { sellToken: STRK, lordsWei: LORDS_300, slippageBps: 50n },
      get,
    );
    expect(asked[0]!.url).toBe(
      `${QUOTER}/-${LORDS_300}/${LORDS_ADDRESS}/${STRK}`,
    );
    const most = 39_890_309_601_345_178_102n;
    expect(bought).toEqual({
      sellAmount: STRK_IN,
      maxSellAmount: most,
      calls: [
        {
          contractAddress: STRK,
          entrypoint: "transfer",
          calldata: [EKUBO_ROUTER, `0x${most.toString(16)}`, "0x0"],
        },
        {
          contractAddress: EKUBO_ROUTER,
          entrypoint: "multi_multihop_swap",
          calldata: [
            "0x1",
            "0x1",
            "0x124aeb495b947201f5fac96fd1138e326ad86195b98df6dec9009158a533b49",
            "0x4718f5a0fc34cc1af16a1cdee98ffb20c31f5cd61d6ab07201858f4287c938d",
            "0x28f5c28f5c28f5c28f5c28f5c28f5c2",
            "0x4d5a",
            "0x0",
            "0x0",
            "0x0",
            "0x0",
            LORDS_ADDRESS,
            `0x${LORDS_300.toString(16)}`,
            "0x1",
          ],
        },
        {
          contractAddress: EKUBO_ROUTER,
          entrypoint: "clear_minimum",
          calldata: [LORDS_ADDRESS, `0x${LORDS_300.toString(16)}`, "0x0"],
        },
        {
          contractAddress: EKUBO_ROUTER,
          entrypoint: "clear",
          calldata: [STRK],
        },
      ],
    });
  });

  it("costs a token exactly the quote's input for the LORDS asked", async () => {
    expect(
      await ekuboLordsCost(STRK, LORDS_300, answering(strkForLords).get),
    ).toBe(STRK_IN);
  });

  it("buys a split answer through every route, each for its own share of the LORDS, in one swap call", async () => {
    const half = 150n * 10n ** 18n;
    const halves = {
      ...strkForLords,
      splits: [0, 1].map(() => ({
        ...strkForLords.splits[0],
        amount_specified: `-${half}`,
      })),
    };
    const bought = await ekuboLordsPurchase(
      { sellToken: STRK, lordsWei: LORDS_300, slippageBps: 50n },
      answering(halves).get,
    );
    const swap = bought.calls[1]!;
    expect(swap.entrypoint).toBe("multi_multihop_swap");
    expect(swap.calldata[0]).toBe("0x2");
    const route = (offset: number) => swap.calldata.slice(offset, offset + 12);
    expect(route(1).slice(-3)).toEqual([
      LORDS_ADDRESS,
      `0x${half.toString(16)}`,
      "0x1",
    ]);
    expect(route(13).slice(-3)).toEqual([
      LORDS_ADDRESS,
      `0x${half.toString(16)}`,
      "0x1",
    ]);
    expect(swap.calldata).toHaveLength(25);
    expect(bought.calls[2]!.calldata).toEqual([
      LORDS_ADDRESS,
      `0x${LORDS_300.toString(16)}`,
      "0x0",
    ]);
  });

  it("refuses another amount, a route that does not join the tokens, and a quote that pays nothing", async () => {
    const refused = [
      withSplit((split) => ({
        ...split,
        amount_specified: "-299000000000000000000",
      })),
      withSplit((split) => ({ ...split, route: [] })),
      withSplit((split) => ({
        ...split,
        route: [
          {
            ...strkForLords.splits[0]!.route[0],
            pool_key: {
              ...strkForLords.splits[0]!.route[0]!.pool_key,
              token1: "0x1",
            },
          },
        ],
      })),
      { ...strkForLords, total_calculated: "39691850349597192141" },
    ];
    for (const answer of refused)
      await expect(
        ekuboLordsPurchase(
          { sellToken: STRK, lordsWei: LORDS_300, slippageBps: 50n },
          answering(answer).get,
        ),
      ).rejects.toThrow("no quote buys");
  });

  it("refuses an error status and a redirect", async () => {
    await expect(
      ekuboLordsCost(STRK, LORDS_300, answering({}, 503).get),
    ).rejects.toThrow("503");
    await expect(
      ekuboLordsCost(STRK, LORDS_300, answering(strkForLords, 302).get),
    ).rejects.toThrow("302");
  });
});

describe("the slippage bound", () => {
  it("rounds the most a payment may spend up, never down", () => {
    expect(withSlippage(10_000n, 50n)).toBe(10_050n);
    expect(withSlippage(1n, 50n)).toBe(2n);
    expect(withSlippage(0n, 50n)).toBe(0n);
  });
});

const SWAPPED = (Object.keys(MAINNET_TOKENS) as MainnetToken[]).filter(
  (key) => key !== "lords",
);

const recordedRoute = (key: MainnetToken) =>
  JSON.parse(
    readFileSync(
      new URL(`./fixtures/ekubo-routes/${key}.json`, import.meta.url),
      "utf8",
    ),
  ) as { splits: { amount_specified: string }[] };

describe("every token the shop swaps to LORDS", () => {
  it.each(SWAPPED)(
    "has Ekubo's routes from %s to the LORDS of a $10 purchase, recorded from mainnet, which the swap builds",
    async (key) => {
      const answer = recordedRoute(key);
      const lordsWei = answer.splits.reduce(
        (sum, split) => sum - BigInt(split.amount_specified),
        0n,
      );
      const bought = await ekuboLordsPurchase(
        {
          sellToken: MAINNET_TOKENS[key].address,
          lordsWei,
          slippageBps: 50n,
        },
        answering(answer).get,
      );
      expect(bought.calls.map(({ entrypoint }) => entrypoint)).toEqual([
        "transfer",
        "multi_multihop_swap",
        "clear_minimum",
        "clear",
      ]);
      expect(bought.calls[0]!.contractAddress).toBe(
        MAINNET_TOKENS[key].address,
      );
    },
  );
});

describe("converting a wallet's tokens", () => {
  const USDC = MAINNET_TOKENS.usdc.address;
  const SURVIVOR = MAINNET_TOKENS.survivor.address;
  const walletTokens = new Set(
    Object.values(MAINNET_TOKENS).map(({ address }) => BigInt(address)),
  );

  it("asks the quoter what an exact amount sold buys, and reads its routes from the token sold to the one bought", async () => {
    const { get, asked } = answering(strkIntoUsdc);
    const quote = await ekuboExactIn(
      { input: STRK, amountIn: 100n * 10n ** 18n, output: USDC },
      get,
    );
    expect(asked.map(({ url }) => url)).toEqual([
      `${QUOTER}/100000000000000000000/${STRK}/${USDC}`,
    ]);
    expect(quote.amountOut).toBe(2_611_214n);
    expect(quote.routes.map(({ amountIn }) => amountIn)).toEqual([
      100n * 10n ** 18n,
    ]);
  });

  it("refuses a quote whose routes sell another amount than asked", async () => {
    const { get } = answering(strkIntoUsdc);
    await expect(
      ekuboExactIn(
        { input: STRK, amountIn: 99n * 10n ** 18n, output: USDC },
        get,
      ),
    ).rejects.toThrow("no quote sells the amount");
  });

  it("writes each token sold as its transfer to the router, its exact-input swap, the target's minimum and its clear", async () => {
    const { get } = answering(survivorIntoUsdc);
    const sold = 400n * 10n ** 18n;
    const { routes } = await ekuboExactIn(
      { input: SURVIVOR, amountIn: sold, output: USDC },
      get,
    );
    const [transfer, swap, minimum, clear] = convertCalls(
      [{ token: SURVIVOR, amount: sold, routes, minimum: 16_000_000n }],
      USDC,
    );
    expect(transfer).toEqual({
      contractAddress: SURVIVOR,
      entrypoint: "transfer",
      calldata: [EKUBO_ROUTER, `0x${sold.toString(16)}`, "0x0"],
    });
    expect(swap!.contractAddress).toBe(EKUBO_ROUTER);
    expect(swap!.entrypoint).toBe("multi_multihop_swap");
    expect(swap!.calldata.slice(-3)).toEqual([
      SURVIVOR,
      `0x${sold.toString(16)}`,
      "0x0",
    ]);
    expect(swap!.calldata).toHaveLength(1 + 1 + 8 + 3);
    expect(minimum).toEqual({
      contractAddress: EKUBO_ROUTER,
      entrypoint: "clear_minimum",
      calldata: [USDC, "0xf42400", "0x0"],
    });
    expect(clear).toEqual({
      contractAddress: EKUBO_ROUTER,
      entrypoint: "clear",
      calldata: [SURVIVOR],
    });
    expect(
      convertCalls(
        [{ token: SURVIVOR, amount: sold, routes, minimum: 1n }],
        USDC,
      ),
    ).toHaveLength(CONVERT_CALLS_PER_SELL);
  });

  it("takes a pool of the wallet's tokens or bridged USDC, with no extension but SURVIVOR's pool's", async () => {
    const pool = {
      token0: USDC,
      token1: SURVIVOR,
      fee: 1n,
      tickSpacing: 1n,
      extension: "0x0",
    };
    expect(isConvertPool(pool, walletTokens)).toBe(true);
    expect(
      isConvertPool(
        { ...pool, extension: EKUBO_SURVIVOR_POOL_EXTENSION },
        walletTokens,
      ),
    ).toBe(true);
    expect(
      isConvertPool({ ...pool, token1: EKUBO_BRIDGED_USDC }, walletTokens),
    ).toBe(true);
    expect(isConvertPool({ ...pool, extension: "0x1234" }, walletTokens)).toBe(
      false,
    );
    expect(isConvertPool({ ...pool, token1: "0x5ca1ab1e" }, walletTokens)).toBe(
      false,
    );
  });
});
