import { walletEscapeOf, type WalletEscape } from "@realms-world/identity/wallet";
import { useQuery } from "@tanstack/react-query";
import { RpcError } from "starknet";

import { l2Provider } from "@/runtime/l2-rpc";
import { appQueryClient } from "@/runtime/query-client";

const READ_AGAIN_MS = 60 * 60_000;
const FRESH_FOR_MS = 10 * 60_000;
const NO_ESCAPE: WalletEscape = { status: "none", readyAt: null, newOwner: null };

const escapeKey = (address: string | null) => ["wallet-escape", address] as const;

const readWalletEscape = async (address: string): Promise<WalletEscape> => {
  try {
    return walletEscapeOf(
      await l2Provider().callContract({ contractAddress: address, entrypoint: "get_escape_and_status" }, "latest"),
    );
  } catch (error) {
    if (error instanceof RpcError && error.isType("CONTRACT_NOT_FOUND")) return NO_ESCAPE;
    console.error("wallet_escape_read_failed", error);
    throw error;
  }
};

export const useWalletEscape = (address: string | null): WalletEscape | undefined =>
  useQuery(
    {
      queryKey: escapeKey(address),
      queryFn: () => readWalletEscape(address!),
      enabled: address !== null,
      staleTime: FRESH_FOR_MS,
      refetchInterval: READ_AGAIN_MS,
      refetchOnWindowFocus: true,
    },
    appQueryClient,
  ).data;

export const readWalletEscapeAgain = (address: string) =>
  appQueryClient.invalidateQueries({ queryKey: escapeKey(address) });
