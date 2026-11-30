import { readJsonWithin } from "./read-json";

const PRICES_URL = "https://starknet.impulse.avnu.fi/v3/tokens/prices";

const normalized = (address: string) => `0x${BigInt(address).toString(16)}`;

export const avnuUsdPrices = async (
  addresses: readonly string[],
  get: typeof fetch = fetch,
): Promise<Record<string, number>> => {
  const rows = (await readJsonWithin("AVNU", get, PRICES_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ tokens: addresses }),
  })) as { address: string; starknetMarket?: { usd?: unknown } }[];
  const prices: Record<string, number> = {};
  for (const address of addresses) {
    const usd = rows.find(
      (row) => normalized(row.address) === normalized(address),
    )?.starknetMarket?.usd;
    if (typeof usd !== "number" || !(usd > 0))
      throw new Error(`AVNU: no price for ${address}`);
    prices[address] = usd;
  }
  return prices;
};
