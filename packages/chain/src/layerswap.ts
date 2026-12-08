export type LayerswapWalletFamily = "evm" | "solana";

export interface LayerswapSource {
  readonly network: string;
  readonly token: string;
  readonly family: LayerswapWalletFamily;
  readonly gasless: boolean;
}

export const LAYERSWAP_SOURCES = [
  { network: "BASE_MAINNET", token: "USDC", family: "evm", gasless: true },
  { network: "ETHEREUM_MAINNET", token: "USDC", family: "evm", gasless: true },
  { network: "ARBITRUM_MAINNET", token: "USDC", family: "evm", gasless: true },
  { network: "OPTIMISM_MAINNET", token: "USDC", family: "evm", gasless: true },
  { network: "POLYGON_MAINNET", token: "USDC", family: "evm", gasless: true },
  { network: "BASE_MAINNET", token: "ETH", family: "evm", gasless: false },
  { network: "ARBITRUM_MAINNET", token: "ETH", family: "evm", gasless: false },
  { network: "ETHEREUM_MAINNET", token: "ETH", family: "evm", gasless: false },
  {
    network: "SOLANA_MAINNET",
    token: "USDC",
    family: "solana",
    gasless: false,
  },
  { network: "SOLANA_MAINNET", token: "SOL", family: "solana", gasless: false },
] as const satisfies readonly LayerswapSource[];

export const LAYERSWAP_DESTINATION = {
  network: "STARKNET_MAINNET",
  token: "USDC",
} as const;

export const layerswapSourceOf = (
  network: unknown,
  token: unknown,
): LayerswapSource | null =>
  LAYERSWAP_SOURCES.find(
    (source) => source.network === network && source.token === token,
  ) ?? null;
