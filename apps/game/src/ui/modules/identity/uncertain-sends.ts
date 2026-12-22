import { isSameStarknetAddress } from "@realms-world/identity";
import { RpcError, type ProviderInterface, type TypedData } from "starknet";

/**
 * A send whose outcome is unknown: kept from the moment its wallet is asked, since an answer can come after the panel
 * that asked closed, and through any answer that was lost (the paymaster's reply, or the receipt read). Until it is
 * known, nothing new is sent from that wallet, so the same transfer is never paid twice: a default wallet's send keeps
 * its execution, which once signed can be submitted again and runs at most once (its outside nonce); a connected
 * wallet's keeps its transaction. Kept in this browser, so it survives a closed panel or a reload.
 */
export interface UncertainSend {
  via: "passkey";
  owner: string;
  execution: TypedData;
  ownerSignature: string[] | null;
  hash: string | null;
  at: number;
  once?: boolean;
}

/** A default wallet's send its passkey has signed: the one that can be submitted, again if its answer was lost. */
export type SignedPasskeySend = UncertainSend & { ownerSignature: string[] };

/** This browser could not keep the record: nothing is sent, because a lost answer could then never be settled. */
export class UncertainSendNotKeptError extends Error {}

/** Where an uncertain send stands: it ran, it never will (with why, if the chain says), or it may still. */
type SendStanding = { kind: "landed" } | { kind: "failed"; reason: string | null } | { kind: "pending" };

const KEY = "realms.uncertain-sends";

const readAll = (): UncertainSend[] => {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? "[]") as UncertainSend[]).filter((send) => send.via === "passkey");
  } catch {
    return [];
  }
};
const writeAll = (sends: UncertainSend[]) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(sends));
  } catch (error) {
    throw new UncertainSendNotKeptError(error instanceof Error ? error.message : String(error));
  }
};

export const uncertainSendOf = (owner: string): UncertainSend | undefined =>
  readAll().find((send) => isSameStarknetAddress(send.owner, owner));

export const rememberUncertain = (send: UncertainSend) =>
  writeAll([...readAll().filter((other) => !isSameStarknetAddress(other.owner, send.owner)), send]);

export const forgetUncertain = (owner: string) =>
  writeAll(readAll().filter((send) => !isSameStarknetAddress(send.owner, owner)));

/**
 * A default wallet's execution, settled at one block: it ran if its nonce is spent there (a revert leaves it unspent);
 * unspent there with that block past its window, it never can. One block for both, so a send landing between two
 * reads can never read as "unspent, and too late". A receipt that reverted says why.
 */
export const standingOf = async (provider: ProviderInterface, send: UncertainSend): Promise<SendStanding> => {
  const message = send.execution.message as { Nonce: string; "Execute Before": string | number };
  const block = (await provider.getBlockWithTxHashes("latest")) as { block_number: number; timestamp: number };
  if (await nonceSpentAt(provider, send.owner, message.Nonce, block.block_number)) return { kind: "landed" };
  const reverted = send.hash ? await revertOf(provider, send.hash) : null;
  if (reverted !== null) return { kind: "failed", reason: reverted };
  return block.timestamp >= Number(message["Execute Before"]) ? { kind: "failed", reason: null } : { kind: "pending" };
};

/** `is_valid_outside_execution_nonce` at `block` is false once spent; a wallet not deployed yet has spent none. */
const nonceSpentAt = async (provider: ProviderInterface, wallet: string, nonce: string, block: number) => {
  try {
    const [valid] = await provider.callContract(
      { contractAddress: wallet, entrypoint: "is_valid_outside_execution_nonce", calldata: [nonce] },
      block,
    );
    return valid !== undefined && BigInt(valid) === 0n;
  } catch (error) {
    if (error instanceof RpcError && error.isType("CONTRACT_NOT_FOUND")) return false;
    throw error;
  }
};

/** A transaction's revert reason if it reverted, null if it ran or is not known yet. */
const revertOf = async (provider: ProviderInterface, hash: string): Promise<string | null> => {
  try {
    const receipt = await provider.getTransactionReceipt(hash);
    return receipt.isReverted() ? (reasonOf(receipt) ?? "") : null;
  } catch (error) {
    if (error instanceof RpcError && error.isType("TXN_HASH_NOT_FOUND")) return null;
    throw error;
  }
};

const reasonOf = (receipt: object): string | null =>
  "revert_reason" in receipt && typeof receipt.revert_reason === "string" ? receipt.revert_reason : null;
