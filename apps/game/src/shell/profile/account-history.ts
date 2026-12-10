import { useQuery } from "@tanstack/react-query";

import { identityClient } from "@/hooks/context/identity-session";

export const useAccountHistory = (owner: string | null) =>
  useQuery({
    queryKey: ["accountHistory", owner] as const,
    queryFn: () => identityClient.accountHistory(),
    enabled: owner !== null,
  });
