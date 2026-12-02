import { MAINNET_TOKENS, type MainnetToken } from "@realms-world/chain";
import { L2_LORDS, l2Provider } from "@/runtime/l2-rpc";

const hex = (value: bigint) => `0x${value.toString(16)}`;

const HELD_BY_TOKEN: Record<MainnetToken, bigint> = {
  lords: 40n * 10n ** 18n,
  eth: 12n * 10n ** 15n,
  strk: 0n,
  survivor: 400n * 10n ** 18n,
  usdc: 25_000_000n,
  usdcE: 0n,
};
const HELD = new Map([
  ...Object.entries(HELD_BY_TOKEN).map(
    ([key, held]) => [BigInt(MAINNET_TOKENS[key as MainnetToken].address), held] as const,
  ),
  ...(L2_LORDS ? ([[BigInt(L2_LORDS), HELD_BY_TOKEN.lords]] as const) : []),
]);

const SOLD_FOR_THE_SEAL = new Map<bigint, bigint>([
  [BigInt(MAINNET_TOKENS.eth.address), 3_300_000_000_000_000n],
  [BigInt(MAINNET_TOKENS.survivor.address), 233n * 10n ** 18n],
  [BigInt(MAINNET_TOKENS.usdc.address), 10_050_000n],
]);

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

export const isEkuboRead = (url: URL) => url.host === "prod-api-quoter.ekubo.org";

export const answerEkuboRead = (url: URL): Response => {
  const [, , specified, output, input] = url.pathname.split("/") as [string, string, string, string, string];
  const [token0, token1] = [output, input].sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : 1));
  const sold = soldFor(input, -BigInt(specified));
  return json({
    total_calculated: String(-sold),
    splits: [
      {
        amount_specified: specified,
        amount_calculated: String(-sold),
        route: [
          {
            pool_key: { token0, token1, fee: "1", tick_spacing: 1, extension: "0x0" },
            sqrt_ratio_limit: "0x0",
            skip_ahead: 0,
          },
        ],
      },
    ],
  });
};

export const answerTokenBalances = () => {
  const provider = l2Provider();
  const call = provider.callContract.bind(provider);
  Object.assign(provider, {
    callContract: async (request: Parameters<typeof call>[0], block?: Parameters<typeof call>[1]) => {
      const held = request.entrypoint === "balance_of" ? HELD.get(BigInt(request.contractAddress)) : undefined;
      return held === undefined ? call(request, block) : [hex(held), "0x0"];
    },
  });
  return () => Object.assign(provider, { callContract: call });
};

const soldFor = (sell: string, lordsWei: bigint) =>
  ((SOLD_FOR_THE_SEAL.get(BigInt(sell)) ?? 1n) * lordsWei) / (2_750n * 10n ** 18n);
