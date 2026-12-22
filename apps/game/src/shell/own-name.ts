import { unclaimedPlayerName } from "@bibliothecadao/eternum";
import { UNCLAIMED_NAME } from "@bibliothecadao/types";
import type { Session } from "@realms-world/identity";

import { identityUsername, useIdentitySession } from "@/hooks/context/identity-session";

import { useRealmsPlayer } from "./herald";

export const ownNameOf = (session: Session, account: string | null | undefined): string =>
  identityUsername(session) ?? (account ? unclaimedPlayerName(account) : UNCLAIMED_NAME);

export const useOwnName = (): string => {
  const identity = useIdentitySession();
  const { data: account } = useRealmsPlayer();
  return identity.status === "signed-in" ? ownNameOf(identity.session, account) : UNCLAIMED_NAME;
};
