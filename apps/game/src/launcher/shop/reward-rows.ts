import { windowKit } from "@/three/game-ui/window-kit";
import type { UiBox } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import type { OfferItem } from "@/ui/features/frontier/value/shop-items";

export const rewardRows = (rewards: readonly OfferItem[]): UiBox[] =>
  rewards.map(({ icon, figure, label }) =>
    windowKit().paneLine({ key: label, lead: courtIcon(icon), title: `${figure} ${label}` }),
  );
