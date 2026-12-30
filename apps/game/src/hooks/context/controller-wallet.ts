import { isControllerClass } from "@realms-world/identity";
import { skipToken, useQuery } from "@tanstack/react-query";

import { l2Provider } from "@/runtime/l2-rpc";

export const useControllerWallet = (address: string | null): boolean | undefined => {
  const result = useQuery({
    queryKey: ["controller-wallet", address],
    queryFn: address ? async () => isControllerClass(await l2Provider().getClassHashAt(address, "latest")) : skipToken,
    retry: false,
    staleTime: 60_000,
  });
  if (!address || result.isError) return false;
  return result.data;
};
