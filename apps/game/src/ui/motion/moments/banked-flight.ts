import { resourceMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import type { ResourcesIds } from "@bibliothecadao/types";
import { announceLanding, holdUntilLanding } from "../landing-hold";
import { flySprites } from "../motion-layer";

/** A landing always releases its counter, even if the flight never reports one. */
const RELEASE_AFTER_MS = 1_500;

/** The `data-fly-target` a resource's banked counter carries. */
export const bankedCounterTarget = (resourceId: ResourcesIds): string => `resource-${resourceId}`;

/** The resource's banked counter on screen, if the HUD shows one. */
export const findBankedCounter = (resourceId: ResourcesIds): Element | null =>
  document.querySelector(`[data-fly-target="${bankedCounterTarget(resourceId)}"]`);

export const resourceIcon = (resourceId: ResourcesIds): string => iconUrl(resourceMeaning(resourceId));

export const flyToBankedCounter = ({
  resourceId,
  counter,
  from,
  count,
  popMs = 0,
  leaves,
  announce,
  onLanded,
}: {
  resourceId: ResourcesIds;
  counter: Element;
  from: { x: number; y: number };
  count: number;
  popMs?: number;
  leaves?: Promise<void>;
  /** An amount for the counter to show as its "+N" when the first icon lands. */
  announce?: number;
  onLanded?: () => void;
}): void => {
  const release = holdUntilLanding(bankedCounterTarget(resourceId));
  let landed = false;
  const land = () => {
    if (landed) return;
    landed = true;
    release();
    if (announce !== undefined) announceLanding(bankedCounterTarget(resourceId), announce);
    onLanded?.();
  };
  const fly = () => flySprites({ from, to: counter, icon: resourceIcon(resourceId), count, popMs, onArrive: land });
  const leave = () => {
    fly();
    setTimeout(land, RELEASE_AFTER_MS);
  };
  if (leaves) void leaves.then(leave);
  else leave();
};
