import type { Guardian } from "@realms-world/guardian";
import { starknetSignerGuid } from "@realms-world/identity/wallet";
import { RpcError, type ProviderInterface } from "starknet";

import type { DefaultWalletRow } from "./default-wallets";

export interface CoSignerServices {
  db: D1Database;
  guardian: Pick<Guardian, "publicKey" | "replacementKey" | "signWalletExecution">;
  isCoSigner(address: string, publicKey: string): Promise<boolean>;
}

export const readIsCoSigner = async (
  provider: ProviderInterface,
  address: string,
  publicKey: string,
): Promise<boolean> => {
  try {
    const [held] = await provider.callContract(
      { contractAddress: address, entrypoint: "is_guardian_guid", calldata: [starknetSignerGuid(publicKey)] },
      "latest",
    );
    return BigInt(held ?? "0") === 1n;
  } catch (error) {
    if (error instanceof RpcError && error.isType("CONTRACT_NOT_FOUND")) return false;
    throw error;
  }
};

export const coSignerOf = async ({ guardian }: Pick<CoSignerServices, "guardian">, row: DefaultWalletRow) =>
  row.guardian_key ?? (await guardian.publicKey());

export const pendingReplacement = async (services: Pick<CoSignerServices, "guardian">, row: DefaultWalletRow) => {
  const to = await services.guardian.replacementKey();
  if (to === null || to === row.guardian_key) return null;
  return { from: await coSignerOf(services, row), to };
};

export const withCurrentCoSigner = async (
  services: CoSignerServices,
  row: DefaultWalletRow,
): Promise<DefaultWalletRow> => {
  const pending = await pendingReplacement(services, row);
  if (!pending || !(await services.isCoSigner(row.address, pending.to))) return row;
  await services.db
    .prepare(`UPDATE default_wallets SET guardian_key = ? WHERE realms_id = ?`)
    .bind(pending.to, row.realms_id)
    .run();
  return { ...row, guardian_key: pending.to };
};
