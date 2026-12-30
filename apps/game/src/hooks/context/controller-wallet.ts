import { isControllerClass } from "@realms-world/identity";
import { useQuery } from "@tanstack/react-query";

import { l2Provider } from "@/runtime/l2-rpc";
import { appQueryClient } from "@/runtime/query-client";

export const useControllerWallet = (address: string | null) => {
  const result = useQuery(
    {
      queryKey: ["controller-wallet", address],
      enabled: !!address,
      queryFn: async () => !!address && isControllerClass(await l2Provider().getClassHashAt(address, "latest")),
      retry: false,
      staleTime: 60_000,
    },
    appQueryClient,
  );
  return address && result.isPending ? undefined : result.isSuccess && result.data;
};
