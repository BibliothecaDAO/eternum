import { AudioManager } from "@/audio/core/AudioManager";
import { getResourceSoundId } from "@/three/sound/utils";
import { toast } from "@/ui/features/event-feed/notify";
import { findBankedCounter, flyToBankedCounter } from "@/ui/motion/moments/banked-flight";
import { playHaptic } from "@/ui/motion/motion-settings";
import { formatGain, resourceName } from "@bibliothecadao/types";
import { showVictoryBurst, victoryBurstDue } from "./victory-burst";
import { payoutSprites, type SiteClear } from "./site-outcome";

export const playSiteClear = ({
  clear,
  at,
  blow,
  burst,
}: {
  clear: SiteClear;
  /** The site's tile on screen. */
  at: { x: number; y: number };
  blow: Promise<void>;
  /** The scene's dust burst at the site (its playBurst chokepoint). */
  burst: () => void;
}): void => {
  victoryBurstDue();
  // The payout's counter holds from now, as its balance arrives with the story.
  if (clear.reward) payHome(clear.reward, at, blow);
  void blow.then(() => {
    playHaptic(1);
    burst();
    showVictoryBurst(clear, at);
  });
};

const payHome = (
  { resourceId, amount: paid }: NonNullable<SiteClear["reward"]>,
  from: { x: number; y: number },
  blow: Promise<void>,
) => {
  const counter = findBankedCounter(resourceId);
  const label = `${formatGain(paid)} ${resourceName(resourceId, true)}`;
  if (!counter) {
    void blow.then(() => toast.success(label));
    return;
  }
  flyToBankedCounter({
    resourceId,
    counter,
    from,
    count: payoutSprites(paid),
    leaves: blow,
    announce: paid,
    onLanded: () => void AudioManager.getInstance().play(getResourceSoundId(resourceId)),
  });
};
