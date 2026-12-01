import { DeviceLimitError, DeviceRemovedError } from "@bibliothecadao/eternum";
import { useQueryClient } from "@tanstack/react-query";
import { create } from "zustand";

import { resolveEntryContextFromLandingSelection } from "@/game-entry/context";
import { markGameplayAccountUnavailable } from "@/hooks/context/gameplay-account-sync";
import { useAccountStore } from "@/hooks/store/use-account-store";

import { gameplaySignerFor } from "../gameplay-signer";
import { useAwaitDirectoryBlock, useDirectory } from "../herald";
import { invalidateGiftedSealCodes } from "../play/gifted-seal-codes";
import { useShopGameEntry, type ShopGameRef } from "./fragment-payment";

export type SealCall = "buy_seal" | "buy_gift_seal";

export interface SealFragments {
  readonly fragments: number;
  readonly sending: SealCall | null;
  readonly failed: SealCall | null;
  readonly buy: (call: SealCall) => Promise<void>;
}

interface SealPayment {
  readonly sending: SealCall | null;
  readonly failed: SealCall | null;
}

const NO_SEAL_PAYMENT: SealPayment = { sending: null, failed: null };

const useSealPayments = create<Record<string, SealPayment | undefined>>(() => ({}));

export const useSealFragments = (game: ShopGameRef | null, owner: string): SealFragments | null => {
  const directory = useDirectory();
  const awaitDirectoryBlock = useAwaitDirectoryBlock();
  const queryClient = useQueryClient();
  const fragments = useShopGameEntry(game)?.player_state?.fragments ?? null;
  const key = `${game?.chainId}:${game?.gameId}:${owner}`;
  const payment = useSealPayments((state) => state[key]) ?? NO_SEAL_PAYMENT;
  if (!game || fragments === null) return null;

  const buy = async (call: SealCall) => {
    const before = useSealPayments.getState()[key] ?? NO_SEAL_PAYMENT;
    if (before.sending) return;
    useSealPayments.setState({ [key]: { sending: call, failed: null } });
    await sendSealCall(game, owner, call, before.failed !== null).then(
      (block) => {
        useSealPayments.setState({ [key]: undefined });
        if (block === null) void directory.refetch();
        else awaitDirectoryBlock(block);
        if (call === "buy_gift_seal") void invalidateGiftedSealCodes(queryClient, owner);
      },
      (error: unknown) => {
        if (error instanceof DeviceRemovedError || error instanceof DeviceLimitError)
          markGameplayAccountUnavailable(error);
        useSealPayments.setState({ [key]: { sending: null, failed: call } });
      },
    );
  };
  return { fragments, ...payment, buy };
};

async function sendSealCall(game: ShopGameRef, realmsId: string, call: SealCall, retrying: boolean) {
  const [{ submitGamePayment }, signer] = await Promise.all([
    import("@/services/game-command"),
    gameplaySignerFor(game.chainId, realmsId, retrying),
  ]);
  const context = resolveEntryContextFromLandingSelection({ selection: game, intent: "play" });
  return submitGamePayment(context, (client) => {
    useAccountStore.getState().setGameplayAccount(signer, realmsId);
    return client.setup.systemCalls[call]({ signer });
  });
}
