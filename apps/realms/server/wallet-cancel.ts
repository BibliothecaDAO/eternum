import { walletExecutionHash, type WalletExecution } from "@realms-world/guardian";
import {
  isPasskeyOwnerSignature,
  isRecoveryStanding,
  WALLET_RECOVERY,
  type WalletEscape,
} from "@realms-world/identity/wallet";
import { hash } from "starknet";

import { ownerOf, readDefaultWalletAt, type DefaultWalletRow } from "./default-wallets";
import type { WalletCall } from "./wallet-convert";

const CANCEL_SELECTOR = BigInt(hash.getSelectorFromName(WALLET_RECOVERY.cancel));
const SENDING_MS = 60_000;

interface CancelServices {
  db: D1Database;
  chainId: string;
  readEscape(address: string): Promise<WalletEscape>;
}

export const isCancel = (calls: readonly WalletCall[]): boolean =>
  calls.length === 1 && BigInt(calls[0]!.selector) === CANCEL_SELECTOR && calls[0]!.calldata.length === 0;

export const recoveringWallet = async (
  services: CancelServices,
  address: string,
  signed: (row: DefaultWalletRow) => boolean = () => true,
): Promise<DefaultWalletRow | null> => {
  const row = await readDefaultWalletAt(services.db, address);
  if (!row || !signed(row)) return null;
  return isRecoveryStanding(await services.readEscape(row.address)) ? row : null;
};

export const isSignedByOwner = (
  row: DefaultWalletRow,
  chainId: string,
  execution: WalletExecution,
  ownerSignature: readonly string[],
): boolean =>
  isPasskeyOwnerSignature(ownerOf(row), walletExecutionHash(chainId, row.address, execution), ownerSignature);

type CancelClaim = { kind: "claimed" } | { kind: "sending" } | { kind: "sent"; transactionHash: string };

export const claimCancel = async (db: D1Database, realmsId: string, nonce: string): Promise<CancelClaim> => {
  const now = Date.now();
  const claimed = await db
    .prepare(
      `INSERT INTO wallet_cancels (realms_id, nonce, sent_at) VALUES (?1, ?2, ?3)
       ON CONFLICT (realms_id, nonce) DO UPDATE SET sent_at = ?3, transaction_hash = NULL WHERE sent_at <= ?4`,
    )
    .bind(realmsId, nonce, now, now - SENDING_MS)
    .run();
  if (claimed.meta.changes === 1) return { kind: "claimed" };
  const held = await db
    .prepare(`SELECT transaction_hash FROM wallet_cancels WHERE realms_id = ? AND nonce = ?`)
    .bind(realmsId, nonce)
    .first<{ transaction_hash: string | null }>();
  return held?.transaction_hash ? { kind: "sent", transactionHash: held.transaction_hash } : { kind: "sending" };
};

export const recordCancel = (db: D1Database, realmsId: string, nonce: string, transactionHash: string) =>
  db
    .prepare(`UPDATE wallet_cancels SET transaction_hash = ? WHERE realms_id = ? AND nonce = ?`)
    .bind(transactionHash, realmsId, nonce)
    .run();

export const releaseCancel = (db: D1Database, realmsId: string, nonce: string) =>
  db.prepare(`DELETE FROM wallet_cancels WHERE realms_id = ? AND nonce = ?`).bind(realmsId, nonce).run();
