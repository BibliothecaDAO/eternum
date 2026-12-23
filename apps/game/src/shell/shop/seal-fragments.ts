import type { FragmentSpendCommand } from "@bibliothecadao/eternum";
import { useQueryClient } from "@tanstack/react-query";

import type { SealCall } from "@/hooks/store/use-actions-in-flight";
import { paySealOnce, useSealPayment } from "@/hooks/store/use-seal-payment";

import { giftedSealPurchase } from "../play/gifted-seal-codes";
import type { FragmentTill, ShopOrderCall } from "./shop-orders";

export interface SealFragments {
  readonly sending: SealCall | null;
  readonly failed: SealCall | null;
  readonly sold: (call: SealCall) => boolean;
  readonly buy: (call: SealCall) => Promise<void>;
}

const SEAL_CALL_COMMAND = {
  buy_seal: "BuySeal",
  buy_gift_seal: "BuyGiftSeal",
} as const satisfies Record<SealCall, FragmentSpendCommand>;

const SEAL_ORDERS: Record<SealCall, ShopOrderCall> = {
  buy_seal: (systemCalls, signer) => systemCalls.buy_seal({ signer }),
  buy_gift_seal: (systemCalls, signer) => systemCalls.buy_gift_seal({ signer }),
};

export const useSealFragments = ({ game, owner, holdings, send }: FragmentTill): SealFragments | null => {
  const queryClient = useQueryClient();
  const { sending, refused: failed } = useSealPayment(game?.gameId ?? null);
  if (!game || holdings.fragments === null) return null;

  const buy = async (call: SealCall) => {
    const gift = call === "buy_gift_seal" ? giftedSealPurchase(queryClient, owner, game.gameId) : null;
    await paySealOnce(game.gameId, call, async () => {
      await send(SEAL_ORDERS[call], failed !== null);
      return call;
    }).then(
      (sent) => {
        if (sent !== null) void gift?.awaitCode();
      },
      () => undefined,
    );
  };
  return { sending, failed, sold: (call) => holdings.sold.has(SEAL_CALL_COMMAND[call]), buy };
};
