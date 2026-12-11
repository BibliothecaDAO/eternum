import type { AllowedEvmPaymentChainId, EVM_PAYMENT_NETWORKS, LayerswapRoute } from "@realms-world/chain";

import { identityL2Configuration } from "./l2";

type EvmNetwork =
  | Extract<LayerswapRoute, { family: "evm" }>["network"]
  | (typeof EVM_PAYMENT_NETWORKS)[AllowedEvmPaymentChainId];

export type EvmNodeUrlOf = (network: EvmNetwork) => string;

const ALCHEMY_NETWORKS = {
  BASE_MAINNET: "base-mainnet",
  ARBITRUM_MAINNET: "arb-mainnet",
  OPTIMISM_MAINNET: "opt-mainnet",
  POLYGON_MAINNET: "polygon-mainnet",
  ETHEREUM_MAINNET: "eth-mainnet",
  BSC_MAINNET: "bnb-mainnet",
  ETHEREUM_SEPOLIA: "eth-sepolia",
} as const satisfies Record<EvmNetwork, string>;

export const evmNodeUrlsOf = (env: Parameters<typeof identityL2Configuration>[0]): EvmNodeUrlOf => {
  const key = alchemyKeyOf(identityL2Configuration(env).rpcUrl);
  return (network) => `https://${ALCHEMY_NETWORKS[network]}.g.alchemy.com/v2/${key}`;
};

const alchemyKeyOf = (rpcUrl: string) => new URL(rpcUrl).pathname.split("/").filter(Boolean).at(-1);
