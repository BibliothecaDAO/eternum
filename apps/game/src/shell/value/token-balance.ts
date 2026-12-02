import { l2Provider } from "@/runtime/l2-rpc";
import { tokenBalanceOf } from "@/ui/modules/identity/wallet-send";

import { TOKEN_BALANCE_QUERY_KEY } from "./use-lords-balance";

export const tokenBalanceQuery = (token: string, owner: string) => ({
  queryKey: [...TOKEN_BALANCE_QUERY_KEY, BigInt(token).toString(16), owner],
  queryFn: () =>
    tokenBalanceOf(l2Provider(), token, owner).catch((error: unknown) => {
      console.error("token_balance_read_failed", token, error);
      throw error;
    }),
});
