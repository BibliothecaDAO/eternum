import { AudioManager } from "@/audio/core/AudioManager";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { useStoryEvents } from "@/hooks/store/use-story-events-store";
import { feltEquals } from "@bibliothecadao/eternum/game-client";
import { involvesPlayer, storyActionIdentity } from "@/ui/features/event-feed/event-stories";
import { useEffect, useRef } from "react";

/** Combat feedback is sound only; the persistent battle row belongs to Events. */
export function StoryEventAudioCues() {
  const { data: events = [] } = useStoryEvents(350);
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    const previous = seen.current;
    const battles = events.filter((event) => event.story === "BattleEvent");
    seen.current = new Set(battles.map(storyActionIdentity));
    if (!previous) return;
    const address = useAccountStore.getState().account?.address ?? null;
    for (const event of battles) {
      const key = storyActionIdentity(event);
      if (previous.has(key)) continue;
      previous.add(key);
      if (Date.now() - event.timestampMs > 20_000 || !involvesPlayer(event, address)) continue;
      const payload = event.storyPayload;
      const ownerId = feltEquals((payload.attacker as Record<string, unknown>).player, address)
        ? payload.attacker_owner
        : payload.defender_owner;
      const won = feltEquals(payload.winner_id, ownerId) && !feltEquals(payload.winner_id, 0);
      void AudioManager.getInstance().playStinger(won ? "combat.victory" : "combat.defeat");
    }
  }, [events]);
  return null;
}
