import type { FragmentSpendCommand } from "@bibliothecadao/eternum";
import { useQueryClient } from "@tanstack/react-query";

import type { SealCall } from "@/hooks/store/use-actions-in-flight";
import { paySealOnce, useSealPayment } from "@/hooks/store/use-seal-payment";

import { invalidateGiftedSealCodes } from "../play/gifted-seal-codes";
import type { FragmentTill } from "./shop-orders";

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

export const useSealFragments = ({ game, owner, holdings, send }: FragmentTill): SealFragments | null => {
  const queryClient = useQueryClient();
  const { sending, refused: failed } = useSealPayment(game?.gameId ?? null);
  if (!game || holdings.fragments === null) return null;

  const buy = async (call: SealCall) => {
    await paySealOnce(game.gameId, call, async () => {
      await send((calls, signer) => calls[call]({ signer }), failed !== null);
      return call;
    }).then(
      (sent) => {
        if (sent === "buy_gift_seal") void invalidateGiftedSealCodes(queryClient, owner);
      },
      () => undefined,
    );
  };
  return { sending, failed, sold: (call) => holdings.sold.has(SEAL_CALL_COMMAND[call]), buy };
};
