import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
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

const GIFT_ASK_EVERY_MS = 3_000;
const GIFT_ASK_FOR_MS = 30_000;

interface AwaitedGift {
  readonly gameId: number;
  readonly count: number;
  readonly until: number;
}

const giftedSealCodesKey = (owner: string | null) => ["giftedSealCodes", owner] as const;
const awaitedGiftKey = (owner: string | null) => ["awaitedGiftSeal", owner] as const;

const fragmentGiftsIn = (gifts: readonly GiftedSealCode[], gameId: number): number =>
  gifts.filter((gift) => gift.gameId === gameId && isFragmentGiftEvent(gift.eventId)).length;

const isStillAwaited = (awaited: AwaitedGift | undefined, listed: GiftedSealCodesResult | undefined): boolean =>
  awaited !== undefined &&
  Date.now() < awaited.until &&
  listed?.pollable !== false &&
  fragmentGiftsIn(listed?.gifts ?? [], awaited.gameId) < awaited.count;

export const invalidateGiftedSealCodes = (queryClient: QueryClient, owner: string | null) =>
  queryClient.invalidateQueries({ queryKey: giftedSealCodesKey(owner) });

export const giftedSealPurchase = (queryClient: QueryClient, owner: string, gameId: number) => {
  const listedBefore = queryClient
    .fetchQuery({ queryKey: giftedSealCodesKey(owner), queryFn: fetchGiftedSealCodes })
    .then(
      ({ gifts }) => fragmentGiftsIn(gifts, gameId),
      () => Infinity,
    );
  return {
    awaitCode: async () => {
      const earlier = queryClient.getQueryData<AwaitedGift>(awaitedGiftKey(owner));
      const expectedBefore = earlier?.gameId === gameId ? earlier.count : 0;
      queryClient.setQueryData<AwaitedGift>(awaitedGiftKey(owner), {
        gameId,
        count: Math.max(await listedBefore, expectedBefore) + 1,
        until: Date.now() + GIFT_ASK_FOR_MS,
      });
      await invalidateGiftedSealCodes(queryClient, owner);
    },
  };
};

export const useGiftedSealCodes = (owner: string | null) => {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: giftedSealCodesKey(owner),
    queryFn: fetchGiftedSealCodes,
    enabled: owner !== null,
    refetchInterval: ({ state }) =>
      isStillAwaited(queryClient.getQueryData<AwaitedGift>(awaitedGiftKey(owner)), state.data)
        ? GIFT_ASK_EVERY_MS
        : false,
    retry: false,
  });
};

export const giftSealShareUrl = (code: string): string => {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return `${origin}/shop?code=${encodeURIComponent(code)}`;
};
