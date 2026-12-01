import { DeviceLimitError, DeviceRemovedError } from "@bibliothecadao/eternum";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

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

export const useSealFragments = (game: ShopGameRef | null, owner: string): SealFragments | null => {
  const directory = useDirectory();
  const awaitDirectoryBlock = useAwaitDirectoryBlock();
  const queryClient = useQueryClient();
  const fragments = useShopGameEntry(game)?.player_state?.fragments ?? null;
  const [sent, setSent] = useState<{ call: SealCall; failed: boolean } | null>(null);
  if (!game || fragments === null) return null;

  const buy = async (call: SealCall) => {
    if (sent && !sent.failed) return;
    setSent({ call, failed: false });
    await sendSealCall(game, owner, call, sent !== null).then(
      (block) => {
        if (block === null) void directory.refetch();
        else awaitDirectoryBlock(block);
        if (call === "buy_gift_seal") void invalidateGiftedSealCodes(queryClient, owner);
        setSent(null);
      },
      (error: unknown) => {
        if (error instanceof DeviceRemovedError || error instanceof DeviceLimitError)
          markGameplayAccountUnavailable(error);
        setSent({ call, failed: true });
      },
    );
  };
  return {
    fragments,
    sending: sent && !sent.failed ? sent.call : null,
    failed: sent?.failed ? sent.call : null,
    buy,
  };
};

async function sendSealCall(game: ShopGameRef, realmsId: string, call: SealCall, retrying: boolean) {
  const [{ submitGameCommand }, signer] = await Promise.all([
    import("@/services/game-command"),
    gameplaySignerFor(game.chainId, realmsId, retrying),
  ]);
  const context = resolveEntryContextFromLandingSelection({ selection: game, intent: "play" });
  const { outcome } = await submitGameCommand(context, (client) => {
    useAccountStore.getState().setGameplayAccount(signer, realmsId);
    return client.setup.systemCalls[call]({ signer });
  });
  return outcome.block;
}
