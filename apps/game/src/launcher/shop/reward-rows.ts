import { paneLine } from "@/three/ui/ui-kit";
import type { UiBox } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import type { OfferItem } from "@/ui/features/frontier/value/shop-items";

export const rewardRows = (rewards: readonly OfferItem[]): UiBox[] =>
  rewards.map(({ icon, figure, label }) => paneLine({ key: label, lead: iconUrl(icon), title: `${figure} ${label}` }));
