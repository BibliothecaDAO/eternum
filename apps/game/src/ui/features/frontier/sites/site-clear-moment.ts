import { AudioManager } from "@/audio/core/AudioManager";
import { getResourceSoundId } from "@/three/sound/utils";
import { findBankedCounter, flyToBankedCounter } from "@/ui/motion/moments/banked-flight";
import type { Rect } from "@/three/map-plates/map-plate-layout";
import { playHaptic } from "@/ui/motion/motion-settings";
import { showVictoryBurst, victoryBurstDue } from "./victory-burst";
import { payoutSprites, type SiteClear } from "./site-outcome";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import type { ID } from "@bibliothecadao/types";

export const isFirstWin = (
  store: NativeFactStore,
  gameId: number,
  { siteId, home }: { siteId: ID; home: ID },
): boolean =>
  ![...store.rows("ExpeditionSite")].some(
    ({ game_id, entity_id, clear }) =>
      game_id === gameId && entity_id !== BigInt(siteId) && clear !== null && clear.home_id === BigInt(home),
  );

export const playSiteClear = ({
  clear,
  at,
  over = at,
  isFirst = true,
  armies,
  blow,
  burst,
}: {
  clear: SiteClear;
  /** The site's tile on screen. */
  at: { x: number; y: number };
  over?: { x: number; y: number };
  isFirst?: boolean;
  armies: () => readonly Rect[];
  blow: Promise<void>;
  /** The scene's dust burst at the site (its playBurst chokepoint). */
  burst: () => void;
}): void => {
  victoryBurstDue(isFirst);
  // The payout's counter holds from now, as its balance arrives with the story.
  if (clear.reward) payHome(clear.reward, at, blow);
  void blow.then(() => {
    playHaptic(1);
    burst();
    showVictoryBurst(clear, isFirst ? over : at, armies(), isFirst);
  });
};

const payHome = (
  { resourceId, amount: paid }: NonNullable<SiteClear["reward"]>,
  from: { x: number; y: number },
  blow: Promise<void>,
) => {
  const counter = findBankedCounter(resourceId);
  if (!counter) return;
  flyToBankedCounter({
    resourceId,
    counter,
    from,
    count: payoutSprites(paid),
    leaves: blow,
    onLanded: () => void AudioManager.getInstance().play(getResourceSoundId(resourceId)),
  });
};
