import { playerAccountOn, type AccountChain } from "@realms-world/identity/account";

import type { IdentityEnv } from "./env";

type AccountEnv = Pick<IdentityEnv, "DB" | "GUARDIAN">;

export const listedAccountChain = async (env: AccountEnv): Promise<AccountChain | null> => {
  const [row, guardianPublicKey] = await Promise.all([
    env.DB.prepare('SELECT "chainId", "accountClassHash", "gamesAddress" FROM "shards"').first<{
      chainId: string;
      accountClassHash: string;
      gamesAddress: string | null;
    }>(),
    env.GUARDIAN.devicePublicKey(),
  ]);
  if (!row) return null;
  const { chainId, accountClassHash, gamesAddress } = row;
  return { chainId, accountClassHash, guardianPublicKey, contracts: gamesAddress ? { games: gamesAddress } : {} };
};

export const playerAccounts = (env: AccountEnv) => {
  let listed: Promise<AccountChain | null> | undefined;
  return async (realmsId: string) => {
    const chain = await (listed ??= listedAccountChain(env));
    if (!chain) throw new Error("no_listed_chain");
    return playerAccountOn(chain, realmsId);
  };
};
