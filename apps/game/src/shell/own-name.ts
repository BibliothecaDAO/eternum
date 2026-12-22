import { unclaimedPlayerName } from "@bibliothecadao/eternum";
import { UNCLAIMED_NAME } from "@bibliothecadao/types";

import { identityUsername, useIdentitySessionStore } from "@/hooks/context/identity-session";

import { useRealmsPlayer } from "./herald";

export const useOwnName = (): string => {
  const chosen = useIdentitySessionStore(({ session }) => identityUsername(session));
  const { data: account } = useRealmsPlayer();
  return chosen ?? (account ? unclaimedPlayerName(account) : UNCLAIMED_NAME);
};
