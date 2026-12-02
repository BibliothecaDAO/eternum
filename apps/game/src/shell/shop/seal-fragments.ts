import { DeviceLimitError, DeviceRemovedError } from "@bibliothecadao/eternum";
import { useQueryClient } from "@tanstack/react-query";
import { create } from "zustand";

import { resolveEntryContextFromLandingSelection } from "@/game-entry/context";
import { markGameplayAccountUnavailable } from "@/hooks/context/gameplay-account-sync";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { holdOnce, type SealCall, useInFlight } from "@/hooks/store/use-actions-in-flight";

import { gameplaySignerFor } from "../gameplay-signer";
import { useAwaitDirectoryBlock, useDirectory } from "../herald";
import { invalidateGiftedSealCodes } from "../play/gifted-seal-codes";
import { useShopGameEntry, type ShopGameRef } from "./fragment-payment";

export interface SealFragments {
  readonly fragments: number;
  readonly sending: SealCall | null;
  readonly failed: SealCall | null;
  readonly buy: (call: SealCall) => Promise<void>;
}

const useSealRefusals = create<Record<number, SealCall | undefined>>(() => ({}));

export const useSealFragments = (game: ShopGameRef | null, owner: string): SealFragments | null => {
  const directory = useDirectory();
  const awaitDirectoryBlock = useAwaitDirectoryBlock();
  const queryClient = useQueryClient();
  const fragments = useShopGameEntry(game)?.player_state?.fragments ?? null;
  const sending = useInFlight("seal", game?.gameId ?? null) ?? null;
  const failed = useSealRefusals((state) => (game ? state[game.gameId] : undefined)) ?? null;
  if (!game || fragments === null) return null;

  const refused = (call: SealCall | undefined) => useSealRefusals.setState({ [game.gameId]: call });
  const buy = async (call: SealCall) => {
    await holdOnce("seal", game.gameId, call, () => {
      refused(undefined);
      return sendSealCall(game, owner, call, failed !== null);
    }).then(
      (sent) => {
        if (sent === null) return;
        if (sent.block === null) void directory.refetch();
        else awaitDirectoryBlock(sent.block);
        if (call === "buy_gift_seal") void invalidateGiftedSealCodes(queryClient, owner);
      },
      (error: unknown) => {
        if (error instanceof DeviceRemovedError || error instanceof DeviceLimitError)
          markGameplayAccountUnavailable(error);
        refused(call);
      },
    );
  };
  return { fragments, sending, failed, buy };
};

async function sendSealCall(game: ShopGameRef, realmsId: string, call: SealCall, retrying: boolean) {
  const [{ submitGamePayment }, signer] = await Promise.all([
    import("@/services/game-command"),
    gameplaySignerFor(game.chainId, realmsId, retrying),
  ]);
  const context = resolveEntryContextFromLandingSelection({ selection: game, intent: "play" });
  const block = await submitGamePayment(context, (client) => {
    useAccountStore.getState().setGameplayAccount(signer, realmsId);
    return client.setup.systemCalls[call]({ signer });
  });
  return { block };
}
