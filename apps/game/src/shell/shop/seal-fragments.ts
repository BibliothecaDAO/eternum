import { DeviceLimitError, DeviceRemovedError, type FragmentSpendCommand } from "@bibliothecadao/eternum";
import { useQueryClient } from "@tanstack/react-query";

import { resolveEntryContextFromLandingSelection } from "@/game-entry/context";
import { markGameplayAccountUnavailable } from "@/hooks/context/gameplay-account-sync";
import { useAccountStore } from "@/hooks/store/use-account-store";
import type { SealCall } from "@/hooks/store/use-actions-in-flight";
import { paySealOnce, useSealPayment } from "@/hooks/store/use-seal-payment";

import { holdTap } from "@/observability/slow-taps";
import { gameplaySignerFor } from "../gameplay-signer";
import { useAwaitDirectoryBlock, useDirectory } from "../herald";
import { invalidateGiftedSealCodes } from "../play/gifted-seal-codes";
import { useShopGameEntry, type ShopGameRef } from "./fragment-payment";
import { lateLoads } from "@/utils/late-loads";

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
      (error: unknown) => {
        if (error instanceof DeviceRemovedError || error instanceof DeviceLimitError)
          markGameplayAccountUnavailable(error);
      },
    );
  };
  return { fragments, sending, failed, sold: (call) => spends.includes(SEAL_CALL_COMMAND[call]), buy };
};

async function sendSealCall(game: ShopGameRef, realmsId: string, call: SealCall, retrying: boolean) {
  const resumeTap = holdTap();
  const [{ submitGamePayment }, signer] = await Promise.all([
    lateLoads.load(() => import("@/services/game-command")),
    gameplaySignerFor(game.chainId, realmsId, retrying),
  ]);
  const context = resolveEntryContextFromLandingSelection({ selection: game, intent: "play" });
  const block = await submitGamePayment(context, (client) => {
    useAccountStore.getState().setGameplayAccount(signer, realmsId);
    resumeTap();
    return client.setup.systemCalls[call]({ signer });
  });
  return { block };
}
