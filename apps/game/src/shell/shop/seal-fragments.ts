import type { FragmentSpendCommand } from "@bibliothecadao/eternum";
import { useQueryClient } from "@tanstack/react-query";

import type { SealCall } from "@/hooks/store/use-actions-in-flight";
import { paySealOnce, useSealPayment } from "@/hooks/store/use-seal-payment";

import { sendGameOrder } from "../game-order";
import { useAwaitDirectoryBlock, useDirectory } from "../herald";
import { invalidateGiftedSealCodes } from "../play/gifted-seal-codes";
import { useShopGameEntry, type ShopGameRef } from "./fragment-payment";

export interface SealFragments {
  readonly fragments: number;
  readonly sending: SealCall | null;
  readonly failed: SealCall | null;
  readonly sold: (call: SealCall) => boolean;
  readonly buy: (call: SealCall) => Promise<void>;
}

const SEAL_CALL_COMMAND = {
  buy_seal: "BuySeal",
  buy_gift_seal: "BuyGiftSeal",
} as const satisfies Record<SealCall, FragmentSpendCommand>;

export const useSealFragments = (game: ShopGameRef | null, owner: string): SealFragments | null => {
  const directory = useDirectory();
  const awaitDirectoryBlock = useAwaitDirectoryBlock();
  const queryClient = useQueryClient();
  const state = useShopGameEntry(game)?.player_state;
  const fragments = state?.fragments ?? null;
  const spends = state?.fragment_spends ?? [];
  const { sending, refused: failed } = useSealPayment(game?.gameId ?? null);
  if (!game || fragments === null) return null;

  const buy = async (call: SealCall) => {
    await paySealOnce(game.gameId, call, () => sendSealCall(game, owner, call, failed !== null)).then(
      (sent) => {
        if (sent === null) return;
        if (sent.block === null) void directory.refetch();
        else awaitDirectoryBlock(sent.block);
        if (call === "buy_gift_seal") void invalidateGiftedSealCodes(queryClient, owner);
      },
      () => undefined,
    );
  };
  return { fragments, sending, failed, sold: (call) => spends.includes(SEAL_CALL_COMMAND[call]), buy };
};

const sendSealCall = async (game: ShopGameRef, realmsId: string, call: SealCall, retrying: boolean) => ({
  block: await sendGameOrder(game, realmsId, retrying, (client, signer) => client.setup.systemCalls[call]({ signer })),
});
