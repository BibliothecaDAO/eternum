import type { WalletStanding } from "@realms-world/identity";
import { useQuery } from "@tanstack/react-query";

import { appQueryClient } from "@/runtime/query-client";

import { useDefaultWallet } from "./default-wallet";
import { identityClient } from "./identity-session";
import { readWalletEscapeAgain } from "./wallet-escape";

const FRESH_FOR_MS = 10 * 60_000;

const standingKey = (address: string | null) => ["wallet-standing", address] as const;

export const useWalletStanding = (): { standing: WalletStanding | undefined; failed: boolean; retry: () => void } => {
  const address = useDefaultWallet().wallet?.address ?? null;
  const read = useQuery(
    {
      queryKey: standingKey(address),
      queryFn: () => identityClient.readWalletStanding(),
      enabled: address !== null,
      staleTime: FRESH_FOR_MS,
    },
    appQueryClient,
  );
  return { standing: read.data, failed: read.isError, retry: () => void read.refetch() };
};

export const readWalletStandingAgain = async (address: string): Promise<void> => {
  await Promise.all([
    appQueryClient.invalidateQueries({ queryKey: standingKey(address) }),
    readWalletEscapeAgain(address),
  ]);
};
