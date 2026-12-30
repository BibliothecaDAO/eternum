import { skipToken, useQuery } from "@tanstack/react-query";

import {
  isJoinRefused,
  joinAgainMs,
  joinGameplayAccount,
  reportJoinFailure,
} from "@/hooks/context/gameplay-account-sync";
import { openDirectoryShard } from "@/runtime/world/shards";

const openAccountAhead = async (realmsId: string): Promise<boolean> => {
  try {
    const shard = await openDirectoryShard();
    if (shard) await joinGameplayAccount(shard, realmsId);
    return shard !== null;
  } catch (error) {
    reportJoinFailure(error);
    throw error;
  }
};

export const useAccountAhead = (registered: string | null): void => {
  useQuery({
    queryKey: ["accountAhead", registered],
    queryFn: registered === null ? skipToken : () => openAccountAhead(registered),
    staleTime: Infinity,
    retry: (_, error) => !isJoinRefused(error),
    retryDelay: joinAgainMs,
  });
};
