import type { OrderIntent } from "@realms-world/identity";
import { useQuery } from "@tanstack/react-query";

import { identityClient, useIdentitySession } from "@/hooks/context/identity-session";

export const orderIntentKey = (owner: string | null) => ["orderIntent", owner] as const;

export const registeredPlayers = (members: OrderIntent["members"]) =>
  Object.values(members).reduce((sum, count) => sum + count, 0);

export const useOrderIntent = () => {
  const identity = useIdentitySession();
  const owner = identity.status === "signed-in" ? identity.session.user.realmsId : null;
  const intent = useQuery({
    queryKey: orderIntentKey(owner),
    queryFn: () => identityClient.getOrderIntent(),
    enabled: identity.status !== "loading",
  });
  return { owner, intent };
};
