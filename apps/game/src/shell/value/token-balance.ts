import { useQueries, type QueryClient } from "@tanstack/react-query";
import { MAINNET_TOKENS, type MainnetToken } from "@realms-world/chain";

import { L2_LORDS, l2Provider, tokenBalanceOf } from "@/runtime/l2-rpc";

const TOKEN_BALANCE_QUERY_KEY = ["shell", "token-balance"] as const;
const READ_DEADLINE_MS = 15_000;
export const BALANCE_FRESH_MS = 30_000;

export interface WalletToken {
  readonly key: MainnetToken;
  readonly address: string;
  readonly symbol: string;
  readonly decimals: number;
}

export const WALLET_TOKENS: readonly WalletToken[] = (Object.keys(MAINNET_TOKENS) as MainnetToken[]).map((key) => ({
  key,
  ...MAINNET_TOKENS[key],
  ...(key === "lords" && { address: L2_LORDS }),
}));

const withinDeadline = <T>(read: Promise<T>): Promise<T> =>
  Promise.race([
    read,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(`no answer in ${READ_DEADLINE_MS} ms`)), READ_DEADLINE_MS),
    ),
  ]);

const spellingOf = (address: string) => BigInt(address).toString(16);

export const tokenBalanceQuery = (token: string, owner: string | null) => ({
  queryKey: [...TOKEN_BALANCE_QUERY_KEY, spellingOf(token), owner && spellingOf(owner)],
  queryFn: () =>
    withinDeadline(tokenBalanceOf(l2Provider(), token, owner!)).catch((error: unknown) => {
      console.error("token_balance_read_failed", token, error);
      throw error;
    }),
  enabled: owner !== null,
  staleTime: BALANCE_FRESH_MS,
});

export const useTokenBalances = (tokens: readonly WalletToken[], owner: string | null) =>
  useQueries({ queries: tokens.map((token) => tokenBalanceQuery(token.address, owner)) });

export const invalidateWalletBalances = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({ queryKey: TOKEN_BALANCE_QUERY_KEY });
