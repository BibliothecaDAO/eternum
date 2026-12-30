import { defaultWalletDeployment } from "@realms-world/identity/wallet";
import type { PasskeyOwner } from "@realms-world/identity/wallet";

/**
 * An account's default wallet as `default_wallets` keeps it (migration 0028): its address, the passkey key it was
 * deployed with, and the passkey that owns it today, with the origin and relying party both were made on.
 */
export interface DefaultWalletRow {
  realms_id: string;
  address: string;
  deploy_key_x: string;
  credential_id: string;
  public_key_x: string;
  origin: string;
  rp_id: string;
  deploy_guardian_key: string | null;
  guardian_key: string | null;
}

export const WALLET_COLUMN_NAMES = [
  "realms_id",
  "address",
  "deploy_key_x",
  "credential_id",
  "public_key_x",
  "origin",
  "rp_id",
  "deploy_guardian_key",
  "guardian_key",
] as const satisfies readonly (keyof DefaultWalletRow)[];
const WALLET_COLUMNS = WALLET_COLUMN_NAMES.join(", ");

export const readDefaultWallet = (db: D1Database, realmsId: string) =>
  db
    .prepare(`SELECT ${WALLET_COLUMNS} FROM default_wallets WHERE realms_id = ?`)
    .bind(realmsId)
    .first<DefaultWalletRow>();

export const readDefaultWalletAt = (db: D1Database, address: string) =>
  db
    .prepare(`SELECT ${WALLET_COLUMNS} FROM default_wallets WHERE address = ?`)
    .bind(`0x${BigInt(address).toString(16)}`)
    .first<DefaultWalletRow>();

/** The passkey that owns the wallet today, as the account's signer names it. */
export const ownerOf = (row: DefaultWalletRow): PasskeyOwner => ({
  origin: row.origin,
  rpId: row.rp_id,
  publicKeyX: row.public_key_x,
});

export const walletDeploymentOf = (row: DefaultWalletRow, firstCoSigner: string) =>
  defaultWalletDeployment(
    { ...ownerOf(row), publicKeyX: row.deploy_key_x },
    row.deploy_guardian_key ?? firstCoSigner,
    row.realms_id,
  );
