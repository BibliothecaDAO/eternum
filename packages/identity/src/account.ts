import { computeHashOnElements, keccak, poseidonHashMany } from "@scure/starknet";

/**
 * The arithmetic of a Realms account, shared by the identity Worker, the guardian, the launch Worker and every tool
 * that approves devices under its own guardian. It uses @scure/starknet, which the game already ships, so importing it
 * adds no second Starknet library, and its own entry keeps it off the identity client's import path.
 */

/** One device change on one Realms account on one chain, as `RealmsAccount` checks it. */
export interface DeviceChange {
  chainId: string;
  account: string;
  action: "ADD" | "REVOKE";
  deviceKey: string;
  counter: number;
}

const shortString = (text: string): bigint =>
  BigInt(`0x${[...text].map((character) => character.charCodeAt(0).toString(16).padStart(2, "0")).join("")}`);

const toHex = (value: bigint | string): string => `0x${BigInt(value).toString(16)}`;

const CONTRACT_ADDRESS_PREFIX = shortString("STARKNET_CONTRACT_ADDRESS");
const ADDRESS_BOUND = 2n ** 251n - 256n;
const DEVICE_CHANGE = shortString("REALMS_DEVICE_CHANGE");
const REALMS_BOT = shortString("REALMS_BOT");

export const SEASON_ONE_ACCOUNT_CLASS_HASH = "0x1ffd39db9ba75ad861fbf5bdaaabdf5b2198a20f2f69c901d4c9a75de7eca52";
const FIRST_CLASS_OF_PERMANENT_CHAINS = {
  REALMS: "0xa5a7e66559da5b0e8a9f150ac295bd4dea8e271eb6dfa440b9d321367f9693",
  REALMS_DEV: "0xa5a7e66559da5b0e8a9f150ac295bd4dea8e271eb6dfa440b9d321367f9693",
};
const PERMANENT_CHAINS = new Map(
  Object.entries(FIRST_CLASS_OF_PERMANENT_CHAINS).map(([name, accountClass]) => [shortString(name), accountClass]),
);

export const isPermanentChain = (chainId: string) => PERMANENT_CHAINS.has(BigInt(chainId));

export const firstAccountClassOn = (chainId: string) =>
  PERMANENT_CHAINS.get(BigInt(chainId)) ?? SEASON_ONE_ACCOUNT_CLASS_HASH;

export interface AccountChain {
  chainId: string;
  accountClassHash: string;
  guardianPublicKey: string;
  contracts: Record<string, string>;
}

export const accountApproverOn = (chain: AccountChain): string => {
  if (!isPermanentChain(chain.chainId)) return chain.guardianPublicKey;
  if (!chain.contracts.games) throw new Error("permanent_chain_without_games");
  return chain.contracts.games;
};

export const playerAccountOn = (chain: AccountChain, realmsId: string): string =>
  realmsAccountAddress(realmsId, chain.accountClassHash, accountApproverOn(chain));

export const realmsAccountAddress = (realmsId: string, classHash: string, approver: string): string =>
  counterfactualAddress(realmsId, classHash, [realmsId, approver]);

/** Where a contract deployed from no deployer lands: Starknet's address of salt, class and constructor calldata. */
export const counterfactualAddress = (salt: string, classHash: string, calldata: readonly string[]): string => {
  const constructorHash = computeHashOnElements([...calldata]);
  const address = computeHashOnElements([CONTRACT_ADDRESS_PREFIX, 0n, salt, classHash, constructorHash]);
  // Pedersen over felts returns a hex string; the declared union also admits bytes.
  return toHex(BigInt(address as string) % ADDRESS_BOUND);
};

/**
 * The Realms id of an operator or harness bot: Poseidon over exactly two felts, `'REALMS_BOT'` and the bot's label. A
 * player's Realms id is Poseidon over a serialized ByteArray, which is never fewer than three felts, so no bot id is
 * computed from the same input as any player's, and the operator's approvals can never reach a player's account.
 */
export const KEY_ACCOUNT_CLASS_HASH = "0x540d7f5ec7ecf317e68d48564934cb99259781b1ee3cedbbc37ec5337f8e688";

export const keyAccountDeployment = (publicKey: string) => {
  const salt = toHex(publicKey);
  return {
    address: counterfactualAddress(salt, KEY_ACCOUNT_CLASS_HASH, [salt]),
    class_hash: KEY_ACCOUNT_CLASS_HASH,
    salt,
    calldata: [salt],
    version: 1 as const,
  };
};

export const botRealmsId = (label: string): string => toHex(poseidonHashMany([REALMS_BOT, BigInt(label)]));

/** `device_change_hash` in contracts/l3/player-account/src/realms_account.cairo: what a guardian signs. */
export const deviceChangeHash = (change: DeviceChange): string =>
  toHex(
    poseidonHashMany([
      DEVICE_CHANGE,
      BigInt(change.chainId),
      BigInt(change.account),
      shortString(change.action),
      BigInt(change.deviceKey),
      BigInt(change.counter),
    ]),
  );

export const creditIdOf = (senderId: string): bigint => keccak(new TextEncoder().encode(senderId));
