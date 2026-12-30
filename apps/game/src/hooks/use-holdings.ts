import { useQuery } from "@tanstack/react-query";

import { useIdentitySession } from "@/hooks/context/identity-session";
import { retryTransientRead } from "@/runtime/app-api";
import { readHeldRealms } from "@/services/realm-entry";

const unevenWait = () => 1_000 + Math.random() * 2_000;

/**
 * What the signed-in account holds outside a game, read once for every screen that shows it (a game's Realm step, the
 * player's card). Each read belongs to the account, and the Realms to its linked wallet too, so another account or a
 * changed wallet in the same tab asks again and never sees the last one's.
 */

/** The Realms the account's linked wallet holds (the relay's held-Realms read); not asked without a linked wallet. */
export const useHeldRealms = () => {
  const identity = useIdentitySession();
  const session = identity.status === "signed-in" ? identity.session : null;
  const wallet = session?.user.address ?? null;
  const held = useQuery({
    queryKey: ["held-realms", session?.user.realmsId ?? null, wallet] as const,
    queryFn: readHeldRealms,
    enabled: identity.status === "signed-in" && wallet !== null,
    retry: retryTransientRead,
    retryDelay: unevenWait,
    staleTime: 60_000,
  });
  return { session, wallet, held };
};
