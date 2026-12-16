import { AudioManager } from "@/audio/core/AudioManager";
import { getGameModeId } from "@/config/game-modes";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { type ProcessedStoryEvent, useStoryEvents } from "@/hooks/store/use-story-events-store";
import { battleSidesOf } from "@bibliothecadao/eternum";
import { feltEquals } from "@bibliothecadao/eternum/game-client";
import { involvesPlayer, oneStoryPerAction, storyActionIdentity } from "@/ui/features/event-feed/event-stories";
import { useEffect, useRef } from "react";

/** Only the previous owner hears a capture in place of the fight that won it. */
const personalOutcome = (event: ProcessedStoryEvent, address: string | null) => {
  if (!involvesPlayer(event, address)) return false;
  if (event.story === "RaidEvent") return feltEquals(event.storyPayload.target_owner, address);
  if (event.story === "StructureCapturedStory") return feltEquals(event.storyPayload.previous_owner, address);
  return event.story === "BattleEvent";
};

const battleCue = (payload: Record<string, unknown>, address: string | null, frontier: boolean) => {
  const { attacker, defender } = battleSidesOf(payload);
  const attacking = feltEquals(attacker.player, address);
  if (frontier) {
    const attackerStands = attacker.after > 0n;
    const defenderStands = defender.after > 0n;
    if (attackerStands === defenderStands) return "combat.draw";
    const won = attacking ? attackerStands : defenderStands;
    return won ? "combat.victory" : "combat.defeat";
  }
  const owner = attacking ? payload.attacker_owner : payload.defender_owner;
  return !feltEquals(payload.winner_id, 0) && feltEquals(payload.winner_id, owner) ? "combat.victory" : "combat.defeat";
};

/** Combat feedback is sound only; the persistent battle row belongs to Events. */
export function StoryEventAudioCues() {
  const frontier = getGameModeId() === "frontier";
  const { data: stories = [] } = useStoryEvents(350, frontier ? undefined : "BattleEvent");
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    const address = useAccountStore.getState().account?.address ?? null;
    const outcomes = frontier ? oneStoryPerAction(stories.filter((event) => personalOutcome(event, address))) : stories;
    const previous = seen.current;
    seen.current = new Set(outcomes.map(storyActionIdentity));
    if (!previous) return;
    for (const event of outcomes) {
      const key = storyActionIdentity(event);
      if (previous.has(key)) continue;
      previous.add(key);
      if (Date.now() - event.timestampMs > 20_000) continue;
      if (!frontier && !involvesPlayer(event, address)) continue;
      const cue = event.story === "BattleEvent" ? battleCue(event.storyPayload, address, frontier) : "realm.raided";
      void AudioManager.getInstance().playStinger(cue);
    }
  }, [stories, frontier]);
  return null;
}
