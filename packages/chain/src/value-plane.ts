import type { WalletPayNetwork } from "./layerswap";
import type { ExternalPayTokenKey } from "./tokens";
import devAddresses from "../../../contracts/common/addresses/dev.json";
import productionAddresses from "../../../contracts/common/addresses/production.json";
import { EXTERNAL_PAY_TOKENS, RAIL_PAY_TOKENS } from "./tokens";

export type ValuePlaneContract =
  | "ledger"
  | "raceRewards"
  | "vault"
  | "realms"
  | "lords"
  | "mmrToken"
  | "seasonPass"
  | "villagePass"
  | "lootChests"
  | "cosmetics"
  | "treasury"
  | "veLordsBurner"
  | "shopReceiver";

export type ValueEnvironment = "staging" | "production";

const EVM_PAYMENT_CHAINS = {
  production: 1,
  staging: 11155111,
} as const satisfies Record<ValueEnvironment, number>;

export type AllowedEvmPaymentChainId =
  (typeof EVM_PAYMENT_CHAINS)[ValueEnvironment];

export const EVM_PAYMENT_NETWORKS = {
  1: "ETHEREUM_MAINNET",
  11155111: "ETHEREUM_SEPOLIA",
} as const satisfies Record<AllowedEvmPaymentChainId, WalletPayNetwork>;

export const ALLOWED_EVM_PAYMENT_CHAINS: readonly AllowedEvmPaymentChainId[] =
  Object.values(EVM_PAYMENT_CHAINS);

const SOLANA_PAYMENT_CLUSTERS = {
  production: "mainnet-beta",
  staging: "devnet",
} as const satisfies Record<ValueEnvironment, string>;

export type AllowedSolanaPaymentCluster =
  (typeof SOLANA_PAYMENT_CLUSTERS)[ValueEnvironment];

export const ALLOWED_SOLANA_PAYMENT_CLUSTERS: readonly AllowedSolanaPaymentCluster[] =
  Object.values(SOLANA_PAYMENT_CLUSTERS);

export const SPL_TOKEN_PROGRAM_ID =
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const SPL_ASSOCIATED_TOKEN_PROGRAM_ID =
  "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";
export const SPL_MEMO_PROGRAM_ID =
  "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
export const SOLANA_MEMO_PROGRAM_IDS = [
  SPL_MEMO_PROGRAM_ID,
  "Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo",
] as const;

export const EVM_NATIVE_TOKEN = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";
export const SOLANA_NATIVE_TOKEN =
  "So11111111111111111111111111111111111111112";

export interface ExternalPayToken {
  readonly key: ExternalPayTokenKey;
  readonly symbol: string;
  readonly decimals: number;
  readonly address: string;
}

export interface EvmPaymentRail {
  readonly chainId: AllowedEvmPaymentChainId;
  readonly treasury: string;
  readonly ethUsdFeed: string;
  readonly tokens: readonly ExternalPayToken[];
}

export interface SolanaPaymentRail {
  readonly cluster: AllowedSolanaPaymentCluster;
  readonly usdc: string;
  readonly treasury: string;
  readonly solUsdFeed: string;
  readonly tokens: readonly ExternalPayToken[];
}

const payTokensOf = (
  rail: keyof typeof RAIL_PAY_TOKENS,
  addresses: Partial<Record<ExternalPayTokenKey, string>>,
): ExternalPayToken[] =>
  RAIL_PAY_TOKENS[rail].flatMap((key: ExternalPayTokenKey) => {
    const address = addresses[key];
    return address ? [{ key, ...EXTERNAL_PAY_TOKENS[key], address }] : [];
  });

type AddressBook = Partial<Record<ValuePlaneContract, string>> & {
  l2Chain: string;
  /** The block the ledger was deployed in, written with its address by setup. */
  ledgerDeploymentBlock?: number;
  evm?: {
    chainId?: number;
    usdc?: string;
    lords?: string;
    treasury?: string;
    ethUsdFeed?: string;
  };
  solana?: {
    cluster?: string;
    usdc?: string;
    treasury?: string;
    solUsdFeed?: string;
  };
};

/** Dev and production share mainnet, but never select contracts by network. */
const addressBooks: Record<
  ValueEnvironment,
  { path: string; addresses: AddressBook }
> = {
  staging: { path: "dev.json", addresses: devAddresses },
  production: { path: "production.json", addresses: productionAddresses },
};

export class ValuePlaneAddressMissingError extends Error {
  constructor(
    public readonly contract: ValuePlaneContract,
    public readonly environment: ValueEnvironment,
  ) {
    super(
      `The ${environment} address for "${contract}" is not deployed yet (contracts/common/addresses/${addressBook(environment).path})`,
    );
    this.name = "ValuePlaneAddressMissingError";
  }
}

export const valuePlaneAddress = (
  contract: ValuePlaneContract,
  environment: ValueEnvironment,
): string => {
  const value = deployedOrNull(contract, environment);
  if (value === null)
    throw new ValuePlaneAddressMissingError(contract, environment);
  return value;
};

export const veLordsBurnerOf = (environment: ValueEnvironment): string | null =>
  deployedOrNull("veLordsBurner", environment);

export const shopReceiverOf = (environment: ValueEnvironment): string | null =>
  deployedOrNull("shopReceiver", environment);

export const isVeLordsBurner = (address: string): boolean =>
  Object.values(addressBooks).some(
    ({ addresses }) =>
      addresses.veLordsBurner !== undefined &&
      BigInt(addresses.veLordsBurner) === BigInt(address),
  );

export const raceRewardsBeside = (ledger: string): string => {
  const book = Object.values(addressBooks).find(
    ({ addresses }) =>
      addresses.ledger && BigInt(addresses.ledger) === BigInt(ledger),
  );
  const rewards = book?.addresses.raceRewards;
  if (!rewards || BigInt(rewards) === BigInt(0))
    throw new Error(
      `No race rewards address is written beside the ledger ${ledger} in contracts/common/addresses`,
    );
  return rewards;
};

/**
 * The block the environment's ledger was deployed in. No ledger event is older, so every scan of its history starts
 * here; a book naming a ledger without it is refused.
 */
export const ledgerDeploymentBlock = (
  environment: ValueEnvironment,
): number => {
  valuePlaneAddress("ledger", environment);
  const { addresses, path } = addressBook(environment);
  const block = addresses.ledgerDeploymentBlock;
  if (typeof block !== "number" || !Number.isSafeInteger(block) || block <= 0)
    throw new Error(
      `contracts/common/addresses/${path} names a ledger without its deployment block (ledgerDeploymentBlock)`,
    );
  return block;
};

/** One environment book supplies every build and Worker's L2 and ledger; absence never selects another book. */
export const environmentL2 = (environment: ValueEnvironment) => {
  const { addresses, path } = addressBook(environment);
  if (addresses.l2Chain !== "SN_MAIN")
    throw new Error(
      `contracts/common/addresses/${path} must name SN_MAIN (l2Chain)`,
    );
  const ledger = deployedOrNull("ledger", environment);
  return {
    network: "mainnet",
    chain: addresses.l2Chain,
    ledger,
    raceRewards: deployedOrNull("raceRewards", environment),
    ledgerDeploymentBlock:
      ledger === null ? null : ledgerDeploymentBlock(environment),
  } as const;
};

const addressBook = (environment: ValueEnvironment) => {
  if (environment !== "staging" && environment !== "production")
    throw new Error("ENVIRONMENT must be staging or production");
  return addressBooks[environment];
};

const deployedOrNull = (
  contract: ValuePlaneContract,
  environment: ValueEnvironment,
): string | null => {
  const value = addressBook(environment).addresses[contract];
  return value && BigInt(value) !== BigInt(0) ? value : null;
};

const EVM_ADDRESS_PATTERN = /^0x[0-9a-fA-F]{40}$/;
const SOLANA_ADDRESS_PATTERN = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

const ALLOWED_EVM_CHAIN_SET = new Set<number>(ALLOWED_EVM_PAYMENT_CHAINS);
const ALLOWED_SOLANA_CLUSTER_SET = new Set<string>(
  ALLOWED_SOLANA_PAYMENT_CLUSTERS,
);

export const isAllowedEvmPaymentChain = (
  chainId: number,
): chainId is AllowedEvmPaymentChainId => ALLOWED_EVM_CHAIN_SET.has(chainId);

export const isTestnetEvmPaymentChain = (
  chainId: AllowedEvmPaymentChainId,
): boolean => chainId !== EVM_PAYMENT_CHAINS.production;

export const isAllowedSolanaPaymentCluster = (
  cluster: string,
): cluster is AllowedSolanaPaymentCluster =>
  ALLOWED_SOLANA_CLUSTER_SET.has(cluster);

export const isTestnetSolanaPaymentCluster = (
  cluster: AllowedSolanaPaymentCluster,
): boolean => cluster !== SOLANA_PAYMENT_CLUSTERS.production;

export function assertAllowedEvmPaymentChain(
  chainId: number,
  expectedChainId: AllowedEvmPaymentChainId,
): asserts chainId is AllowedEvmPaymentChainId {
  if (!isAllowedEvmPaymentChain(chainId) || chainId !== expectedChainId) {
    throw new Error(
      `Unsupported EVM payment chainId ${chainId}: expected ${expectedChainId}`,
    );
  }
}

export const evmPaymentRail = (
  environment: ValueEnvironment,
): EvmPaymentRail => {
  const { addresses, path } = addressBook(environment);
  const expectedChainId = EVM_PAYMENT_CHAINS[environment];
  const rail = addresses.evm;
  if (!rail || typeof rail.chainId !== "number") {
    throw new Error(
      `contracts/common/addresses/${path} is missing evm payment configuration`,
    );
  }
  assertAllowedEvmPaymentChain(rail.chainId, expectedChainId);
  const addressOf = (field: "usdc" | "treasury" | "ethUsdFeed" | "lords") => {
    const value = rail[field];
    if (!value || !EVM_ADDRESS_PATTERN.test(value) || BigInt(value) === 0n) {
      throw new Error(
        `contracts/common/addresses/${path} has an invalid evm.${field} address`,
      );
    }
    return value;
  };
  return {
    chainId: expectedChainId,
    treasury: addressOf("treasury"),
    ethUsdFeed: addressOf("ethUsdFeed"),
    tokens: payTokensOf("evm", {
      usdc: addressOf("usdc"),
      eth: EVM_NATIVE_TOKEN,
      ...(rail.lords === undefined ? {} : { lords: addressOf("lords") }),
    }),
  };
};

export const solanaPaymentRail = (
  environment: ValueEnvironment,
): SolanaPaymentRail => {
  const { addresses, path } = addressBook(environment);
  const expectedCluster = SOLANA_PAYMENT_CLUSTERS[environment];
  const rail = addresses.solana;
  if (!rail || rail.cluster !== expectedCluster) {
    throw new Error(
      `contracts/common/addresses/${path} must configure solana cluster ${expectedCluster}`,
    );
  }
  if (!rail.usdc || !SOLANA_ADDRESS_PATTERN.test(rail.usdc)) {
    throw new Error(
      `contracts/common/addresses/${path} has an invalid solana.usdc address`,
    );
  }
  if (!rail.treasury || !SOLANA_ADDRESS_PATTERN.test(rail.treasury)) {
    throw new Error(
      `contracts/common/addresses/${path} has an invalid solana.treasury address`,
    );
  }
  if (!rail.solUsdFeed || !SOLANA_ADDRESS_PATTERN.test(rail.solUsdFeed)) {
    throw new Error(
      `contracts/common/addresses/${path} has an invalid solana.solUsdFeed address`,
    );
  }
  return {
    cluster: expectedCluster,
    usdc: rail.usdc,
    treasury: rail.treasury,
    solUsdFeed: rail.solUsdFeed,
    tokens: payTokensOf("solana", {
      usdc: rail.usdc,
      sol: SOLANA_NATIVE_TOKEN,
    }),
  };
};
