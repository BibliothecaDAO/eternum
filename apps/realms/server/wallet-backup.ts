import { backupProofMessage, EVM_WALLET_PATTERN } from "@realms-world/identity";
import {
  backupAddCall,
  backupOf,
  backupRemoveCall,
  callsMatch,
  isEscapeStanding,
  type WalletEscape,
} from "@realms-world/identity/wallet";
import { hash, RpcError, type ProviderInterface } from "starknet";
import type { Hex } from "viem";

import { watchBackup } from "./wallet-backup-watch";
import type { DefaultWalletRow } from "./default-wallets";
import type { WalletCall } from "./wallet-convert";
import { keySigned } from "./wallet-signatures";

export type BackupNoticeKind = "backup-added" | "backup-removed";

export interface BackupChange {
  kind: BackupNoticeKind;
  backup: string;
}

export interface BackupServices {
  db: D1Database;
  backupPage: string | null;
  readBackup(address: string): Promise<string | null>;
  readEscape(address: string): Promise<WalletEscape>;
}

const CHANGE_OWNERS = BigInt(hash.getSelectorFromName("change_owners"));
const ADDED_AT = 3;

export const readWalletBackup = async (provider: ProviderInterface, address: string): Promise<string | null> => {
  try {
    return backupOf(
      await provider.callContract({ contractAddress: address, entrypoint: "get_owners_info", calldata: [] }, "latest"),
    );
  } catch (error) {
    if (error instanceof RpcError && error.isType("CONTRACT_NOT_FOUND")) return null;
    throw error;
  }
};

export const backupChangeOf = async (
  services: Pick<BackupServices, "readBackup">,
  { address }: DefaultWalletRow,
  calls: readonly WalletCall[],
): Promise<BackupChange | null> => {
  const [only] = calls;
  if (!only || BigInt(only.selector) !== CHANGE_OWNERS) return null;
  const added = ethereumAddressOf(only.calldata[ADDED_AT]);
  if (added && callsMatch(calls, [backupAddCall(address, added)], null)) return { kind: "backup-added", backup: added };
  const held = await services.readBackup(address);
  return held && callsMatch(calls, [backupRemoveCall(address, held)], null)
    ? { kind: "backup-removed", backup: held }
    : null;
};

const ethereumAddressOf = (felt: string | undefined): string | null => {
  if (felt === undefined || BigInt(felt) === 0n) return null;
  const address = `0x${BigInt(felt).toString(16).padStart(40, "0")}`;
  return EVM_WALLET_PATTERN.test(address) ? address : null;
};

export const refusalOfBackup = async (services: BackupServices, { address }: DefaultWalletRow) => {
  if (services.backupPage === null) return "BACKUP_UNAVAILABLE";
  const [held, escape] = await Promise.all([services.readBackup(address), services.readEscape(address)]);
  if (held !== null) return "BACKUP_ALREADY_SET";
  return isEscapeStanding(escape) ? "RECOVERY_UNDER_WAY" : null;
};

export const isBackupProven = ({ address }: DefaultWalletRow, backup: string, proof: string | undefined) =>
  keySigned({ wallet: backup as Hex, message: backupProofMessage(address), signature: (proof ?? "0x") as Hex });

export const queueBackupNotice = async (
  db: D1Database,
  { address, realms_id }: DefaultWalletRow,
  { kind, backup }: BackupChange,
  email: string,
  nonce: string,
) => {
  const id = `${address}:${nonce}`;
  const [queued] = await db.batch([
    db
      .prepare(`INSERT OR IGNORE INTO wallet_change_notices (id, email, address, kind) VALUES (?, ?, ?, ?)`)
      .bind(id, email, backup, kind),
    ...(kind === "backup-added" ? [watchBackup(db, realms_id, Date.now())] : []),
  ]);
  return async () => {
    if (queued!.meta.changes === 1) await db.prepare(`DELETE FROM wallet_change_notices WHERE id = ?`).bind(id).run();
  };
};
