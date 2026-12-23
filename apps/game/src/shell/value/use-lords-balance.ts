import { useQuery } from "@tanstack/react-query";

import { L2_LORDS } from "@/runtime/l2-rpc";

import { BALANCE_FRESH_MS, tokenBalanceQuery } from "./token-balance";

export type LordsReading = bigint | "reading" | "failed";

export const useLordsBalance = (owner: string | null) => {
  const { data, isError } = useQuery({
    ...tokenBalanceQuery(L2_LORDS, owner),
    refetchInterval: ({ state }) => state.status === "error" && BALANCE_FRESH_MS,
  });
  if (owner === null) return { owner, lords: null, reading: null as LordsReading | null };
  const reading: LordsReading = data ?? (isError ? "failed" : "reading");
  return { owner, lords: data ?? null, reading };
};
