import { DeviceLimitError, DeviceRemovedError, type GameClient } from "@bibliothecadao/eternum";
import type { GameRef } from "@bibliothecadao/eternum/shard";

import { resolveEntryContextFromLandingSelection } from "@/game-entry/context";
import { markGameplayAccountUnavailable } from "@/hooks/context/gameplay-account-sync";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { holdTap } from "@/observability/slow-taps";
import { lateLoads } from "@/utils/late-loads";

import { gameplaySignerFor } from "./gameplay-signer";

type Signer = Awaited<ReturnType<typeof gameplaySignerFor>>;

export async function sendGameOrder(
  { chainId, gameId }: GameRef,
  realmsId: string,
  retrying: boolean,
  order: (client: GameClient, signer: Signer) => Promise<unknown>,
): Promise<number | null> {
  const resumeTap = holdTap();
  try {
    const [{ submitGamePayment }, signer] = await Promise.all([
      lateLoads.load(() => import("@/services/game-command")),
      gameplaySignerFor(chainId, realmsId, retrying),
    ]);
    const context = resolveEntryContextFromLandingSelection({ selection: { chainId, gameId }, intent: "play" });
    return await submitGamePayment(context, (client) => {
      useAccountStore.getState().setGameplayAccount(signer, realmsId);
      resumeTap();
      return order(client, signer);
    });
  } catch (error) {
    if (error instanceof DeviceRemovedError || error instanceof DeviceLimitError) markGameplayAccountUnavailable(error);
    throw error;
  }
}
