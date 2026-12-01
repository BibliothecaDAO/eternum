import { useEffect, useRef } from "react";
import { useQuery, type QueryClient } from "@tanstack/react-query";
import { IdentityRequestError, isFragmentGiftEvent, type GiftedSealCode } from "@realms-world/identity";

import { identityClient } from "@/hooks/context/identity-session";

export type { GiftedSealCode };

interface GiftedSealCodesResult {
  readonly gifts: readonly GiftedSealCode[];
  readonly pollable: boolean;
}

const fetchGiftedSealCodes = async (): Promise<GiftedSealCodesResult> => {
  try {
    const { gifts } = await identityClient.giftedSealCodes();
    return { gifts, pollable: true };
  } catch (error: unknown) {
    if (error instanceof IdentityRequestError && (error.status === 401 || error.status === 404)) {
      return { gifts: [], pollable: false };
    }
    throw error;
  }
};

const GIFT_POLL_MS = 3_000;
const GIFT_POLL_MAX_ATTEMPTS = 10;

const giftedSealCodesKey = (owner: string | null) => ["giftedSealCodes", owner] as const;

export const invalidateGiftedSealCodes = (queryClient: QueryClient, owner: string | null) =>
  queryClient.invalidateQueries({ queryKey: giftedSealCodesKey(owner) });

export const useGiftedSealCodes = (
  owner: string | null,
  expected?: { readonly gameId: number; readonly count: number },
) => {
  const attempts = useRef(0);
  const expectedCount = expected?.count ?? 0;
  useEffect(() => {
    attempts.current = 0;
  }, [owner, expected?.gameId, expectedCount]);
  return useQuery({
    queryKey: giftedSealCodesKey(owner),
    queryFn: async () => {
      if (expectedCount > 0) attempts.current += 1;
      return fetchGiftedSealCodes();
    },
    enabled: owner !== null,
    refetchInterval: (query) => {
      if (!expected || expected.count === 0) return false;
      if (query.state.status === "error" || !query.state.data?.pollable) return false;
      if (attempts.current >= GIFT_POLL_MAX_ATTEMPTS) return false;
      const confirmed = query.state.data.gifts.filter(
        (gift) => gift.gameId === expected.gameId && isFragmentGiftEvent(gift.eventId),
      ).length;
      return confirmed < expected.count ? GIFT_POLL_MS : false;
    },
    retry: false,
  });
};

export const giftSealShareUrl = (code: string): string => {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return `${origin}/shop?code=${encodeURIComponent(code)}`;
};
