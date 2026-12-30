import { deviceChangeHash, type DeviceChange } from "@realms-world/identity/account";
import {
  backupAddCall,
  backupRemoveCall,
  callsMatch,
  coSignerReplacement,
  WALLET_RECOVERY,
} from "@realms-world/identity/wallet";
import { ec, hash, num, OutsideExecutionTypesV2, typedData } from "starknet";

export interface GuardianSignature {
  r: string;
  s: string;
}

export interface GuardianKeys {
  wallet: string;
  walletReplacement?: string;
  device: string;
}

/** One call of an outside execution, as the account receives it. */
export interface WalletCall {
  to: string;
  selector: string;
  calldata: string[];
}

/** A default wallet's SNIP-9 v2 outside execution: who may submit it, its nonce, its time window and its calls. */
export interface WalletExecution {
  caller: string;
  nonce: string;
  executeAfter: string;
  executeBefore: string;
  calls: WalletCall[];
}

export class WalletSelfCallError extends Error {
  constructor() {
    super("wallet_self_call");
  }
}

export class UnknownCoSignerError extends Error {
  constructor() {
    super("unknown_co_signer");
  }
}

const RECOVERY_SELECTORS = new Set(
  Object.values(WALLET_RECOVERY).map((entrypoint) => BigInt(hash.getSelectorFromName(entrypoint))),
);

/** Calls to the wallet itself, refused unless the execution is a single recovery step. */
const isRefusedSelfCall = (wallet: string, calls: WalletCall[]) => {
  const selfCalls = calls.filter((call) => BigInt(call.to) === BigInt(wallet));
  if (selfCalls.length === 0) return false;
  return calls.length !== 1 || !RECOVERY_SELECTORS.has(BigInt(selfCalls[0]!.selector));
};

/**
 * What the guardian offers the identity Worker: its public key, a signature over a device change, and its co-signature
 * on a default wallet's outside execution. Nothing else.
 */
export interface Guardian {
  publicKey(): Promise<string>;
  replacementKey(): Promise<string | null>;
  devicePublicKey(): Promise<string>;
  signDeviceChange(change: DeviceChange): Promise<GuardianSignature>;
  signWalletExecution(
    chainId: string,
    wallet: string,
    execution: WalletExecution,
    coSigner?: string,
    backup?: string,
  ): Promise<GuardianSignature>;
}

const isBackupChange = (wallet: string, calls: WalletCall[], backup: string | undefined) =>
  backup !== undefined &&
  [backupAddCall, backupRemoveCall].some((change) => callsMatch(calls, [change(wallet, backup)], null));

export const createGuardian = (keys: GuardianKeys): Guardian => {
  const sign = (digest: string, privateKey: string): GuardianSignature => {
    const signature = ec.starkCurve.sign(digest, privateKey);
    return { r: num.toHex(signature.r), s: num.toHex(signature.s) };
  };
  const first = ec.starkCurve.getStarkKey(keys.wallet);
  const replacement = keys.walletReplacement ? ec.starkCurve.getStarkKey(keys.walletReplacement) : null;
  const keyOf = (coSigner: string) => {
    if (BigInt(coSigner) === BigInt(first)) return keys.wallet;
    if (replacement !== null && BigInt(coSigner) === BigInt(replacement)) return keys.walletReplacement!;
    throw new UnknownCoSignerError();
  };
  const isReplacement = (wallet: string, calls: WalletCall[]) =>
    replacement !== null && callsMatch(calls, [coSignerReplacement(wallet, first, replacement)], null);
  return {
    publicKey: async () => first,
    replacementKey: async () => replacement,
    devicePublicKey: async () => ec.starkCurve.getStarkKey(keys.device),
    signDeviceChange: async (change) => sign(deviceChangeHash(change), keys.device),
    signWalletExecution: async (chainId, wallet, execution, coSigner = first, backup) => {
      const { calls } = execution;
      if (isRefusedSelfCall(wallet, calls) && !isReplacement(wallet, calls) && !isBackupChange(wallet, calls, backup))
        throw new WalletSelfCallError();
      return sign(walletExecutionHash(chainId, wallet, execution), keyOf(coSigner));
    },
  };
};

export const walletExecutionHash = (chainId: string, wallet: string, execution: WalletExecution): string =>
  typedData.getMessageHash(walletExecutionMessage(chainId, execution), wallet);

/** The SNIP-12 message `execute_from_outside_v2` checks (argent-contracts-starknet `outside_execution_hash.cairo`). */
export const walletExecutionMessage = (chainId: string, execution: WalletExecution) => ({
  types: OutsideExecutionTypesV2,
  primaryType: "OutsideExecution",
  domain: { name: "Account.execute_from_outside", version: "2", chainId, revision: "1" },
  message: {
    Caller: execution.caller,
    Nonce: execution.nonce,
    "Execute After": execution.executeAfter,
    "Execute Before": execution.executeBefore,
    Calls: execution.calls.map((call) => ({ To: call.to, Selector: call.selector, Calldata: call.calldata })),
  },
});
