export type LayerswapWalletFamily = "evm" | "solana";

export interface LayerswapSource {
  readonly network: string;
  readonly token: string;
  readonly family: LayerswapWalletFamily;
}

export const LAYERSWAP_SOURCES = [
  { network: "BASE_MAINNET", token: "USDC", family: "evm" },
  { network: "ARBITRUM_MAINNET", token: "USDC", family: "evm" },
  { network: "OPTIMISM_MAINNET", token: "USDC", family: "evm" },
  { network: "POLYGON_MAINNET", token: "USDC", family: "evm" },
  { network: "ETHEREUM_MAINNET", token: "USDC", family: "evm" },
  { network: "BSC_MAINNET", token: "USDC", family: "evm" },
  { network: "BASE_MAINNET", token: "USDT", family: "evm" },
  { network: "BSC_MAINNET", token: "USDT", family: "evm" },
  { network: "ETHEREUM_MAINNET", token: "USDT", family: "evm" },
  { network: "BASE_MAINNET", token: "ETH", family: "evm" },
  { network: "ARBITRUM_MAINNET", token: "ETH", family: "evm" },
  { network: "ETHEREUM_MAINNET", token: "ETH", family: "evm" },
  { network: "SOLANA_MAINNET", token: "USDC", family: "solana" },
  { network: "SOLANA_MAINNET", token: "USDT", family: "solana" },
  { network: "SOLANA_MAINNET", token: "SOL", family: "solana" },
] as const satisfies readonly LayerswapSource[];

export const LAYERSWAP_WALLET_FAMILIES = [
  "evm",
  "solana",
] as const satisfies readonly LayerswapWalletFamily[];

export const LAYERSWAP_DESTINATION = {
  network: "STARKNET_MAINNET",
  token: "USDC",
} as const;

export const layerswapSourcesOf = (
  family: LayerswapWalletFamily,
): readonly LayerswapSource[] =>
  LAYERSWAP_SOURCES.filter((source) => source.family === family);

export const isLayerswapWalletFamily = (
  value: unknown,
): value is LayerswapWalletFamily =>
  LAYERSWAP_WALLET_FAMILIES.some((family) => family === value);

export const directRailTokensOf = <Token extends { readonly symbol: string }>(
  family: LayerswapWalletFamily,
  tokens: readonly Token[],
  layerswapRoutes: boolean,
): readonly Token[] =>
  layerswapRoutes
    ? tokens.filter(
        (token) =>
          !layerswapSourcesOf(family).some(
            (source) => source.token === token.symbol,
          ),
      )
    : tokens;
