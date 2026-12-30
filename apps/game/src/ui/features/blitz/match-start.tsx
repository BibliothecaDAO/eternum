import { configManager } from "@bibliothecadao/eternum";
import { useEffect, useRef } from "react";
import type { Account } from "starknet";

import { useGame } from "@/hooks/context/game-context";
import { useCurrentBlockTimestamp } from "@/hooks/helpers/use-block-timestamp";
import { useFactView } from "@/hooks/use-fact-view";
import { type FactView, playerScopeApplied, seasonClockView } from "@/sync/fact-views";
import { HudPanel } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";

const seatedView: FactView<boolean> = {
  models: ["PlayerEntry"],
  read: (store, viewer) =>
    viewer !== null &&
    playerScopeApplied(store, viewer) &&
    store.get("PlayerEntry", { game_id: configManager.getActiveGameId(), owner: viewer }) !== undefined,
};

export const MatchStartLine = () => {
  const seated = useFactView(seatedView);
  const { gameStartMainAt } = useFactView(seasonClockView);
  const now = useCurrentBlockTimestamp();
  const waiting = seated && gameStartMainAt !== null && now < gameStartMainAt;
  useEnterMatch(waiting);
  return waiting ? (
    <HudPanel label={words.blitzQueue.matchFound} collapsible={false}>
      <p>{words.blitzQueue.startsWhenAllIn}</p>
    </HudPanel>
  ) : null;
};

const useEnterMatch = (waiting: boolean) => {
  const { setup, account } = useGame();
  const sent = useRef(false);
  useEffect(() => {
    if (!waiting || sent.current) return;
    sent.current = true;
    setup.systemCalls
      .enter_match({ signer: account.account as unknown as Account })
      .catch((error: unknown) => toast.failed(error, words.blitzQueue.enterFailed));
  }, [account, setup, waiting]);
};
