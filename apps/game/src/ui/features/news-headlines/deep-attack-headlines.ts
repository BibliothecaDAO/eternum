import { useGame } from "@/hooks/context/game-context";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { useStoryEvents } from "@/hooks/store/use-story-events-store";
import { useAttackSeen } from "@/shell/profile/alerts-ask";
import { storyActionIdentity } from "@/ui/features/event-feed/event-stories";
import { useEffect, useRef } from "react";

import { deepAttackCards } from "./deep-attack-cards";
import { announceHeadline } from "./headline-queue";

const FRESH_MS = 20_000;

export const DeepAttackHeadlines = () => {
  const { setup } = useGame();
  const store = setup.store;
  const viewer = useAccountStore((state) => state.account?.address);
  const { data: battles = [] } = useStoryEvents(350, "BattleEvent");
  const seen = useRef<Set<string> | null>(null);
  const lastCard = useRef(new Map<string, number>());
  useEffect(() => {
    const previous = seen.current;
    seen.current = new Set(battles.map(storyActionIdentity));
    if (!previous || !viewer) return;
    const fresh = battles.filter(
      (battle) => !previous.has(storyActionIdentity(battle)) && Date.now() - battle.timestampMs <= FRESH_MS,
    );
    const { seen: attacked, cards } = deepAttackCards(store, fresh, BigInt(viewer), lastCard.current);
    if (attacked) useAttackSeen.getState().see();
    cards.forEach(announceHeadline);
  }, [battles, store, viewer]);
  return null;
};
