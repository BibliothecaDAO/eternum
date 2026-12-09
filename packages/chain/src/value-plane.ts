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

export const EVM_NATIVE_TOKEN = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";

export interface ExternalPayToken {
  readonly key: ExternalPayTokenKey;
  readonly symbol: string;
  readonly decimals: number;
  readonly address: string;
}

export interface EvmPaymentRail {
  readonly chainId: AllowedEvmPaymentChainId;
  readonly treasury: string;
  readonly tokens: readonly ExternalPayToken[];
}

type AddressBook = Partial<Record<ValuePlaneContract, string>> & {
  l2Chain: string;
  /** The block the ledger was deployed in, written with its address by setup. */
  ledgerDeploymentBlock?: number;
  evm?: {
    chainId?: number;
    lords?: string;
    treasury?: string;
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

export function assertAllowedEvmPaymentChain(
  chainId: number,
  expectedChainId: AllowedEvmPaymentChainId,
): asserts chainId is AllowedEvmPaymentChainId {
  if (chainId !== expectedChainId) {
    throw new Error(
      `Unsupported EVM payment chainId ${chainId}: expected ${expectedChainId}`,
    );
  }
}

export const evmPaymentRail = (
  environment: ValueEnvironment,
): EvmPaymentRail | null => {
  const { addresses, path } = addressBook(environment);
  const expectedChainId = EVM_PAYMENT_CHAINS[environment];
  const rail = addresses.evm;
  if (!rail) return null;
  if (typeof rail.chainId !== "number") {
    throw new Error(
      `contracts/common/addresses/${path} has an evm payment rail without its chainId`,
    );
  }
  assertAllowedEvmPaymentChain(rail.chainId, expectedChainId);
  const addressOf = (field: "treasury" | ExternalPayTokenKey) => {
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
    tokens: RAIL_PAY_TOKENS.evm.map((key) => ({
      key,
      ...EXTERNAL_PAY_TOKENS[key],
      address: addressOf(key),
    })),
  };
};
