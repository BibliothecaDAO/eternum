import { useQuery, type QueryClient } from "@tanstack/react-query";

import { environmentLedger, lordsOf } from "./ledger";

export type WalletFunds = { token: string; balance: bigint };

const WALLET_FUNDS_QUERY_KEY = ["shell", "wallet-funds"] as const;
const READ_DEADLINE_MS = 15_000;

const withinDeadline = <T>(read: Promise<T>): Promise<T> =>
  Promise.race([
    read,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(`no answer in ${READ_DEADLINE_MS} ms`)), READ_DEADLINE_MS),
    ),
  ]);

export const TOKEN_BALANCE_QUERY_KEY = ["shell", "token-balance"] as const;

export const invalidateWalletBalances = (queryClient: QueryClient) =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: WALLET_FUNDS_QUERY_KEY }),
    queryClient.invalidateQueries({ queryKey: TOKEN_BALANCE_QUERY_KEY }),
  ]);

export const useWalletFunds = (owner: string | null) => {
  const ledger = environmentLedger();
  return useQuery({
    queryKey: [...WALLET_FUNDS_QUERY_KEY, owner],
    queryFn: async (): Promise<WalletFunds> => {
      try {
        return await withinDeadline(
          (async () => {
            const token = await ledger!.lordsToken();
            const balance = await ledger!.balanceOf(token, owner!);
            return { token, balance };
          })(),
        );
      } catch (error) {
        console.error("lords_balance_read_failed", error);
        throw error;
      }
    },
    enabled: owner !== null && ledger !== null,
    staleTime: 30_000,
    refetchInterval: 30_000,
    retry: 1,
  });
};

export type LordsReading = number | "reading" | "failed";

export const useLordsBalance = (owner: string | null) => {
  const funds = useWalletFunds(owner);
  if (owner === null) return { owner, lords: null, reading: null as LordsReading | null };
  const lords = funds.data ? lordsOf(funds.data.balance) : null;
  const unreadable = funds.isError || environmentLedger() === null;
  const reading: LordsReading = lords ?? (unreadable ? "failed" : "reading");
  return { owner, lords, reading };
};
