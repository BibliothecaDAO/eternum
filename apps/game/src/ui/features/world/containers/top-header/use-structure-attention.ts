import { GUARD_MODELS } from "@bibliothecadao/eternum/game-client";
import { useNowMs } from "@/hooks/helpers/use-block-timestamp";
import { useNativeFacts } from "@/hooks/helpers/use-native-facts";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { useConnectionStore } from "@/hooks/store/use-connection-store";
import { useStoryEvents } from "@/hooks/store/use-story-events-store";
import { useFactView } from "@/hooks/use-fact-view";
import { playerStructuresView } from "@/sync/fact-views";
import { isAddressEqualToAccount } from "@/three/utils/utils";
import { configManager } from "@bibliothecadao/eternum";
import { useMemo } from "react";
import { guardActions, resolveStructureAttention, type CombatHistory } from "./attention-policy";

const COMBAT_HISTORY = 100;

export const useStructureAttention = () => {
  const structures = useFactView(playerStructuresView);
  const now = Math.floor(useNowMs() / 1000);
  const facts = useNativeFacts([...GUARD_MODELS]);
  const combat = usePlayerCombatHistory();
  return useMemo(
    () =>
      resolveStructureAttention(
        structures,
        now,
        [...facts.store.inGame("Guard", configManager.getActiveGameId())],
        combat,
      ),
    [structures, now, facts, combat],
  );
};

const usePlayerCombatHistory = (): CombatHistory | null => {
  const player = useAccountStore((state) => state.account?.address);
  const streamGeneration = useConnectionStore((state) => state.handshakes);
  const snapshotBlock = useConnectionStore((state) => state.snapshotBlock);
  const battles = useStoryEvents(COMBAT_HISTORY, "BattleEvent", player, true);
  const transfers = useStoryEvents(COMBAT_HISTORY, "TroopsTransferred", player, true);
  const reads = [battles, transfers];
  const known = Boolean(player) && reads.every((read) => read.isSuccess);
  const complete =
    snapshotBlock !== null &&
    reads.every((read) => read.completeThroughBlock !== null && read.completeThroughBlock >= snapshotBlock);
  return useMemo(
    () =>
      known
        ? {
            actions: guardActions([...battles.data, ...transfers.data], streamGeneration),
            isPlayer: (address) => address !== null && isAddressEqualToAccount(address),
            complete,
          }
        : null,
    [known, complete, battles.data, transfers.data, streamGeneration],
  );
};
