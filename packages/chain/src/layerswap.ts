import type { ExternalPayTokenKey } from "./tokens";
import { EXTERNAL_PAY_TOKENS } from "./tokens";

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

export type LayerswapRoute = (typeof LAYERSWAP_SOURCES)[number];

export type LayerswapNetwork = LayerswapRoute["network"];

export type WalletPayNetwork = LayerswapNetwork | "ETHEREUM_SEPOLIA";

export const WALLET_PAY_NETWORKS: readonly WalletPayNetwork[] = [
  ...new Set(LAYERSWAP_SOURCES.map((source) => source.network)),
  "ETHEREUM_SEPOLIA",
];

export type WalletPayToken =
  | LayerswapRoute["token"]
  | (typeof EXTERNAL_PAY_TOKENS)[ExternalPayTokenKey]["symbol"];

export const WALLET_PAY_TOKENS: readonly WalletPayToken[] = [
  ...new Set<WalletPayToken>([
    ...LAYERSWAP_SOURCES.map((source) => source.token),
    ...Object.values(EXTERNAL_PAY_TOKENS).map((token) => token.symbol),
  ]),
];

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
): readonly LayerswapRoute[] =>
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
