export const MAINNET_TOKENS = {
  lords: {
    symbol: "LORDS",
    decimals: 18,
    address:
      "0x0124aeb495b947201f5fac96fd1138e326ad86195b98df6dec9009158a533b49",
  },
  eth: {
    symbol: "ETH",
    decimals: 18,
    address:
      "0x049d36570d4e46f48e99674bd3fcc84644ddd6b96f7c741b1562b82f9e004dc7",
  },
  strk: {
    symbol: "STRK",
    decimals: 18,
    address:
      "0x04718f5a0fc34cc1af16a1cdee98ffb20c31f5cd61d6ab07201858f4287c938d",
  },
  survivor: {
    symbol: "SURVIVOR",
    decimals: 18,
    address:
      "0x042dd777885ad2c116be96d4d634abc90a26a790ffb5871e037dd5ae7d2ec86b",
  },
  usdc: {
    symbol: "USDC",
    decimals: 6,
    address:
      "0x033068f6539f8e6e6b131e6b2b814e6c34a5224bc66947c47dab9dfee93b35fb",
  },
  usdcE: {
    symbol: "USDC.e",
    decimals: 6,
    address:
      "0x053c91253bc9682c04929ca02ed00b3e423f6710d2ee7e0d5ebb06f3ecf368a8",
  },
} as const;

export type MainnetToken = keyof typeof MAINNET_TOKENS;

export const EXTERNAL_PAY_TOKEN_KEYS = ["usdc", "eth", "sol"] as const;

export type ExternalPayTokenKey = (typeof EXTERNAL_PAY_TOKEN_KEYS)[number];

export const EXTERNAL_PAY_TOKENS = {
  usdc: { symbol: "USDC", decimals: 6 },
  eth: { symbol: "ETH", decimals: 18 },
  sol: { symbol: "SOL", decimals: 9 },
} as const satisfies Record<
  ExternalPayTokenKey,
  { symbol: string; decimals: number }
>;

export const RAIL_PAY_TOKENS = {
  evm: ["usdc", "eth"],
  solana: ["usdc", "sol"],
} as const satisfies Record<"evm" | "solana", readonly ExternalPayTokenKey[]>;
