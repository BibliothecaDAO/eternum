import { afterEach, describe, expect, it, vi } from "vitest";

import { avnuUsdPrices } from "./avnu";
import { MAINNET_TOKENS } from "./tokens";

afterEach(() => vi.useRealTimers());

const LORDS_ADDRESS = MAINNET_TOKENS.lords.address;

const answering = (body: unknown, status = 200) => {
  const asked: { url: string; init?: RequestInit }[] = [];
  const get = (async (url: string, init?: RequestInit) => {
    asked.push({ url: String(url), init });
    return Response.json(body, { status });
  }) as typeof fetch;
  return { get, asked };
};

describe("AVNU prices", () => {
  it("prices each token in dollars from its Starknet market, matching addresses without their leading zeros", async () => {
    const { get, asked } = answering([
      {
        address:
          "0x124aeb495b947201f5fac96fd1138e326ad86195b98df6dec9009158a533b49",
        starknetMarket: { usd: 0.0031 },
      },
      {
        address:
          "0x49d36570d4e46f48e99674bd3fcc84644ddd6b96f7c741b1562b82f9e004dc7",
        starknetMarket: { usd: 2435.5 },
      },
    ]);
    const eth =
      "0x049d36570d4e46f48e99674bd3fcc84644ddd6b96f7c741b1562b82f9e004dc7";
    expect(await avnuUsdPrices([LORDS_ADDRESS, eth], get)).toEqual({
      [LORDS_ADDRESS]: 0.0031,
      [eth]: 2435.5,
    });
    expect(asked[0]!.url).toBe(
      "https://starknet.impulse.avnu.fi/v3/tokens/prices",
    );
    expect(JSON.parse(String(asked[0]!.init?.body))).toEqual({
      tokens: [LORDS_ADDRESS, eth],
    });
  });

  it("throws when a token has no price", async () => {
    await expect(
      avnuUsdPrices([LORDS_ADDRESS], answering([]).get),
    ).rejects.toThrow("no price");
  });

  it("gives no price when the answer stalls, in its headers or in its body", async () => {
    vi.useFakeTimers();
    const headerStall = (() => new Promise(() => undefined)) as typeof fetch;
    const bodyStall = (async () => ({
      ok: true,
      json: () => new Promise(() => undefined),
    })) as unknown as typeof fetch;
    for (const get of [headerStall, bodyStall]) {
      const settled = expect(
        avnuUsdPrices([LORDS_ADDRESS], get),
      ).rejects.toThrow("no answer in 10000 ms");
      await vi.advanceTimersByTimeAsync(10_000);
      await settled;
    }
  });
});
