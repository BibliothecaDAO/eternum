import type { WalletPayNetwork, WalletPayToken } from "@realms-world/chain";

import type { IconMeaning } from "@/ui/design-system/icon-meaning";

export const PAY_TOKEN_MARKS = {
  USDC: "brand-usdc",
  USDT: "brand-usdt",
  ETH: "brand-eth",
  SOL: "brand-sol",
  LORDS: "lords",
} as const satisfies Record<WalletPayToken, IconMeaning>;

export const WALLET_PAY_CHAIN_MARKS = {
  BASE_MAINNET: "brand-base",
  ARBITRUM_MAINNET: "brand-arbitrum",
  OPTIMISM_MAINNET: "brand-optimism",
  POLYGON_MAINNET: "brand-polygon",
  ETHEREUM_MAINNET: "brand-eth",
  BSC_MAINNET: "brand-bnb",
  SOLANA_MAINNET: "brand-sol",
  ETHEREUM_SEPOLIA: "brand-eth",
} as const satisfies Record<WalletPayNetwork, IconMeaning>;
