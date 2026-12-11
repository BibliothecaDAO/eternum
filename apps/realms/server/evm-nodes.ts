import type { AllowedEvmPaymentChainId, EVM_PAYMENT_NETWORKS, LayerswapRoute } from "@realms-world/chain";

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

export const evmNodeUrlsOf = (env: { EVM_RPC_URL: string }): EvmNodeUrlOf => {
  const key = alchemyKeyOf(env.EVM_RPC_URL);
  return (network) => `https://${ALCHEMY_NETWORKS[network]}.g.alchemy.com/v2/${key}`;
};

const ALCHEMY_EVM_URL = new RegExp(
  `^https://(?:${Object.values(ALCHEMY_NETWORKS).join("|")})\\.g\\.alchemy\\.com/v2/([\\w-]+)$`,
);

const alchemyKeyOf = (rpcUrl: string) => {
  const key = ALCHEMY_EVM_URL.exec(rpcUrl)?.[1];
  if (!key) throw new Error("EVM_RPC_URL requires an HTTPS Alchemy endpoint of an EVM network the shop reads");
  return key;
};
