import { environmentL2, MAINNET_TOKENS, PUBLIC_L2_RPC_URL, valuePlaneAddress } from "@realms-world/chain";
import { constants, RpcProvider, type ProviderInterface } from "starknet";

import { valueEnvironmentOf } from "@/shell/frame/environment";

/**
 * The L2 an environment's address book may name, by that name: its chain id, its name for players, its fee (gas)
 * token and its explorer. Dev and production are both on Starknet mainnet, each with its own ledger and token.
 */
const L2_CHAINS = {
  SN_MAIN: {
    id: constants.StarknetChainId.SN_MAIN,
    label: "Starknet mainnet",
    gasToken: MAINNET_TOKENS.strk.address,
    explorer: "https://voyager.online",
  },
} as const;

const VALUE_ENVIRONMENT = valueEnvironmentOf(import.meta.env.VITE_PUBLIC_ENVIRONMENT);
const ENVIRONMENT_L2 = environmentL2(VALUE_ENVIRONMENT);

export const L2_LORDS = valuePlaneAddress("lords", VALUE_ENVIRONMENT);

/**
 * The environment's one L2, as its address book names it. The wallet connectors, the link proof, the ledger reads and
 * every other L2 read follow it; it is never inferred from what an RPC reports.
 */
export const L2_CHAIN = { name: ENVIRONMENT_L2.chain, ...L2_CHAINS[ENVIRONMENT_L2.chain] };

/**
 * The environment's one GameLedger, from the same address book; null until it is deployed there. Dev's and
 * production's share a chain and nothing else: a build only ever knows its own environment's.
 */
export const L2_LEDGER = ENVIRONMENT_L2.ledger;
export const L2_RACE_REWARDS = ENVIRONMENT_L2.raceRewards;
export const L2_LEDGER_DEPLOYMENT_BLOCK = ENVIRONMENT_L2.ledgerDeploymentBlock;

/** Whether a chain id, as a wallet or a payload gives it, is this build's L2. */
export const isL2Chain = (chainId: bigint | string): boolean => BigInt(chainId) === BigInt(L2_CHAIN.id);

/** This build's L2 through the free public endpoint: the paid Alchemy URL is never in a browser. */
export const L2_RPC_URL = PUBLIC_L2_RPC_URL;

let provider: RpcProvider | null = null;

export const l2Provider = (): RpcProvider => (provider ??= new RpcProvider({ nodeUrl: L2_RPC_URL }));

export const tokenBalanceOf = async (provider: ProviderInterface, token: string, owner: string): Promise<bigint> => {
  const [low, high] = await provider.callContract({
    contractAddress: token,
    entrypoint: "balance_of",
    calldata: [owner],
  });
  return BigInt(low) + (BigInt(high) << 128n);
};
